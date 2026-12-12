import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { MessageSquarePlus, MessageSquareWarning, Paperclip, RotateCcw, Send } from 'lucide-react';
import type { Attachment, Complaint, ComplaintCategory } from '@/data/types';
import { COMPLAINT_CATEGORIES, SLA_BY_PRIORITY, addComplaintMessage, closeComplaint, createComplaint, reopenComplaint } from '@/api/complaints';
import { customerJobs } from '@/api/access';
import { useDb, useMediaQuery } from '@/ui/hooks';
import { fmtDateTime } from '@/lib/format';
import { Badge, EmptyState, Field, PageHeader } from '@/ui/kit';
import { ConfirmDialog, Modal } from '@/ui/Modal';
import { act, ok } from '@/ui/toast';
import { ComplaintSla, ComplaintStatus, fileToAttachment, MessageThread, PRIORITY_TONE } from '@/ui/complaintBits';
import { useCustomer, useSimActor, useSimUser } from './common';

export default function SimComplaints() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const customer = useCustomer();
  const wide = useMediaQuery('(min-width: 1024px)');
  const list = useMemo(() => Object.values(db.complaints).filter((c) => c.customerId === customer.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [db.complaints, customer.id]);
  const newOpen = sp.get('new') === '1';
  const sel = id ? list.find((c) => c.id === id) : wide ? list[0] : undefined;

  return (
    <div>
      <PageHeader
        eyebrow="B5 · Complaints"
        title="Complaints & support"
        subtitle="Every ticket has a response and resolution SLA and is assigned to your technical PIC."
        actions={
          <button
            className="btn-primary"
            onClick={() => {
              sp.set('new', '1');
              setSp(sp);
            }}
          >
            <MessageSquarePlus className="h-4 w-4" /> New complaint
          </button>
        }
      />
      {id && !sel ? (
        <EmptyState title="Ticket not found" action={<Link className="btn-primary" to="/sim/complaints">All tickets</Link>} />
      ) : (
        <div className={clsx('grid gap-4', wide && 'grid-cols-[380px_minmax(0,1fr)]')}>
          {(wide || !id) && (
            <div className="card max-h-[70vh] overflow-y-auto">
              {list.length === 0 ? (
                <EmptyState icon={<MessageSquareWarning />} title="No tickets" body="Raise a complaint about a job, invoice or service." />
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((c) => (
                    <li key={c.id}>
                      <button className={clsx('w-full px-4 py-3 text-left', sel?.id === c.id ? 'bg-ocean-50' : 'hover:bg-canvas')} onClick={() => nav(`/sim/complaints/${c.id}`)}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="num text-xs font-semibold text-ocean">{c.ticketNo}</span>
                          <ComplaintStatus c={c} />
                        </div>
                        <p className="mt-0.5 truncate text-[13px] font-medium text-ink">{c.subject}</p>
                        <p className="text-2xs text-ink-muted">
                          {c.category} · <span className={clsx(c.priority === 'High' && 'font-semibold text-red-700')}>{c.priority}</span>
                          {c.jobId ? ` · ${c.jobId}` : ''}
                        </p>
                        {(c.status === 'open' || c.status === 'in_progress') && (
                          <div className="mt-1">
                            <ComplaintSla c={c} />
                          </div>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {sel && <TicketDetail key={sel.id} c={sel} onBack={!wide ? () => nav('/sim/complaints') : undefined} />}
        </div>
      )}
      <NewComplaint
        open={newOpen}
        defaultJob={sp.get('job') ?? undefined}
        jobs={customerJobs(db, customer.id)}
        onClose={() => {
          sp.delete('new');
          sp.delete('job');
          setSp(sp);
        }}
        onCreated={(cid) => nav(`/sim/complaints/${cid}`)}
      />
    </div>
  );
}

function TicketDetail({ c, onBack }: { c: Complaint; onBack?: () => void }) {
  const actor = useSimActor();
  const user = useSimUser();
  const db = useDb();
  const [text, setText] = useState('');
  const [att, setAtt] = useState<Attachment>();
  const [reopen, setReopen] = useState(false);
  const pic = db.users[c.technicalPicId];
  const send = () => {
    if (!text.trim()) return;
    if (ok(() => addComplaintMessage(actor, c.id, text.trim(), att))) {
      setText('');
      setAtt(undefined);
    }
  };
  return (
    <div className="card flex min-h-[420px] flex-col">
      <header className="border-b border-line px-4 py-3">
        {onBack && (
          <button className="mb-1 text-xs font-medium text-ink-muted" onClick={onBack}>
            ← All tickets
          </button>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="num text-sm font-semibold text-ocean">{c.ticketNo}</span>
          <ComplaintStatus c={c} />
          <Badge tone={PRIORITY_TONE[c.priority]}>{c.priority} priority</Badge>
          {c.escalated && <Badge tone="red">Escalated</Badge>}
        </div>
        <h2 className="mt-1 font-heading text-[16px] font-semibold text-navy">{c.subject}</h2>
        <p className="text-xs text-ink-muted">
          {c.category}
          {c.jobId && (
            <>
              {' · '}
              <Link to={`/sim/jobs/${c.jobId}`} className="num text-ocean hover:underline">
                {c.jobId}
              </Link>
            </>
          )}
          {' · '}opened {fmtDateTime(c.createdAt)} · technical PIC {pic?.name ?? '—'}
        </p>
        <div className="mt-2">
          <ComplaintSla c={c} />
        </div>
        {c.resolution && (
          <div className="mt-2 rounded-md border border-teal-200 bg-teal-50 p-2.5 text-xs text-teal-900">
            <b>Resolution:</b> {c.resolution}
            {c.rootCause && (
              <span className="block">
                <b>Root cause:</b> {c.rootCause}
              </span>
            )}
          </div>
        )}
      </header>
      <div className="flex-1 overflow-y-auto bg-canvas/60 p-4">
        <MessageThread c={c} viewer="customer" />
      </div>
      {c.status !== 'closed' ? (
        <div className="border-t border-line p-3">
          <textarea className="textarea" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={c.status === 'resolved' ? 'Reply (or close the ticket if the resolution is accepted)…' : 'Write a message…'} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="btn-ghost btn-sm cursor-pointer">
              <Paperclip className="h-3.5 w-3.5" /> {att ? att.name : 'Attach'}
              <input type="file" className="hidden" onChange={async (e) => e.target.files?.[0] && setAtt(await fileToAttachment(e.target.files[0], user.id))} />
            </label>
            <span className="flex-1" />
            {c.status === 'resolved' && (
              <button className="btn-secondary btn-sm" onClick={() => ok(() => closeComplaint(actor, c.id), 'Ticket closed – thank you for the feedback')}>
                Accept & close
              </button>
            )}
            <button className="btn-primary btn-sm" disabled={!text.trim()} onClick={send}>
              <Send className="h-3.5 w-3.5" /> Send
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 border-t border-line p-3 text-xs text-ink-muted">
          Ticket closed.
          <button className="btn-secondary btn-sm" onClick={() => setReopen(true)}>
            <RotateCcw className="h-3.5 w-3.5" /> Reopen
          </button>
        </div>
      )}
      <ConfirmDialog open={reopen} onClose={() => setReopen(false)} title={`Reopen ${c.ticketNo}?`} prompt="Why is the issue not resolved?" minLength={10} confirmLabel="Reopen" onConfirm={(r) => ok(() => reopenComplaint(actor, c.id, r), 'Ticket reopened')} />
    </div>
  );
}

function NewComplaint({ open, onClose, onCreated, jobs, defaultJob }: { open: boolean; onClose: () => void; onCreated: (id: string) => void; jobs: { id: string; status: string }[]; defaultJob?: string }) {
  const actor = useSimActor();
  const user = useSimUser();
  const customer = useCustomer();
  const [category, setCategory] = useState<ComplaintCategory>('Work process & quality');
  const [jobId, setJobId] = useState(defaultJob ?? '');
  const [subject, setSubject] = useState('');
  const [desc, setDesc] = useState('');
  const [priority, setPriority] = useState<Complaint['priority']>('Medium');
  const [att, setAtt] = useState<Attachment>();
  useEffect(() => {
    if (open) {
      setJobId(defaultJob ?? '');
      setSubject('');
      setDesc('');
      setAtt(undefined);
      setPriority('Medium');
    }
  }, [open, defaultJob]);
  const sla = SLA_BY_PRIORITY[priority];
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New complaint"
      subtitle={customer.name}
      size="lg"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              const cid = act(() => createComplaint(actor, { customerId: customer.id, jobId: jobId || undefined, category, subject, description: desc, priority, attachment: att }), (x) => `Ticket created – ${x ? 'your technical PIC has been notified' : ''}`);
              if (cid) {
                onClose();
                onCreated(cid);
              }
            }}
          >
            Submit complaint
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Category" required group className="sm:col-span-2">
          <div className="grid gap-1.5 sm:grid-cols-2">
            {COMPLAINT_CATEGORIES.map((c) => (
              <label key={c.value} className={clsx('cursor-pointer rounded-md border px-3 py-2', category === c.value ? 'border-ocean bg-ocean-50' : 'border-line')}>
                <input type="radio" className="sr-only" checked={category === c.value} onChange={() => setCategory(c.value)} />
                <span className="block text-[13px] font-medium text-ink">{c.value}</span>
                <span className="block text-2xs text-ink-muted">{c.hint}</span>
              </label>
            ))}
          </div>
        </Field>
        <Field label="Related job">
          <select className="select" value={jobId} onChange={(e) => setJobId(e.target.value)}>
            <option value="">Not related to a specific job</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.id}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Priority" hint={`Response within ${sla.response} h · resolution within ${sla.resolution} h`}>
          <select className="select" value={priority} onChange={(e) => setPriority(e.target.value as Complaint['priority'])}>
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
          </select>
        </Field>
        <Field label="Subject" required className="sm:col-span-2">
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Short summary" />
        </Field>
        <Field label="Description" required className="sm:col-span-2" hint={`${desc.trim().length}/15 characters minimum`}>
          <textarea className="textarea" rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="What happened, what you expected, and any reference numbers" />
        </Field>
        <div className="sm:col-span-2">
          <label className="btn-secondary btn-sm cursor-pointer">
            <Paperclip className="h-3.5 w-3.5" /> {att ? att.name : 'Attach file (optional)'}
            <input type="file" className="hidden" onChange={async (e) => e.target.files?.[0] && setAtt(await fileToAttachment(e.target.files[0], user.id))} />
          </label>
        </div>
      </div>
    </Modal>
  );
}
