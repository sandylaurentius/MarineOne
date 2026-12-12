import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Clock, MessageSquarePlus, MessageSquareWarning, Paperclip, Send } from 'lucide-react';
import type { Attachment, Complaint, ComplaintCategory } from '@/data/types';
import { COMPLAINT_CATEGORIES, SLA_BY_PRIORITY, addComplaintMessage, closeComplaint, createComplaint, resolveComplaint } from '@/api/complaints';
import { customerJobs } from '@/api/access';
import { useDb, useMediaQuery, useNow } from '@/ui/hooks';
import { Badge, EmptyState, Field, PageHeader, SearchInput, Stat } from '@/ui/kit';
import { Modal } from '@/ui/Modal';
import { act, ok, toast } from '@/ui/toast';
import { ComplaintSla, ComplaintStatus, fileToAttachment, MessageThread, PRIORITY_TONE } from '@/ui/complaintBits';
import { fmtDateTime } from '@/lib/format';
import { FLP_TARGETS } from '@/api/kpi';
import { useCan, useCCActor, useCCUser, SwitchRoleHint } from './common';

const FILTERS: { key: string; label: string; match: (c: Complaint, now: number) => boolean }[] = [
  { key: 'active', label: 'Open & in progress', match: (c) => c.status === 'open' || c.status === 'in_progress' },
  { key: 'overdue', label: 'SLA at risk', match: (c, now) => (c.status === 'open' || c.status === 'in_progress') && (Date.parse(c.resolutionDueAt) < now || (!c.firstResponseAt && Date.parse(c.responseDueAt) < now + 2 * 3600_000)) },
  { key: 'escalated', label: 'Escalated', match: (c) => c.escalated && c.status !== 'closed' },
  { key: 'resolved', label: 'Resolved', match: (c) => c.status === 'resolved' },
  { key: 'closed', label: 'Closed', match: (c) => c.status === 'closed' },
  { key: 'all', label: 'All', match: () => true },
];

export default function Complaints() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const now = useNow(30_000);
  const wide = useMediaQuery('(min-width: 1100px)');
  const canManage = useCan('complaints');
  const [filter, setFilter] = useState('active');
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const all = useMemo(() => Object.values(db.complaints).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [db.complaints]);
  const fdef = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const list = all
    .filter((c) => fdef.match(c, now))
    .filter((c) => !cat || c.category === cat)
    .filter((c) => !q || [c.ticketNo, c.subject, c.jobId ?? '', db.customers[c.customerId]?.name ?? ''].some((s) => s.toLowerCase().includes(q.toLowerCase())));
  const sel = id ? db.complaints[id] : wide ? list[0] : undefined;
  const resolved = all.filter((c) => c.resolvedAt);
  const withinSla = resolved.filter((c) => Date.parse(c.resolvedAt!) <= Date.parse(c.resolutionDueAt));

  return (
    <div>
      <PageHeader
        eyebrow="Customer Complaints"
        title="Complaint desk"
        subtitle="Tickets from the SIM portal and phone/email intake, with response and resolution SLAs and automatic escalation."
        actions={
          canManage ? (
            <button className="btn btn-primary" onClick={() => setNewOpen(true)}>
              <MessageSquarePlus className="h-4 w-4" /> Log complaint
            </button>
          ) : (
            <SwitchRoleHint perm="complaints" />
          )
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Open tickets" value={all.filter((c) => c.status === 'open' || c.status === 'in_progress').length} icon={<MessageSquareWarning />} tone="amber" onClick={() => setFilter('active')} />
        <Stat label="Awaiting first response" value={all.filter((c) => c.status === 'open' && !c.firstResponseAt).length} icon={<Clock />} onClick={() => setFilter('overdue')} />
        <Stat label="Escalated" value={all.filter((c) => c.escalated && c.status !== 'closed').length} icon={<AlertTriangle />} tone="red" onClick={() => setFilter('escalated')} />
        <Stat label="Resolved within SLA" value={resolved.length ? `${Math.round((withinSla.length / resolved.length) * 100)}%` : '—'} sub={`FLP 2027 target ≥ ${FLP_TARGETS.process2027.complaintsWithinSla}% · ${withinSla.length}/${resolved.length}`} icon={<CheckCircle2 />} tone="teal" />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {FILTERS.map((f) => (
            <button key={f.key} className={clsx('chip shrink-0', filter === f.key && 'chip-active')} onClick={() => setFilter(f.key)}>
              {f.label} <span className="num text-2xs opacity-70">{all.filter((c) => f.match(c, now)).length}</span>
            </button>
          ))}
        </div>
        <select className="select w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {COMPLAINT_CATEGORIES.map((c) => (
            <option key={c.value}>{c.value}</option>
          ))}
        </select>
        <SearchInput value={q} onChange={setQ} placeholder="Ticket, subject, customer, Job ID" className="w-full sm:ml-auto sm:w-64" />
      </div>

      {id && !sel ? (
        <EmptyState title="Ticket not found" action={<Link to="/cc/complaints" className="btn-primary">All tickets</Link>} />
      ) : (
        <div className={clsx('grid gap-4', wide && 'grid-cols-[400px_minmax(0,1fr)]')}>
          {(wide || !id) && (
            <div className="card max-h-[calc(100vh-280px)] overflow-y-auto">
              {list.length === 0 ? (
                <EmptyState compact title="No tickets in this view" />
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((c) => (
                    <li key={c.id}>
                      <button className={clsx('w-full px-4 py-3 text-left', sel?.id === c.id ? 'bg-ocean-50' : 'hover:bg-canvas')} onClick={() => nav(`/cc/complaints/${c.id}`)}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="num text-xs font-semibold text-ocean">{c.ticketNo}</span>
                          <span className="flex items-center gap-1">
                            {c.escalated && c.status !== 'closed' && <Badge tone="red">Escalated</Badge>}
                            <ComplaintStatus c={c} />
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[13px] font-medium text-ink">{c.subject}</p>
                        <p className="truncate text-2xs text-ink-muted">
                          {db.customers[c.customerId]?.name} · {c.category} · <span className={clsx(c.priority === 'High' && 'font-semibold text-red-700')}>{c.priority}</span>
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
          {sel && <TicketPanel key={sel.id} c={sel} onBack={!wide ? () => nav('/cc/complaints') : undefined} />}
        </div>
      )}
      <LogComplaint open={newOpen} onClose={() => setNewOpen(false)} onCreated={(cid) => nav(`/cc/complaints/${cid}`)} />
    </div>
  );
}

function TicketPanel({ c, onBack }: { c: Complaint; onBack?: () => void }) {
  const db = useDb();
  const actor = useCCActor();
  const user = useCCUser();
  const canReply = useCan('complaints:view');
  const canManage = useCan('complaints');
  const [text, setText] = useState('');
  const [att, setAtt] = useState<Attachment>();
  const [resolveOpen, setResolveOpen] = useState(false);
  const [rootCause, setRootCause] = useState('');
  const [resolution, setResolution] = useState('');
  const cust = db.customers[c.customerId];
  const job = c.jobId ? db.jobs[c.jobId] : undefined;
  const send = () => {
    if (ok(() => addComplaintMessage(actor, c.id, text, att), 'Reply sent to customer', c.firstResponseAt ? undefined : 'First response recorded against the response SLA.')) {
      setText('');
      setAtt(undefined);
    }
  };
  return (
    <div className="card flex min-h-[480px] flex-col">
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
          {c.escalated && <Badge tone="red">Escalated {c.escalatedAt ? fmtDateTime(c.escalatedAt) : ''}</Badge>}
        </div>
        <h2 className="mt-1 font-heading text-[16px] font-semibold text-navy">{c.subject}</h2>
        <p className="text-xs text-ink-muted">
          {cust?.name} ({cust?.accountTier}) · {c.category} · opened {fmtDateTime(c.createdAt)} by {db.users[c.createdBy]?.name ?? 'customer'}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {job && (
            <Link to={`/cc/orders/${job.id}`} className="num font-semibold text-ocean hover:underline">
              {job.id}
            </Link>
          )}
          <span className="text-ink-muted">Technical PIC: {db.users[c.technicalPicId]?.name ?? '—'}</span>
        </div>
        <div className="mt-2">
          <ComplaintSla c={c} />
        </div>
        {c.resolution && (
          <div className="mt-2 rounded-md border border-teal-200 bg-teal-50 p-2.5 text-xs text-teal-900">
            <b>Root cause:</b> {c.rootCause}
            <br />
            <b>Resolution:</b> {c.resolution}
          </div>
        )}
      </header>
      <div className="flex-1 overflow-y-auto bg-canvas/60 p-4">
        <MessageThread c={c} viewer="sucofindo" />
      </div>
      {c.status === 'closed' ? (
        <p className="border-t border-line p-3 text-xs text-ink-muted">Ticket closed. The customer can re-open it from the SIM portal.</p>
      ) : (
        <div className="border-t border-line p-3">
          {canReply ? (
            <>
              <textarea className="textarea" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Reply to the customer…" />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="btn-ghost btn-sm cursor-pointer">
                  <Paperclip className="h-3.5 w-3.5" /> {att ? att.name : 'Attach'}
                  <input type="file" className="hidden" onChange={async (e) => e.target.files?.[0] && setAtt(await fileToAttachment(e.target.files[0], user.id))} />
                </label>
                <span className="flex-1" />
                {canManage && (c.status === 'open' || c.status === 'in_progress') && (
                  <button className="btn-secondary btn-sm" onClick={() => setResolveOpen(true)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                  </button>
                )}
                {canManage && c.status === 'resolved' && (
                  <button className="btn-secondary btn-sm" onClick={() => ok(() => closeComplaint(actor, c.id), 'Ticket closed')}>
                    Close ticket
                  </button>
                )}
                <button className="btn-primary btn-sm" disabled={text.trim().length < 2} onClick={send}>
                  <Send className="h-3.5 w-3.5" /> Send reply
                </button>
              </div>
            </>
          ) : (
            <SwitchRoleHint perm="complaints" />
          )}
        </div>
      )}
      <Modal
        open={resolveOpen}
        onClose={() => setResolveOpen(false)}
        title={`Resolve ${c.ticketNo}`}
        subtitle="The resolution is sent to the customer; root cause feeds the complaint-area analysis."
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setResolveOpen(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" onClick={() => ok(() => resolveComplaint(actor, c.id, rootCause, resolution), 'Ticket resolved', 'The customer can accept & close or re-open it.') && setResolveOpen(false)}>
              Resolve ticket
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Root cause" required hint="Internal: process step, system or behaviour that caused the issue">
            <textarea className="textarea" rows={2} value={rootCause} onChange={(e) => setRootCause(e.target.value)} />
          </Field>
          <Field label="Resolution" required hint="What was done – visible to the customer">
            <textarea className="textarea" rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

function LogComplaint({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const db = useDb();
  const actor = useCCActor();
  const [customerId, setCustomerId] = useState('');
  const [jobId, setJobId] = useState('');
  const [category, setCategory] = useState<ComplaintCategory>('Work process & quality');
  const [priority, setPriority] = useState<Complaint['priority']>('Medium');
  const [subject, setSubject] = useState('');
  const [desc, setDesc] = useState('');
  useEffect(() => {
    if (open) {
      setCustomerId('');
      setJobId('');
      setSubject('');
      setDesc('');
      setPriority('Medium');
    }
  }, [open]);
  const jobs = customerId ? customerJobs(db, customerId) : [];
  const sla = SLA_BY_PRIORITY[priority];
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Log complaint (phone / email intake)"
      size="lg"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              if (!customerId) return toast.error('Select the customer first');
              const cid = act(() => createComplaint(actor, { customerId, jobId: jobId || undefined, category, subject, description: desc, priority }), 'Ticket created – technical PIC notified');
              if (cid) {
                onClose();
                onCreated(cid);
              }
            }}
          >
            Create ticket
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer" required>
          <select className="select" value={customerId} onChange={(e) => { setCustomerId(e.target.value); setJobId(''); }}>
            <option value="">Select customer…</option>
            {Object.values(db.customers).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Related job">
          <select className="select" value={jobId} onChange={(e) => setJobId(e.target.value)} disabled={!customerId}>
            <option value="">Not job-specific</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.id}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category" required>
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value as ComplaintCategory)}>
            {COMPLAINT_CATEGORIES.map((c) => (
              <option key={c.value}>{c.value}</option>
            ))}
          </select>
        </Field>
        <Field label="Priority" hint={`Response ${sla.response} h · resolution ${sla.resolution} h`}>
          <select className="select" value={priority} onChange={(e) => setPriority(e.target.value as Complaint['priority'])}>
            <option>Low</option>
            <option>Medium</option>
            <option>High</option>
          </select>
        </Field>
        <Field label="Subject" required className="sm:col-span-2">
          <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label="Description" required className="sm:col-span-2" hint="Min. 15 characters">
          <textarea className="textarea" rows={4} value={desc} onChange={(e) => setDesc(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
