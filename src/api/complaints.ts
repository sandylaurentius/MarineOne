/** Customer complaint ticketing with priority-based response and resolution SLAs. */
import type { Attachment, Complaint, ComplaintCategory } from '@/data/types';
import { commit, type Tx } from '@/store/db';
import { HOUR, nowIso, nowMs, wibParts } from '@/lib/clock';
import { fmtComplaintNo, uid } from '@/lib/ids';
import { assert, logAct, notifyTx, type Actor, requirePerm } from './core';

export const COMPLAINT_CATEGORIES: { value: ComplaintCategory; hint: string }[] = [
  { value: 'Work process & quality', hint: 'Survey execution, results, report quality (18.5% of complaints in SUCOFINDO survey)' },
  { value: 'Payment & billing', hint: 'Invoices, payment, tax documents (10.8%)' },
  { value: 'After-sales service', hint: 'Document delivery, follow-up, responsiveness (6.9%)' },
  { value: 'Quotation & order', hint: 'Quotation speed and order handling (3.4%)' },
  { value: 'Other', hint: 'Anything else' },
];

export const SLA_BY_PRIORITY: Record<Complaint['priority'], { response: number; resolution: number }> = {
  High: { response: 4, resolution: 24 },
  Medium: { response: 8, resolution: 72 },
  Low: { response: 24, resolution: 120 },
};

export function createComplaint(actor: Actor, input: { customerId: string; jobId?: string; category: ComplaintCategory; subject: string; description: string; priority: Complaint['priority']; attachment?: Attachment }) {
  requirePerm(actor, actor.role === 'customer' ? 'sim' : 'complaints');
  return commit((tx) => {
    const user = tx.get('users', actor.id);
    if (actor.role === 'customer') assert(user?.customerId === input.customerId, 'You can only raise complaints for your own account');
    assert(input.subject.trim().length >= 5, 'Subject is required (min. 5 characters)');
    assert(input.description.trim().length >= 15, 'Describe the issue (min. 15 characters)');
    if (input.jobId) {
      const job = tx.get('jobs', input.jobId);
      assert(job && job.customerId === input.customerId, 'Job ID not found for this customer');
    }
    const customer = tx.must('customers', input.customerId);
    const n = tx.nextSeq('complaint');
    const sla = SLA_BY_PRIORITY[input.priority];
    const now = nowMs();
    const c: Complaint = {
      id: uid('CMP'),
      ticketNo: fmtComplaintNo(wibParts(now).year, 40 + n),
      customerId: input.customerId,
      jobId: input.jobId || undefined,
      category: input.category,
      subject: input.subject.trim(),
      description: input.description.trim(),
      priority: input.priority,
      status: 'open',
      technicalPicId: customer.technicalPicId,
      createdAt: nowIso(),
      createdBy: actor.id,
      slaResponseHours: sla.response,
      slaResolutionHours: sla.resolution,
      responseDueAt: new Date(now + sla.response * HOUR).toISOString(),
      resolutionDueAt: new Date(now + sla.resolution * HOUR).toISOString(),
      escalated: false,
      attachments: input.attachment ? [input.attachment] : [],
      messages: [{ id: uid('MSG'), authorId: actor.id, authorName: actor.name, side: actor.role === 'customer' ? 'customer' : 'sucofindo', text: input.description.trim(), at: nowIso(), attachment: input.attachment }],
    };
    tx.put('complaints', c);
    logAct(tx, actor, 'Complaint ticket created', 'complaint', c.id, c.jobId, `${c.ticketNo} · ${c.category} · ${c.priority}`);
    notifyTx(tx, { title: `New complaint ${c.ticketNo}`, body: `${customer.name}: ${c.subject} (response SLA ${sla.response} h)`, level: input.priority === 'High' ? 'warning' : 'info', roles: ['ops'], userIds: [customer.technicalPicId], jobId: c.jobId, link: `/cc/complaints/${c.id}` });
    return c.id;
  });
}

export function addComplaintMessage(actor: Actor, id: string, text: string, attachment?: Attachment) {
  requirePerm(actor, actor.role === 'customer' ? 'sim' : 'complaints:view');
  return commit((tx) => {
    const c = tx.must('complaints', id);
    assert(text.trim().length >= 2, 'Message is empty');
    assert(c.status !== 'closed', 'Ticket is closed');
    if (actor.role === 'customer') assert(tx.get('users', actor.id)?.customerId === c.customerId, 'Not your ticket');
    const side = actor.role === 'customer' ? 'customer' : 'sucofindo';
    const patch: Partial<Complaint> = { messages: [...c.messages, { id: uid('MSG'), authorId: actor.id, authorName: actor.name, side, text: text.trim(), at: nowIso(), attachment }] };
    if (attachment) patch.attachments = [...c.attachments, attachment];
    if (side === 'sucofindo') {
      if (!c.firstResponseAt) patch.firstResponseAt = nowIso();
      if (c.status === 'open') patch.status = 'in_progress';
      notifyTx(tx, { title: `Reply on ${c.ticketNo}`, body: text.trim().slice(0, 120), level: 'info', customerId: c.customerId, jobId: c.jobId, link: `/sim/complaints/${c.id}` });
    } else {
      if (c.status === 'resolved') patch.status = 'in_progress';
      notifyTx(tx, { title: `Customer replied – ${c.ticketNo}`, body: text.trim().slice(0, 120), level: 'info', roles: ['ops'], userIds: [c.technicalPicId], jobId: c.jobId, link: `/cc/complaints/${c.id}` });
    }
    tx.patch('complaints', id, patch);
    logAct(tx, actor, side === 'sucofindo' ? 'Complaint response sent' : 'Customer replied on complaint', 'complaint', id, c.jobId, text.trim().slice(0, 100));
  });
}

/** Resolves a ticket. The resolution note is optional and internal, a record for the complaint desk: the customer
 * sees only the status change (a system line in the thread and a notification without the note). */
export function resolveComplaint(actor: Actor, id: string, resolution = '') {
  requirePerm(actor, 'complaints');
  return commit((tx) => {
    const c = tx.must('complaints', id);
    assert(['open', 'in_progress'].includes(c.status), 'Ticket is not open');
    const note = resolution.trim();
    const now = nowIso();
    tx.patch('complaints', id, {
      status: 'resolved',
      resolvedAt: now,
      firstResponseAt: c.firstResponseAt ?? now,
      // the note belongs to this resolution: resolving a re-opened ticket without one drops the earlier note
      resolution: note || undefined,
      messages: [...c.messages, { id: uid('MSG'), authorId: 'system', authorName: 'Marine One', side: 'system', text: 'Marked as resolved by SUCOFINDO', at: now }],
    });
    logAct(tx, actor, 'Complaint resolved', 'complaint', id, c.jobId, note ? note.slice(0, 100) : undefined);
    notifyTx(tx, { title: `${c.ticketNo} resolved`, body: 'Close the ticket if you are satisfied, or reply to re-open it.', level: 'success', customerId: c.customerId, jobId: c.jobId, link: `/sim/complaints/${c.id}` });
  });
}

export function closeComplaint(actor: Actor, id: string) {
  requirePerm(actor, actor.role === 'customer' ? 'sim' : 'complaints');
  return commit((tx) => {
    const c = tx.must('complaints', id);
    assert(c.status === 'resolved', 'Only resolved tickets can be closed');
    tx.patch('complaints', id, { status: 'closed' });
    logAct(tx, actor, 'Complaint closed', 'complaint', id, c.jobId);
  });
}

export function reopenComplaint(actor: Actor, id: string, reason: string) {
  requirePerm(actor, actor.role === 'customer' ? 'sim' : 'complaints');
  return commit((tx) => {
    const c = tx.must('complaints', id);
    assert(c.status === 'resolved', 'Only resolved tickets can be re-opened');
    assert(reason.trim().length >= 5, 'Please tell us why the issue is not resolved');
    tx.patch('complaints', id, { status: 'in_progress', resolvedAt: undefined, messages: [...c.messages, { id: uid('MSG'), authorId: actor.id, authorName: actor.name, side: 'customer', text: `Re-opened: ${reason.trim()}`, at: nowIso() }] });
    logAct(tx, actor, 'Complaint re-opened by customer', 'complaint', id, c.jobId, reason.trim());
    notifyTx(tx, { title: `${c.ticketNo} re-opened`, body: reason.trim(), level: 'warning', roles: ['ops'], userIds: [c.technicalPicId], jobId: c.jobId, link: `/cc/complaints/${c.id}` });
  });
}

/** Background: escalate tickets without first response past the response SLA. */
export function escalateComplaintsTx(tx: Tx) {
  const now = nowMs();
  let n = 0;
  for (const c of tx.all('complaints')) {
    if (c.escalated || c.firstResponseAt || c.status !== 'open') continue;
    if (Date.parse(c.responseDueAt) < now) {
      tx.patch('complaints', c.id, { escalated: true, escalatedAt: nowIso(), messages: [...c.messages, { id: uid('MSG'), authorId: 'system', authorName: 'Marine One', side: 'system', text: `Response SLA (${c.slaResponseHours} h) breached – escalated to branch head.`, at: nowIso() }] });
      notifyTx(tx, { title: `Complaint SLA breached – ${c.ticketNo}`, body: `${c.subject}. Escalated to branch head.`, level: 'critical', roles: ['ops', 'executive'], jobId: c.jobId, link: `/cc/complaints/${c.id}` });
      n++;
    }
  }
  return n;
}
