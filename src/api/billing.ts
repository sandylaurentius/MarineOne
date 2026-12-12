/** ERP Pranata (SIMULATED): automatic invoicing on job close, payments, reminders. */
import type { Invoice, Job, Payment } from '@/data/types';
import { commit, type Tx } from '@/store/db';
import { DAY, nowIso, nowMs, wibParts } from '@/lib/clock';
import { fmtEFaktur, fmtErpRef, fmtInvoiceNo, fmtVaNumber, uid } from '@/lib/ids';
import { fmtIDR } from '@/lib/format';
import { ApiError, assert, integrate, logAct, notifyTx, type Actor, INTEGRATION_ACTOR, requirePerm } from './core';

export function generateInvoiceTx(tx: Tx, job: Job): Invoice {
  const customer = tx.must('customers', job.customerId);
  const n = tx.nextSeq('invoice');
  const now = nowMs();
  const p = wibParts(now);
  const erpOk = !tx.meta.integrationOutage.includes('ERP Pranata');
  const inv: Invoice = {
    id: `INV-${job.id}`,
    invoiceNo: fmtInvoiceNo(p.year, p.month + 1, n),
    jobId: job.id,
    customerId: job.customerId,
    issuedAt: nowIso(),
    dueAt: new Date(now + customer.paymentTermsDays * DAY).toISOString(),
    lines: job.pricing.lines.map((l) => ({ ...l })),
    subtotal: job.pricing.subtotal,
    taxRate: job.pricing.taxRate,
    tax: job.pricing.tax,
    total: job.pricing.total,
    status: 'issued',
    paidAmount: 0,
    vaNumber: fmtVaNumber(customer.id, n),
    erpRef: erpOk ? fmtErpRef(p.year, n) : 'PENDING-ERP-SYNC',
    eFakturNo: fmtEFaktur(p.year, n),
    remindersSent: 0,
  };
  tx.put('invoices', inv);
  integrate(tx, 'ERP Pranata', 'outbound', 'POST /ar/invoices', 'invoice.created', job.id, { invoiceNo: inv.invoiceNo, total: inv.total, va: inv.vaNumber, customer: customer.name });
  logAct(tx, INTEGRATION_ACTOR, erpOk ? 'Invoice generated automatically (ERP Pranata – simulated)' : 'Invoice created locally – ERP Pranata sync queued (simulated outage)', 'invoice', inv.id, job.id, `${inv.invoiceNo} · ${fmtIDR(inv.total)}`);
  notifyTx(tx, { title: `Invoice issued – ${job.id}`, body: `${inv.invoiceNo} · ${fmtIDR(inv.total)} · due ${new Date(inv.dueAt).toISOString().slice(0, 10)}. Pay via virtual account (demo).`, level: 'info', customerId: job.customerId, jobId: job.id, link: `/sim/documents` });
  notifyTx(tx, { title: `Invoice ${inv.invoiceNo} generated`, body: `${job.id} · ${customer.name} · ${fmtIDR(inv.total)}`, level: 'success', roles: ['finance'], jobId: job.id, link: `/cc/billing/${inv.id}` });
  return inv;
}

export function recordPayment(actor: Actor, invoiceId: string, input: { amount: number; method: Payment['method']; reference: string; paidAt?: string }) {
  requirePerm(actor, 'billing');
  return commit((tx) => {
    const inv = tx.must('invoices', invoiceId);
    assert(inv.status !== 'paid', 'Invoice is already fully paid');
    assert(Number.isFinite(input.amount) && input.amount > 0, 'Payment amount must be greater than zero');
    const outstanding = inv.total - inv.paidAmount;
    assert(input.amount <= outstanding + 1, `Amount exceeds the outstanding balance (${fmtIDR(outstanding)})`);
    assert(input.reference.trim().length >= 4, 'Payment reference is required');
    const paidAt = input.paidAt ?? nowIso();
    const pay: Payment = { id: uid('PAY'), invoiceId, jobId: inv.jobId, amount: Math.round(input.amount), paidAt, method: input.method, reference: input.reference.trim(), recordedBy: actor.id };
    tx.put('payments', pay);
    const paidAmount = inv.paidAmount + pay.amount;
    const full = paidAmount >= inv.total - 1;
    tx.patch('invoices', invoiceId, { paidAmount, status: full ? 'paid' : 'partially_paid', paidAt: full ? paidAt : inv.paidAt });
    integrate(tx, 'ERP Pranata', 'inbound', 'POST /webhooks/payments', 'payment.recorded', inv.jobId, { invoiceNo: inv.invoiceNo, amount: pay.amount, method: pay.method });
    logAct(tx, actor, full ? 'Payment recorded – invoice settled' : 'Partial payment recorded', 'payment', pay.id, inv.jobId, `${inv.invoiceNo} · ${fmtIDR(pay.amount)} · ${pay.method}`);
    notifyTx(tx, { title: `Payment received – ${inv.invoiceNo}`, body: `${fmtIDR(pay.amount)} received${full ? '. Invoice fully paid.' : `. Outstanding ${fmtIDR(inv.total - paidAmount)}.`}`, level: 'success', customerId: inv.customerId, jobId: inv.jobId, link: '/sim/documents' });
    return pay;
  });
}

export function sendReminder(actor: Actor, invoiceId: string) {
  requirePerm(actor, 'billing');
  return commit((tx) => {
    const inv = tx.must('invoices', invoiceId);
    if (inv.status === 'paid') throw new ApiError('Invoice is already paid');
    tx.patch('invoices', invoiceId, { remindersSent: inv.remindersSent + 1 });
    notifyTx(tx, { title: `Payment reminder – ${inv.invoiceNo}`, body: `Outstanding ${fmtIDR(inv.total - inv.paidAmount)}, due ${inv.dueAt.slice(0, 10)}. Virtual account ${inv.vaNumber} (demo – do not pay).`, level: 'warning', customerId: inv.customerId, jobId: inv.jobId, link: '/sim/documents' });
    logAct(tx, actor, 'Payment reminder sent (in-app notification)', 'invoice', inv.id, inv.jobId, `Reminder #${inv.remindersSent + 1}`);
  });
}

/** Background: flag overdue invoices. */
export function markOverdueTx(tx: Tx) {
  const now = nowMs();
  let n = 0;
  for (const inv of tx.all('invoices')) {
    if ((inv.status === 'issued' || inv.status === 'partially_paid') && Date.parse(inv.dueAt) < now) {
      tx.patch('invoices', inv.id, { status: 'overdue' });
      n++;
    }
  }
  return n;
}
