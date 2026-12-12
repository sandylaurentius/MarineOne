import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, FilePlus2, FileText, ListChecks, MessageSquareWarning, Receipt, Ship } from 'lucide-react';
import { customerDocsForJob, customerJobs, customerTimeline, timelineProgress } from '@/api/access';
import { useDb } from '@/ui/hooks';
import { fmtDateTime, fmtIDR, fmtIDRCompact, fmtRelative } from '@/lib/format';
import { Badge, Card, EmptyState, ProgressBar, Stat, StatusBadge } from '@/ui/kit';
import { svcNames } from '@/ui/jobBits';
import { useCustomer, useSimUser } from './common';

export default function SimHome() {
  const db = useDb();
  const user = useSimUser();
  const customer = useCustomer();
  const jobs = useMemo(() => customerJobs(db, customer.id), [db, customer.id]);
  const active = jobs.filter((j) => !['closed', 'cancelled'].includes(j.status));
  const invoices = Object.values(db.invoices).filter((i) => i.customerId === customer.id);
  const outstanding = invoices.filter((i) => i.status !== 'paid');
  const outstandingAmt = outstanding.reduce((a, i) => a + i.total - i.paidAmount, 0);
  const overdue = outstanding.filter((i) => i.status === 'overdue').length;
  const complaints = Object.values(db.complaints).filter((c) => c.customerId === customer.id);
  const openComplaints = complaints.filter((c) => c.status === 'open' || c.status === 'in_progress');
  const certs = jobs
    .map((j) => ({ j, d: customerDocsForJob(db, j) }))
    .filter((x) => x.d.certificate)
    .sort((a, b) => (b.d.certificate!.issuedAt ?? '').localeCompare(a.d.certificate!.issuedAt ?? ''))
    .slice(0, 5);
  const featured = db.jobs[db.meta.trackedJobId];
  const showFeatured = featured && featured.customerId === customer.id && !['closed', 'cancelled'].includes(featured.status);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-2xs font-semibold uppercase tracking-wider text-ocean">B1 · Customer dashboard</p>
          <h1 className="page-title">Welcome, {user.name.split(' ')[0]}</h1>
          <p className="text-[13px] text-ink-muted">
            {customer.name} · {customer.accountTier} · payment terms {customer.paymentTermsDays} days
          </p>
        </div>
        <Link to="/sim/request" className="btn-primary">
          <FilePlus2 className="h-4 w-4" /> Request service
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Active jobs" value={active.length} icon={<ListChecks />} tone="ocean" sub={`${jobs.length} jobs in total`} />
        <Stat label="Certificates issued" value={jobs.filter((j) => j.certifiedAt).length} icon={<Award />} tone="teal" sub="QA/QC approved" />
        <Stat label="Outstanding invoices" value={<span title={fmtIDR(outstandingAmt)}>{fmtIDRCompact(outstandingAmt)}</span>} icon={<Receipt />} tone={overdue ? 'red' : 'navy'} sub={`${outstanding.length} open${overdue ? ` · ${overdue} overdue` : ''}`} />
        <Stat label="Open complaints" value={openComplaints.length} icon={<MessageSquareWarning />} tone={openComplaints.length ? 'amber' : 'navy'} sub="Tracked against SLA" />
      </div>

      {showFeatured && (
        <Link to={`/sim/jobs/${featured.id}`} className="card flex flex-col gap-3 border-ocean-200 p-4 hover:shadow-pop sm:flex-row sm:items-center sm:gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center sm:gap-4">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-ocean-50 text-ocean">
              <Ship className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-2xs font-semibold uppercase tracking-wider text-ocean">Featured demo job</p>
              <p className="font-heading text-[15px] font-semibold text-navy">
                {featured.id} · {svcNames(db, featured)}
              </p>
              <p className="text-xs text-ink-muted">
                {db.vessels[featured.vesselId]?.name} · {featured.containers?.[0]?.number ?? ''}
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 pl-[52px] sm:pl-0">
            <StatusBadge status={featured.status} />
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-ocean">
              Track <ArrowRight className="h-4 w-4" />
            </span>
          </div>
        </Link>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Active jobs" className="lg:col-span-2" actions={<Link to="/sim/jobs" className="text-xs font-semibold text-ocean">All jobs</Link>} pad={false}>
          {active.length === 0 ? (
            <EmptyState compact title="No active jobs" body="Request a service to get started." action={<Link to="/sim/request" className="btn-primary btn-sm">Request service</Link>} />
          ) : (
            <ul className="divide-y divide-line">
              {active.slice(0, 7).map((j) => {
                const steps = customerTimeline(db, j);
                const cur = steps.find((s) => s.state === 'current' || s.state === 'attention');
                return (
                  <li key={j.id}>
                    <Link to={`/sim/jobs/${j.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="num text-[13px] font-semibold text-ocean">{j.id}</span>
                          <span className="truncate text-xs text-ink-muted">{svcNames(db, j, true)}</span>
                        </div>
                        <p className="truncate text-xs text-ink-soft">
                          {db.vessels[j.vesselId]?.name} · {db.locations[j.locationId]?.name}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <ProgressBar value={timelineProgress(steps)} className="max-w-[220px]" />
                          <span className="truncate text-2xs text-ink-muted">{cur?.label ?? 'Completed'}</span>
                        </div>
                      </div>
                      <StatusBadge status={j.status} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="space-y-5">
          <Card title="Latest certificates" actions={<Link to="/sim/documents" className="text-xs font-semibold text-ocean">Documents</Link>} pad={false}>
            {certs.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-ink-muted">No certificates yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {certs.map(({ j, d }) => (
                  <li key={j.id}>
                    <Link to={`/sim/jobs/${j.id}`} className="flex items-center gap-2 px-4 py-2.5 hover:bg-canvas">
                      <FileText className="h-4 w-4 shrink-0 text-teal-600" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">{d.certificate!.title}</span>
                        <span className="num block text-2xs text-ink-muted">
                          {d.certificate!.certNo} · {fmtRelative(d.certificate!.issuedAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Invoices due" pad={false}>
            {outstanding.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-ink-muted">No outstanding invoices.</p>
            ) : (
              <ul className="divide-y divide-line">
                {outstanding
                  .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
                  .slice(0, 5)
                  .map((i) => (
                    <li key={i.id} className="flex items-center gap-2 px-4 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="num block text-[13px] font-medium text-ink">{i.invoiceNo}</span>
                        <span className="block text-2xs text-ink-muted">Due {fmtDateTime(i.dueAt)}</span>
                      </span>
                      <span className="num text-[13px] font-semibold text-navy">{fmtIDR(i.total - i.paidAmount)}</span>
                      {i.status === 'overdue' && <Badge tone="red">Overdue</Badge>}
                    </li>
                  ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
