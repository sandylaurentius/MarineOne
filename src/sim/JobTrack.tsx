import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bell, CircleSlash, FileText, MessageSquareWarning, Paperclip, Receipt, UserCheck } from 'lucide-react';
import { canCustomerSeeJob, customerTimeline, timelineProgress } from '@/api/access';
import { cancelOrder } from '@/api/jobs';
import { useDb } from '@/ui/hooks';
import { fmtDateTime, fmtIDR, fmtNum, fmtRelative } from '@/lib/format';
import { Badge, Card, Dot, EmptyState, KV, PageHeader, ProgressBar, StatusBadge } from '@/ui/kit';
import { VerticalTimeline } from '@/ui/Timeline';
import { DocList, jobDocuments } from '@/ui/DocList';
import { ConfirmDialog } from '@/ui/Modal';
import { ok } from '@/ui/toast';
import { svcNames } from '@/ui/jobBits';
import { useSimActor, useSimUser } from './common';

export default function JobTrack() {
  const { id = '' } = useParams();
  const db = useDb();
  const user = useSimUser();
  const actor = useSimActor();
  const [cancel, setCancel] = useState(false);
  if (!canCustomerSeeJob(db, user, id))
    return <EmptyState title="Job not found" body={`No job ${id} exists for your account.`} action={<Link className="btn-primary" to="/sim/jobs">My jobs</Link>} />;
  const job = db.jobs[id];
  const steps = customerTimeline(db, job);
  const vessel = db.vessels[job.vesselId];
  const loc = db.locations[job.locationId];
  const sv = job.surveyorId ? db.users[job.surveyorId] : undefined;
  const inv = job.invoiceId ? db.invoices[job.invoiceId] : undefined;
  const docs = jobDocuments(db, job, { customer: true });
  const updates = Object.values(db.notifications)
    .filter((n) => n.customerId === job.customerId && n.jobId === job.id)
    .sort((a, b) => b.at.localeCompare(a.at));
  const live = !['closed', 'cancelled'].includes(job.status);

  return (
    <div>
      <PageHeader
        back="/sim/jobs"
        eyebrow="B3 · Track my job"
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span className="num">{job.id}</span> <StatusBadge status={job.status} />
          </span>
        }
        subtitle={`${svcNames(db, job)} · ${vessel?.name ?? ''} · ${loc?.name ?? ''}`}
        actions={
          <>
            {['new', 'confirmed'].includes(job.status) && (
              <button className="btn-danger-outline" onClick={() => setCancel(true)}>
                <CircleSlash className="h-4 w-4" /> Cancel request
              </button>
            )}
            <Link className="btn-secondary" to={`/sim/complaints?new=1&job=${job.id}`}>
              <MessageSquareWarning className="h-4 w-4" /> Raise an issue
            </Link>
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card
            title="Service progress"
            actions={
              live ? (
                <span className="inline-flex items-center gap-1.5 text-2xs font-semibold text-teal-700">
                  <Dot tone="green" pulse /> Live · updated {fmtRelative(job.updatedAt)}
                </span>
              ) : (
                <span className="text-2xs text-ink-muted">Updated {fmtDateTime(job.updatedAt)}</span>
              )
            }
          >
            <div className="mb-4 flex items-center gap-3">
              <ProgressBar value={job.status === 'cancelled' ? 0 : timelineProgress(steps)} tone={job.status === 'closed' ? 'teal' : 'ocean'} height={8} />
              <span className="num text-sm font-semibold text-navy">{job.status === 'cancelled' ? '—' : `${timelineProgress(steps)}%`}</span>
            </div>
            <VerticalTimeline steps={steps} />
          </Card>

          <Card title="Order details">
            <KV
              items={[
                ['Service', svcNames(db, job)],
                ['Vessel', vessel ? `${vessel.name} · IMO ${vessel.imo} · ${vessel.type}` : '—'],
                ['Location', `${loc?.name ?? '—'} · ${db.branches[job.branchId]?.name ?? ''}`],
                ['Requested', fmtDateTime(job.createdAt)],
                ['Preferred start', job.scheduledStart ? fmtDateTime(job.scheduledStart) : '—'],
                ['Vessel ETA / ETD', `${job.eta ? fmtDateTime(job.eta) : '—'} / ${job.etd ? fmtDateTime(job.etd) : '—'}`],
                ['Cargo', `${job.cargo.description}${job.cargo.quantity ? ` · ${fmtNum(job.cargo.quantity)} ${job.cargo.unit ?? ''}` : ''}`],
                ['Your reference', job.customerRef ?? '—'],
                ['Work order', job.workOrderNo ?? 'Issued on confirmation'],
              ]}
            />
            {job.containers && job.containers.length > 0 && (
              <div className="mt-3 overflow-x-auto rounded-md border border-line">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Container</th>
                      <th>Size / type</th>
                      <th>Seal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {job.containers.map((c) => (
                      <tr key={c.number}>
                        <td className="num font-semibold">{c.number}</td>
                        <td>
                          {c.size} ft · {c.type}
                        </td>
                        <td className="num">{c.seal ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {job.instructions && <p className="mt-3 rounded-md bg-canvas p-3 text-[13px] text-ink-soft">“{job.instructions}”</p>}
            {job.attachments.length > 0 && (
              <ul className="mt-3 space-y-1">
                {job.attachments.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 text-[13px]">
                    <Paperclip className="h-3.5 w-3.5 text-ink-muted" />
                    {a.dataUrl ? (
                      <a className="text-ocean hover:underline" href={a.dataUrl} download={a.name}>
                        {a.name}
                      </a>
                    ) : (
                      a.name
                    )}
                    <span className="text-2xs text-ink-muted">{a.sizeKb} KB</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Updates" pad={false}>
            {updates.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-ink-muted">No updates yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {updates.map((n) => (
                  <li key={n.id} className="flex items-start gap-2.5 px-4 py-2.5">
                    <Bell className="mt-0.5 h-4 w-4 shrink-0 text-ocean" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-ink">{n.title}</p>
                      <p className="text-xs text-ink-muted">{n.body}</p>
                    </div>
                    <span className="shrink-0 text-2xs text-ink-muted">{fmtDateTime(n.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Documents" subtitle="Released after QA/QC approval">
            <DocList docs={docs} jobId={job.id} empty="Documents appear here once QA/QC approves the report." />
          </Card>
          {sv && (
            <Card title="Assigned surveyor">
              <div className="flex items-start gap-3 text-[13px]">
                <UserCheck className="mt-0.5 h-5 w-5 text-teal-600" />
                <div>
                  <p className="font-semibold text-ink">{sv.name}</p>
                  <p className="text-xs text-ink-muted">{sv.title}</p>
                  {sv.certifications?.slice(0, 2).map((c) => (
                    <Badge key={c.id} tone="teal" className="mr-1 mt-1 max-w-full whitespace-normal text-left">
                      {c.name}
                    </Badge>
                  ))}
                </div>
              </div>
            </Card>
          )}
          <Card title="Price & invoice">
            {inv ? (
              <div className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="num font-semibold text-navy">{inv.invoiceNo}</span>
                  <Badge tone={inv.status === 'paid' ? 'green' : inv.status === 'overdue' ? 'red' : 'amber'}>{inv.status === 'partially_paid' ? 'Partially paid' : inv.status[0].toUpperCase() + inv.status.slice(1)}</Badge>
                </div>
                <KV
                  items={[
                    ['Total (incl. VAT)', fmtIDR(inv.total)],
                    ['Outstanding', fmtIDR(inv.total - inv.paidAmount)],
                    ['Due', fmtDateTime(inv.dueAt)],
                    ['Virtual account', <span key="va" className="num">{inv.vaNumber} <Badge tone="red">DEMO – DO NOT PAY</Badge></span>],
                  ]}
                />
                <Link to="/sim/documents?tab=invoices" className="inline-flex items-center gap-1 text-xs font-semibold text-ocean">
                  <Receipt className="h-3.5 w-3.5" /> All invoices
                </Link>
              </div>
            ) : (
              <div className="text-[13px]">
                <ul className="space-y-1">
                  {job.pricing.lines.map((l, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="text-ink-soft">{l.description}</span>
                      <span className="num whitespace-nowrap">{fmtIDR(l.amount)}</span>
                    </li>
                  ))}
                  <li className="flex justify-between gap-3 border-t border-line pt-1">
                    <span className="text-ink-soft">Subtotal</span>
                    <span className="num whitespace-nowrap">{fmtIDR(job.pricing.subtotal)}</span>
                  </li>
                  <li className="flex justify-between gap-3">
                    <span className="text-ink-soft">VAT {Math.round(job.pricing.taxRate * 100)}% (demo setting)</span>
                    <span className="num whitespace-nowrap">{fmtIDR(job.pricing.tax)}</span>
                  </li>
                </ul>
                <div className="mt-2 flex justify-between border-t border-line pt-2 font-semibold">
                  <span>Estimated total (incl. VAT)</span>
                  <span className="num whitespace-nowrap">{fmtIDR(job.pricing.total)}</span>
                </div>
                <p className="mt-1 flex items-center gap-1 text-2xs text-ink-muted">
                  <FileText className="h-3 w-3" /> The invoice is issued automatically when the job is closed.
                </p>
              </div>
            )}
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={cancel}
        onClose={() => setCancel(false)}
        tone="danger"
        title={`Cancel ${job.id}?`}
        body="Operations is notified immediately. Requests can be cancelled from the portal until a surveyor is assigned."
        prompt="Reason for cancellation"
        minLength={5}
        confirmLabel="Cancel request"
        onConfirm={(reason) => ok(() => cancelOrder(actor, job.id, reason), `Request ${job.id} cancelled`)}
      />
    </div>
  );
}
