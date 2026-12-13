import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, BadgeCheck, Briefcase, CircleDollarSign, FlaskConical, MessageSquareWarning, PlugZap, Receipt, Ship, Siren, Users } from 'lucide-react';
import { useDb, useLocalState, useNow } from '@/ui/hooks';
import { Callout, Card, PageHeader, SimTag, Stat, StatusBadge } from '@/ui/kit';
import { computeKpis, FLP_TARGETS, monthlySeries, revenueBy, type KpiFilter } from '@/api/kpi';
import { dispatchSlaLeft } from '@/api/jobs';
import { DAY, nowMs, startOfDayWib, wibParts, wibToMs } from '@/lib/clock';
import { fmtIDRCompact, fmtNum, fmtRelative, monthLabelFromKey } from '@/lib/format';
import type { ServiceCode } from '@/data/types';
import { ChartCard, ColumnChart, MeterRow, MiniLine, RankedBars } from './charts';

export type PeriodKey = 'mtd' | '30d' | '90d' | 'ytd';
export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'mtd', label: 'Month to date' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: 'ytd', label: 'Year to date' },
];

export function periodRange(p: PeriodKey, now = nowMs()): { from: number; to: number } {
  const w = wibParts(now);
  if (p === 'mtd') return { from: wibToMs(w.year, w.month, 1), to: now };
  if (p === 'ytd') return { from: wibToMs(w.year, 0, 1), to: now };
  return { from: startOfDayWib(now - (p === '30d' ? 30 : 90) * DAY), to: now };
}

export interface DashFilter {
  period: PeriodKey;
  branchId: string;
  service: string;
}

/** One filter row that scopes every figure below it. */
export function FilterRow({ value, onChange }: { value: DashFilter; onChange: (v: DashFilter) => void }) {
  const db = useDb();
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-md border border-line bg-white p-0.5" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button key={p.key} className={clsx('rounded px-2.5 py-1.5 text-[13px] font-medium', value.period === p.key ? 'bg-navy text-white' : 'text-ink-soft hover:bg-navy-50')} onClick={() => onChange({ ...value, period: p.key })} aria-pressed={value.period === p.key}>
            {p.label}
          </button>
        ))}
      </div>
      <select className="select w-auto" value={value.branchId} onChange={(e) => onChange({ ...value, branchId: e.target.value })} aria-label="Branch">
        <option value="">All branches</option>
        {Object.values(db.branches).map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      <select className="select w-auto" value={value.service} onChange={(e) => onChange({ ...value, service: e.target.value })} aria-label="Service">
        <option value="">All services</option>
        {Object.values(db.services).map((s) => (
          <option key={s.code} value={s.code}>
            {s.shortName}
          </option>
        ))}
      </select>
      {(value.branchId || value.service) && (
        <button className="btn-ghost btn-sm" onClick={() => onChange({ ...value, branchId: '', service: '' })}>
          Clear filters
        </button>
      )}
    </div>
  );
}

const pctFmt = (v: number) => `${Math.round(v)}%`;

export default function Dashboard() {
  const db = useDb();
  const nav = useNavigate();
  const now = useNow(30_000);
  const [flt, setFlt] = useLocalState<DashFilter>('mo.cc.dashFilter', { period: '90d', branchId: '', service: '' });
  const range = periodRange(flt.period, now);
  const f: KpiFilter = { ...range, branchId: flt.branchId || undefined, service: (flt.service || undefined) as ServiceCode | undefined };

  const k = useMemo(() => computeKpis(db, f), [db, f.from, f.to, f.branchId, f.service]); // eslint-disable-line react-hooks/exhaustive-deps
  const months = useMemo(() => monthlySeries(db, f, 6).map((r) => ({ ...r, label: monthLabelFromKey(r.key), revenueMn: r.revenue / 1e6 })), [db, f.branchId, f.service]); // eslint-disable-line react-hooks/exhaustive-deps
  const bySvc = useMemo(() => revenueBy(db, f, 'service'), [db, f.from, f.to, f.branchId, f.service]); // eslint-disable-line react-hooks/exhaustive-deps
  const byBr = useMemo(() => revenueBy(db, f, 'branch'), [db, f.from, f.to, f.branchId, f.service]); // eslint-disable-line react-hooks/exhaustive-deps

  const svcRows = Object.entries(bySvc)
    .map(([key, value]) => ({ key, label: db.services[key]?.shortName ?? key, value }))
    .sort((a, b) => b.value - a.value);
  const svcTop = svcRows.slice(0, 7);
  if (svcRows.length > 7) svcTop.push({ key: 'other', label: 'Other services', value: svcRows.slice(7).reduce((s, r) => s + r.value, 0) });
  const brRows = Object.entries(byBr)
    .map(([key, value]) => ({ key, label: db.branches[key]?.name ?? key, value }))
    .sort((a, b) => b.value - a.value);

  // Live alerts
  const jobs = Object.values(db.jobs);
  const breaches = jobs.filter((j) => j.status === 'confirmed' && (dispatchSlaLeft(j, now) ?? 1) < 0);
  const sos = Object.values(db.sosAlerts).filter((s) => s.status === 'active');
  const revisions = jobs.filter((j) => j.status === 'revision');
  const overdue = Object.values(db.invoices).filter((i) => i.status === 'overdue');
  const escalated = Object.values(db.complaints).filter((c) => c.escalated && (c.status === 'open' || c.status === 'in_progress'));
  const outage = db.meta.integrationOutage;
  const featured = db.jobs[db.meta.trackedJobId];
  const draftJob = db.jobs[db.meta.draftDemoJobId];
  const activity = Object.values(db.activity)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 9);
  const periodLabel = PERIODS.find((p) => p.key === flt.period)?.label.toLowerCase();

  return (
    <div>
      <PageHeader eyebrow="A1 · Executive Dashboard" title="Executive Dashboard" subtitle="Marine One operating performance computed from the demo records." />

      <FilterRow value={flt} onChange={setFlt} />

      {/* ---------------- Live alerts ---------------- */}
      {(breaches.length > 0 || sos.length > 0 || outage.length > 0 || escalated.length > 0) && (
        <div className="mb-4 grid gap-2 lg:grid-cols-2">
          {sos.length > 0 && (
            <Callout tone="danger" icon={<Siren />} title={`${sos.length} active SOS alert${sos.length > 1 ? 's' : ''} (demo)`} action={<Link className="btn-danger btn-sm" to="/cc/operations?tab=sos">Respond</Link>}>
              {sos.map((s) => `${db.users[s.surveyorId]?.name ?? s.surveyorId} – ${s.incidentType}`).join(' · ')}
            </Callout>
          )}
          {breaches.length > 0 && (
            <Callout tone="warning" icon={<AlertTriangle />} title={`${breaches.length} job${breaches.length > 1 ? 's' : ''} past the 2-hour dispatch SLA`} action={<Link className="btn-secondary btn-sm" to="/cc/dispatch">Open dispatch</Link>}>
              {breaches.map((j) => j.id).join(', ')}
            </Callout>
          )}
          {escalated.length > 0 && (
            <Callout tone="warning" icon={<MessageSquareWarning />} title={`${escalated.length} complaint${escalated.length > 1 ? 's' : ''} escalated (response SLA breached)`} action={<Link className="btn-secondary btn-sm" to="/cc/complaints">Review</Link>}>
              {escalated.map((c) => c.ticketNo).join(', ')}
            </Callout>
          )}
          {outage.length > 0 && (
            <Callout tone="sim" icon={<PlugZap />} title="Simulated integration outage" action={<Link className="btn-secondary btn-sm" to="/cc/integrations">Integration monitor</Link>}>
              {outage.join(', ')} – messages are queued and retried when the outage ends.
            </Callout>
          )}
        </div>
      )}

      {/* ---------------- Simulated operating performance ---------------- */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="section-title">Operating performance</h2>
        <SimTag title="Computed live from the demo records in this browser – not SUCOFINDO production data">Simulated demo data</SimTag>
        <span className="text-xs text-ink-muted">{periodLabel}{flt.branchId ? ` · ${db.branches[flt.branchId]?.name}` : ''}{flt.service ? ` · ${db.services[flt.service]?.shortName}` : ''}</span>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Invoiced revenue" value={fmtIDRCompact(k.revenue)} sub={`${k.invoicesIssued} invoices · excl. VAT`} icon={<CircleDollarSign />} tone="ocean" onClick={() => nav('/cc/billing')} />
        <Stat label="Collected" value={fmtIDRCompact(k.collected)} sub="Payments received (VA demo)" icon={<Receipt />} tone="teal" onClick={() => nav('/cc/billing')} />
        <Stat label="Active jobs" value={fmtNum(k.activeJobs)} sub={`${k.activeVessels} vessels served now`} icon={<Briefcase />} onClick={() => nav('/cc/orders')} />
        <Stat label="Completed jobs" value={fmtNum(k.completedJobs)} sub={`${k.certificatesIssued} certificates issued`} icon={<BadgeCheck />} tone="teal" onClick={() => nav('/cc/orders?status=closed')} />
        <Stat label="Surveyors deployed" value={`${k.surveyorsDeployed} / ${k.surveyorsOnDuty}`} sub="In field / on duty" icon={<Users />} onClick={() => nav('/cc/dispatch')} />
        <Stat label="Vessels tracked" value={fmtNum(Object.keys(db.vessels).length)} sub="Simulated AIS feed" icon={<Ship />} onClick={() => nav('/cc/map')} />
        <Stat label="Lab samples open" value={fmtNum(Object.values(db.labSamples).filter((s) => s.status !== 'coa_issued').length)} sub="SIMLAB (simulated)" icon={<FlaskConical />} tone="ocean" onClick={() => nav('/cc/lab')} />
        <Stat label="Open complaints" value={fmtNum(k.complaintsOpen)} sub={`${k.complaintsInRange} raised in period`} icon={<MessageSquareWarning />} tone={k.complaintsOpen ? 'amber' : 'teal'} onClick={() => nav('/cc/complaints')} />
      </div>

      <div className="mb-4 grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <ChartCard
          title="Invoiced revenue by month"
          subtitle="IDR million, excluding VAT · last 6 months · simulated records"
          table={{ columns: ['Month', 'Revenue (IDR)', 'Jobs closed'], rows: months.map((m) => [m.label, fmtNum(m.revenue), m.jobs]) }}
        >
          <ColumnChart data={months} x="label" y="revenueMn" name="Invoiced revenue (IDR mn)" fmt={(v) => `${fmtNum(v, v < 10 ? 1 : 0)} mn`} axisFmt={(v) => fmtNum(v)} labelKeys={[months[months.length - 1]?.label]} fill />
        </ChartCard>

        <Card title="Service standards" subtitle={`Compliance in ${periodLabel}, from job timestamps`} actions={<Link to="/cc/excellence" className="text-xs font-semibold text-ocean hover:underline">Details</Link>}>
          <div className="-my-2 divide-y divide-line">
            <MeterRow label="Surveyor dispatched ≤ 2 h" pct={k.dispatch.pct} detail={`${k.dispatch.num}/${k.dispatch.den} jobs · median ${k.medianDispatch === null ? '—' : `${Math.round(k.medianDispatch)} min`}`} standard="Standard: ≤ 2 h after confirmation" />
            <MeterRow label="Evidence uploaded same shift" pct={k.sameShift.pct} detail={`${k.sameShift.num}/${k.sameShift.den} field reports`} standard="Standard: same shift" />
            <MeterRow label="Certificate same day" pct={k.sameDayCert.pct} detail={`${k.sameDayCert.num}/${k.sameDayCert.den} certificates`} standard="Standard: ≤ 12 h after data complete" />
            <MeterRow label="Invoice ≤ 1 day after close" pct={k.invoiceOneDay.pct} detail={`${k.invoiceOneDay.num}/${k.invoiceOneDay.den} invoices`} target={{ value: FLP_TARGETS.process2027.invoicesOnSchedule, label: `FLP 2027: invoices on schedule ≥ ${FLP_TARGETS.process2027.invoicesOnSchedule}%` }} />
            <MeterRow label="Complaints resolved within SLA" pct={k.complaintSla.pct} detail={`${k.complaintSla.num}/${k.complaintSla.den} resolved tickets`} target={{ value: FLP_TARGETS.process2027.complaintsWithinSla, label: `FLP 2027 target ≥ ${FLP_TARGETS.process2027.complaintsWithinSla}%` }} />
            <MeterRow label="Orders submitted via SIM portal" pct={k.portalShare.pct} detail={`${k.portalShare.num}/${k.portalShare.den} orders (proxy for portal adoption)`} target={{ value: FLP_TARGETS.process2027.jobsTrackedOnPortal, label: `FLP 2027: ${FLP_TARGETS.process2027.jobsTrackedOnPortal}% of jobs tracked on portal` }} />
          </div>
        </Card>
      </div>

      <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {(
          [
            ['dispatchPct', 'Dispatch ≤ 2 h', undefined],
            ['shiftPct', 'Same-shift evidence', undefined],
            ['certPct', 'Same-day certificate', undefined],
            ['invPct', 'Invoice ≤ 1 day', { value: FLP_TARGETS.process2027.invoicesOnSchedule, label: `FLP ${FLP_TARGETS.process2027.invoicesOnSchedule}%` }],
          ] as const
        ).map(([key, label, target]) => (
          <ChartCard key={key} title={label} subtitle="% of jobs per month" table={{ columns: ['Month', '%'], rows: months.map((m) => [m.label, m[key] === null ? '—' : `${(m[key] as number).toFixed(1)}%`]) }}>
            <MiniLine data={months} x="label" y={key} name={label} fmt={pctFmt} tickFmt={(l) => l.split(' ')[0]} target={target ? { ...target } : undefined} />
          </ChartCard>
        ))}
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Revenue by service" subtitle={`Invoiced, ${periodLabel} · multi-service jobs split evenly`} table={{ columns: ['Service', 'Revenue (IDR)'], rows: svcRows.map((r) => [r.label, fmtNum(r.value)]) }}>
          <RankedBars rows={svcTop} fmt={fmtIDRCompact} onSelect={(key) => key !== 'other' && setFlt({ ...flt, service: key })} />
        </ChartCard>
        <ChartCard title="Revenue by branch" subtitle={`Invoiced, ${periodLabel} · click a branch to filter`} table={{ columns: ['Branch', 'Revenue (IDR)'], rows: brRows.map((r) => [r.label, fmtNum(r.value)]) }}>
          <RankedBars rows={brRows} fmt={fmtIDRCompact} onSelect={(key) => setFlt({ ...flt, branchId: key })} />
        </ChartCard>
      </div>

      {/* ---------------- Live operations ---------------- */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card title="Demonstration jobs" subtitle="Featured end-to-end scenarios">
          <div className="space-y-3">
            {[featured, draftJob].filter(Boolean).map((j) => (
              <Link key={j!.id} to={`/cc/orders/${j!.id}`} className="flex items-center justify-between gap-3 rounded-md border border-line p-3 hover:border-ocean-200">
                <div className="min-w-0">
                  <p className="num text-sm font-semibold text-ocean">{j!.id}</p>
                  <p className="truncate text-xs text-ink-soft">
                    {j!.serviceCodes.map((c) => db.services[c]?.shortName).join(' + ')} · {db.vessels[j!.vesselId]?.name} · {db.customers[j!.customerId]?.name}
                  </p>
                </div>
                <StatusBadge status={j!.status} />
              </Link>
            ))}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <Link to="/cc/qa" className="rounded-md bg-canvas p-2 hover:bg-navy-50">
                <b className="num block text-base text-navy">{jobs.filter((j) => j.status === 'qa_review').length}</b>QA/QC queue
              </Link>
              <Link to="/cc/orders?status=field" className="rounded-md bg-canvas p-2 hover:bg-navy-50">
                <b className="num block text-base text-navy">{revisions.length}</b>In revision
              </Link>
              <Link to="/cc/billing" className="rounded-md bg-canvas p-2 hover:bg-navy-50">
                <b className="num block text-base text-navy">{overdue.length}</b>Overdue invoices
              </Link>
            </div>
          </div>
        </Card>
        <Card title="Latest activity" subtitle="Audit trail across Command Center, SIM and DEV" pad={false}>
          <ul className="divide-y divide-line">
            {activity.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-4 py-2">
                <span className="mt-0.5 w-12 shrink-0 rounded bg-navy-50 py-0.5 text-center font-mono text-[10px] font-semibold text-navy-600">{a.app}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-ink">
                    {a.action}
                    {a.jobId && (
                      <Link to={`/cc/orders/${a.jobId}`} className="num ml-1.5 text-xs font-semibold text-ocean hover:underline">
                        {a.jobId}
                      </Link>
                    )}
                  </p>
                  <p className="truncate text-2xs text-ink-muted">
                    {a.actorName}
                    {a.details ? ` · ${a.details}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-2xs text-ink-muted">{fmtRelative(a.at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
