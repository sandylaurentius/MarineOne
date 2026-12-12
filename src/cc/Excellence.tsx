import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Info } from 'lucide-react';
import { useDb, useLocalState, useNow } from '@/ui/hooks';
import { Badge, Card, PageHeader, SimTag } from '@/ui/kit';
import { Modal } from '@/ui/Modal';
import { computeKpis, FLP_TARGETS, jobMatches, type KpiFilter } from '@/api/kpi';
import { DISPATCH_SLA_MIN } from '@/api/jobs';
import { CALIBRATED_TYPES } from '@/data/seed/reference';
import { DAY, HOUR } from '@/lib/clock';
import { fmtDate, fmtDateTime, fmtIDRCompact, fmtNum } from '@/lib/format';
import type { Job, ServiceCode } from '@/data/types';
import { ChartCard } from './charts';
import { FilterRow, periodRange, PERIODS, type DashFilter } from './Dashboard';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AXIS, ChartTip, GRID, SERIES, TICK } from './charts';

const t = (iso?: string) => (iso ? Date.parse(iso) : NaN);
type Drill = { title: string; columns: string[]; rows: { jobId?: string; cells: (string | number)[]; flag?: boolean }[] } | null;

export default function Excellence() {
  const db = useDb();
  const now = useNow(60_000);
  const [flt, setFlt] = useLocalState<DashFilter>('mo.cc.dashFilter', { period: '90d', branchId: '', service: '' });
  const range = periodRange(flt.period, now);
  const f: KpiFilter = { ...range, branchId: flt.branchId || undefined, service: (flt.service || undefined) as ServiceCode | undefined };
  const inR = (iso?: string) => !!iso && t(iso) >= f.from && t(iso) <= f.to;
  const [drill, setDrill] = useState<Drill>(null);

  const k = useMemo(() => computeKpis(db, f), [db, f.from, f.to, f.branchId, f.service]); // eslint-disable-line react-hooks/exhaustive-deps
  const jobs = useMemo(() => Object.values(db.jobs).filter((j) => jobMatches(j, f)), [db.jobs, f.branchId, f.service]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = (id?: string) => (id ? db.users[id]?.name ?? id : '—');

  // Dispatch distribution
  const dispatched = jobs.filter((j) => j.assignedAt && j.confirmedAt && inR(j.assignedAt)).map((j) => ({ j, min: (t(j.assignedAt) - t(j.confirmedAt)) / 60000 }));
  const BINS = [
    { label: '0–30', lo: 0, hi: 30 },
    { label: '30–60', lo: 30, hi: 60 },
    { label: '60–90', lo: 60, hi: 90 },
    { label: '90–120', lo: 90, hi: 120 },
    { label: '120–180', lo: 120, hi: 180 },
    { label: '> 180', lo: 180, hi: Infinity },
  ];
  const hist = BINS.map((b) => ({ ...b, n: dispatched.filter((d) => d.min >= b.lo && d.min < b.hi).length, over: b.lo >= DISPATCH_SLA_MIN }));

  // First-pass yield at QA/QC
  const approved = jobs.filter((j) => inR(j.approvedAt));
  const fpy = approved.filter((j) => j.revisionCount === 0);

  // Per surveyor
  const submitted = jobs.filter((j) => inR(j.fieldSubmittedAt) && j.surveyorId);
  const bySv = new Map<string, Job[]>();
  for (const j of submitted) bySv.set(j.surveyorId!, [...(bySv.get(j.surveyorId!) ?? []), j]);
  const svRows = [...bySv.entries()]
    .map(([id, js]) => {
      const hrs = js.filter((j) => j.startedAt).map((j) => (t(j.fieldSubmittedAt) - t(j.startedAt)) / HOUR);
      return {
        id,
        name: name(id),
        branch: db.branches[db.users[id]?.branchId ?? '']?.name ?? '—',
        jobs: js.length,
        avgHours: hrs.length ? hrs.reduce((s, x) => s + x, 0) / hrs.length : null,
        revisions: js.reduce((s, j) => s + j.revisionCount, 0),
        sameShift: js.filter((j) => j.summary?.sameShiftEvidence).length,
      };
    })
    .sort((a, b) => b.jobs - a.jobs);

  // Per branch
  const brRows = Object.values(db.branches)
    .filter((b) => !f.branchId || b.id === f.branchId)
    .map((b) => {
      const bj = jobs.filter((j) => j.branchId === b.id);
      const created = bj.filter((j) => inR(j.createdAt) && j.status !== 'cancelled');
      const disp = bj.filter((j) => j.assignedAt && j.confirmedAt && inR(j.assignedAt));
      const dispOk = disp.filter((j) => (t(j.assignedAt) - t(j.confirmedAt)) / 60000 <= DISPATCH_SLA_MIN);
      const rev = Object.values(db.invoices)
        .filter((i) => inR(i.issuedAt) && bj.some((j) => j.id === i.jobId))
        .reduce((s, i) => s + i.subtotal, 0);
      const compl = Object.values(db.complaints).filter((c) => c.jobId && db.jobs[c.jobId]?.branchId === b.id && inR(c.createdAt)).length;
      const appr = bj.filter((j) => inR(j.approvedAt));
      return { b, created: created.length, revenue: rev, dispatch: disp.length ? (dispOk.length / disp.length) * 100 : null, dispN: disp.length, fpy: appr.length ? (appr.filter((j) => j.revisionCount === 0).length / appr.length) * 100 : null, complaints: compl };
    });

  // Calibration
  const eq = Object.values(db.equipment)
    .filter((e) => CALIBRATED_TYPES.includes(e.type) && (!f.branchId || e.branchId === f.branchId))
    .map((e) => ({ e, days: (t(e.calibrationDue) - now) / DAY }))
    .filter((x) => x.days < 30)
    .sort((a, b) => a.days - b.days);

  const kpis: { key: string; label: string; value: number | null; num: number; den: number; target?: number; targetLabel: string; definition: string; onDrill?: () => void }[] = [
    {
      key: 'dispatch',
      label: 'Dispatch within 2 h',
      value: k.dispatch.pct,
      num: k.dispatch.num,
      den: k.dispatch.den,
      targetLabel: 'Service standard ≤ 2 h',
      definition: 'Jobs whose surveyor assignment time minus order confirmation time is ≤ 120 min, among jobs assigned in the period.',
      onDrill: () => setDrill({ title: 'Dispatch time per job', columns: ['Job', 'Branch', 'Confirmed', 'Assigned', 'Minutes'], rows: dispatched.sort((a, b) => b.min - a.min).map((d) => ({ jobId: d.j.id, flag: d.min > DISPATCH_SLA_MIN, cells: [d.j.id, db.branches[d.j.branchId]?.code ?? '', fmtDateTime(d.j.confirmedAt), fmtDateTime(d.j.assignedAt), Math.round(d.min)] })) }),
    },
    {
      key: 'shift',
      label: 'Evidence uploaded in the same shift',
      value: k.sameShift.pct,
      num: k.sameShift.num,
      den: k.sameShift.den,
      targetLabel: 'Service standard: same shift',
      definition: 'Field reports whose evidence upload completed within the surveyor’s shift (recorded by DEV at submission).',
      onDrill: () => setDrill({ title: 'Same-shift evidence per field report', columns: ['Job', 'Surveyor', 'Submitted', 'Evidence', 'Same shift'], rows: submitted.map((j) => ({ jobId: j.id, flag: !j.summary?.sameShiftEvidence, cells: [j.id, name(j.surveyorId), fmtDateTime(j.fieldSubmittedAt), j.summary?.evidenceCount ?? 0, j.summary?.sameShiftEvidence ? 'Yes' : 'No'] })) }),
    },
    {
      key: 'cert',
      label: 'Certificate on the same day',
      value: k.sameDayCert.pct,
      num: k.sameDayCert.num,
      den: k.sameDayCert.den,
      targetLabel: 'Service standard ≤ 12 h',
      definition: 'Certificates issued within 12 h of the data being complete (field submission, or the COA when laboratory testing is required).',
      onDrill: () => {
        const cs = jobs.filter((j) => inR(j.certifiedAt));
        setDrill({ title: 'Data complete → certificate', columns: ['Job', 'Data complete', 'Certified', 'Hours'], rows: cs.map((j) => { const ready = Math.max(t(j.fieldSubmittedAt), j.labCompletedAt ? t(j.labCompletedAt) : 0); const h = (t(j.certifiedAt) - ready) / HOUR; return { jobId: j.id, flag: h > 12, cells: [j.id, fmtDateTime(ready), fmtDateTime(j.certifiedAt), fmtNum(h, 1)] }; }) });
      },
    },
    {
      key: 'invoice',
      label: 'Invoice within 1 day of close',
      value: k.invoiceOneDay.pct,
      num: k.invoiceOneDay.num,
      den: k.invoiceOneDay.den,
      target: FLP_TARGETS.process2027.invoicesOnSchedule,
      targetLabel: `FLP 2027: invoices on schedule ≥ ${FLP_TARGETS.process2027.invoicesOnSchedule}%`,
      definition: 'Invoices whose issue time is ≤ 24 h after the job was closed. Marine One issues the invoice automatically at close.',
      onDrill: () => {
        const is = jobs.filter((j) => j.invoicedAt && j.closedAt && inR(j.invoicedAt));
        setDrill({ title: 'Close → invoice', columns: ['Job', 'Closed', 'Invoiced', 'Hours'], rows: is.map((j) => { const h = (t(j.invoicedAt) - t(j.closedAt)) / HOUR; return { jobId: j.id, flag: h > 24, cells: [j.id, fmtDateTime(j.closedAt), fmtDateTime(j.invoicedAt), fmtNum(h, 1)] }; }) });
      },
    },
    {
      key: 'complaints',
      label: 'Complaints resolved within SLA',
      value: k.complaintSla.pct,
      num: k.complaintSla.num,
      den: k.complaintSla.den,
      target: FLP_TARGETS.process2027.complaintsWithinSla,
      targetLabel: `FLP 2027 target ≥ ${FLP_TARGETS.process2027.complaintsWithinSla}%`,
      definition: 'Resolved tickets raised in the period whose resolution time is before the resolution due time (priority-based SLA).',
      onDrill: () => {
        const cs = Object.values(db.complaints).filter((c) => inR(c.createdAt) && (!f.branchId || (c.jobId && db.jobs[c.jobId]?.branchId === f.branchId)));
        setDrill({ title: 'Complaint resolution vs SLA', columns: ['Ticket', 'Priority', 'Opened', 'Resolved', 'Within SLA'], rows: cs.map((c) => ({ jobId: c.jobId, flag: !!c.resolvedAt && t(c.resolvedAt) > t(c.resolutionDueAt), cells: [c.ticketNo, c.priority, fmtDateTime(c.createdAt), c.resolvedAt ? fmtDateTime(c.resolvedAt) : 'Open', c.resolvedAt ? (t(c.resolvedAt) <= t(c.resolutionDueAt) ? 'Yes' : 'No') : '—'] })) });
      },
    },
    {
      key: 'fpy',
      label: 'QA/QC first-pass approval',
      value: approved.length ? (fpy.length / approved.length) * 100 : null,
      num: fpy.length,
      den: approved.length,
      targetLabel: 'Monitored (no target set)',
      definition: 'Jobs approved in the period without any revision request – a proxy for field-report quality.',
      onDrill: () => setDrill({ title: 'Approved jobs and revision cycles', columns: ['Job', 'Surveyor', 'Approved', 'Revisions'], rows: approved.map((j) => ({ jobId: j.id, flag: j.revisionCount > 0, cells: [j.id, name(j.surveyorId), fmtDateTime(j.approvedAt), j.revisionCount] })) }),
    },
    {
      key: 'calibration',
      label: 'Equipment calibration valid',
      value: k.calibration.pct,
      num: k.calibration.num,
      den: k.calibration.den,
      targetLabel: 'Requirement: 100%',
      definition: 'Calibrated instruments (hydrometers, tapes, thermometers, UTI, gas detectors …) whose calibration due date is today or later.',
    },
    {
      key: 'portal',
      label: 'Orders submitted via SIM portal',
      value: k.portalShare.pct,
      num: k.portalShare.num,
      den: k.portalShare.den,
      target: FLP_TARGETS.process2027.jobsTrackedOnPortal,
      targetLabel: `FLP 2027: ${FLP_TARGETS.process2027.jobsTrackedOnPortal}% of jobs tracked on portal (proxy)`,
      definition: 'Orders created in the period whose source is the SIM customer portal. Used as a proxy; the FLP target measures jobs tracked on the portal.',
    },
  ];

  return (
    <div>
      <PageHeader eyebrow="A10 · Operational Excellence" title="Operational Excellence" subtitle="Every KPI below is calculated from job, invoice and ticket timestamps – open a KPI to see the jobs behind the number." actions={<SimTag title="Calculated from the simulated demo records in this browser.">Demo records</SimTag>} />
      <FilterRow value={flt} onChange={setFlt} />
      <Card className="mb-4" pad={false} title="KPI register" subtitle={`${PERIODS.find((p) => p.key === flt.period)?.label} · click a row for the calculation detail`}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>KPI</th>
                <th className="text-right">Result</th>
                <th className="text-right">Count</th>
                <th>Target / standard</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {kpis.map((r) => {
                const status = r.value === null ? 'none' : r.target !== undefined ? (r.value >= r.target ? 'ok' : 'below') : r.value >= 90 ? 'ok' : r.value >= 75 ? 'watch' : 'below';
                return (
                  <tr key={r.key} className={clsx(r.onDrill && 'row-click')} onClick={r.onDrill}>
                    <td>
                      <p className="font-medium text-ink">{r.label}</p>
                      <p className="max-w-xl text-2xs text-ink-muted">{r.definition}</p>
                    </td>
                    <td className="num text-right font-heading text-[15px] font-semibold text-navy">{r.value === null ? '—' : `${r.value.toFixed(1)}%`}</td>
                    <td className="num text-right text-xs">
                      {r.num}/{r.den}
                    </td>
                    <td className="text-xs text-ink-soft">{r.targetLabel}</td>
                    <td>{status === 'none' ? <Badge>No data</Badge> : status === 'ok' ? <Badge tone="teal">{r.target !== undefined ? 'On target' : 'Good'}</Badge> : status === 'watch' ? <Badge tone="amber">Watch</Badge> : <Badge tone="red">{r.target !== undefined ? 'Below target' : 'Attention'}</Badge>}</td>
                  </tr>
                );
              })}
              <tr>
                <td>
                  <p className="font-medium text-ink">Surveyor utilisation</p>
                  <p className="max-w-xl text-2xs text-ink-muted">Field hours (start → submission, capped at 14 h/day) ÷ on-duty surveyor capacity (8 h × working days).</p>
                </td>
                <td className="num text-right font-heading text-[15px] font-semibold text-navy">{k.utilization === null ? '—' : `${k.utilization.toFixed(1)}%`}</td>
                <td className="num text-right text-xs">{k.surveyorsOnDuty} on duty</td>
                <td className="text-xs text-ink-soft">Monitored</td>
                <td>
                  <Badge tone="gray">Info</Badge>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <ChartCard title="Dispatch time distribution" subtitle="Jobs by minutes from confirmation to assignment" table={{ columns: ['Minutes', 'Jobs', 'Within SLA'], rows: hist.map((h) => [h.label, h.n, h.over ? 'No' : 'Yes']) }} footnote="Columns at 120 min or more are past the 2-hour dispatch standard.">
          <div style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hist} margin={{ top: 16, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tick={{ fill: TICK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: AXIS }} />
                <YAxis allowDecimals={false} tick={{ fill: TICK, fontSize: 11 }} tickLine={false} axisLine={false} width={32} />
                <Tooltip cursor={{ fill: 'rgba(16,46,80,0.04)' }} content={<ChartTip fmt={(v) => `${v} jobs`} names={{ n: 'dispatched' }} />} />
                <Bar dataKey="n" name="Jobs" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
                  {hist.map((h) => (
                    <Cell key={h.label} fill={h.over ? '#dc3c3d' : SERIES[0]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex gap-4 text-2xs text-ink-soft">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-3 rounded-sm" style={{ background: SERIES[0] }} /> Within 2 h
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-3 rounded-sm bg-[#dc3c3d]" /> Past 2 h standard
            </span>
          </div>
        </ChartCard>

        <Card title="Calibration due ≤ 30 days" subtitle="Instruments that block dispatch once expired" pad={false} actions={<Link to="/cc/settings?tab=equipment" className="text-xs font-semibold text-ocean hover:underline">Record calibration</Link>}>
          {eq.length === 0 ? (
            <p className="p-4 text-xs text-ink-muted">All calibrated instruments are valid for more than 30 days.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Tag</th>
                  <th>Instrument</th>
                  <th>Branch</th>
                  <th>Due</th>
                </tr>
              </thead>
              <tbody>
                {eq.slice(0, 10).map(({ e, days }) => (
                  <tr key={e.id}>
                    <td className="num text-xs font-semibold">{e.tag}</td>
                    <td className="text-xs">{e.name}</td>
                    <td className="text-xs">{db.branches[e.branchId]?.code}</td>
                    <td className="text-xs">
                      <Badge tone={days < 0 ? 'red' : 'amber'}>{days < 0 ? `Expired ${Math.ceil(-days)} d ago` : `in ${Math.ceil(days)} d`}</Badge> <span className="text-ink-muted">{fmtDate(e.calibrationDue)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Branch comparison" subtitle="Same period and filters" pad={false}>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Branch</th>
                  <th className="text-right">Orders</th>
                  <th className="text-right">Revenue</th>
                  <th className="text-right">Dispatch ≤ 2 h</th>
                  <th className="text-right">First-pass QA</th>
                  <th className="text-right">Complaints</th>
                </tr>
              </thead>
              <tbody>
                {brRows.map((r) => (
                  <tr key={r.b.id}>
                    <td className="text-xs font-medium">
                      {r.b.name} {r.b.tier === 'priority' && <Badge tone="navy">Priority</Badge>}
                    </td>
                    <td className="num text-right text-xs">{r.created}</td>
                    <td className="num text-right text-xs">{fmtIDRCompact(r.revenue)}</td>
                    <td className="num text-right text-xs">{r.dispatch === null ? '—' : `${r.dispatch.toFixed(0)}% (${r.dispN})`}</td>
                    <td className="num text-right text-xs">{r.fpy === null ? '—' : `${r.fpy.toFixed(0)}%`}</td>
                    <td className="num text-right text-xs">{r.complaints}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Surveyor productivity" subtitle="Field reports submitted in the period" pad={false}>
          {svRows.length === 0 ? (
            <p className="p-4 text-xs text-ink-muted">No field reports submitted in this period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Surveyor</th>
                    <th className="text-right">Reports</th>
                    <th className="text-right">Avg field time</th>
                    <th className="text-right">Revisions</th>
                    <th className="text-right">Same-shift</th>
                  </tr>
                </thead>
                <tbody>
                  {svRows.map((r) => (
                    <tr key={r.id}>
                      <td className="text-xs">
                        <p className="font-medium text-ink">{r.name}</p>
                        <p className="text-2xs text-ink-muted">{r.branch}</p>
                      </td>
                      <td className="num text-right text-xs">{r.jobs}</td>
                      <td className="num text-right text-xs">{r.avgHours === null ? '—' : `${r.avgHours.toFixed(1)} h`}</td>
                      <td className="num text-right text-xs">{r.revisions}</td>
                      <td className="num text-right text-xs">{Math.round((r.sameShift / r.jobs) * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
      <p className="mt-4 flex items-start gap-1.5 text-2xs text-ink-muted">
        <Info className="mt-0.5 h-3 w-3 shrink-0" /> KPI values change as you run the demo: dispatching, submitting, approving and closing jobs writes the timestamps these calculations use.
      </p>

      <Modal open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ''} size="lg" subtitle="Rows in red miss the standard or target">
        {drill && (
          <div className="max-h-[60vh] overflow-auto">
            {drill.rows.length === 0 ? (
              <p className="text-sm text-ink-muted">No records in this period.</p>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    {drill.columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {drill.rows.map((r, i) => (
                    <tr key={i} className={clsx(r.flag && 'bg-red-50/60')}>
                      {r.cells.map((c, j) => (
                        <td key={j} className={clsx('text-xs', j === 0 && 'num font-semibold', r.flag && j === r.cells.length - 1 && 'font-semibold text-red-700')}>
                          {j === 0 && r.jobId && drill.columns[0] === 'Job' ? (
                            <Link to={`/cc/orders/${r.jobId}`} className="text-ocean hover:underline" onClick={() => setDrill(null)}>
                              {c}
                            </Link>
                          ) : (
                            c
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
