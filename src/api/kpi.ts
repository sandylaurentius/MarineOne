/**
 * Operational KPIs computed from demo records (SIMULATED operational data).
 * FLP strategic targets are kept separately in FLP_TARGETS and are never
 * derived from these records.
 */
import type { Job, ServerDB, ServiceCode } from '@/data/types';
import { DAY, HOUR, nowMs } from '@/lib/clock';
import { monthKey } from '@/lib/format';
import { DISPATCH_SLA_MIN, OPEN_STATUSES } from './jobs';
import { CALIBRATED_TYPES } from '@/data/seed/reference';

export interface KpiFilter {
  from: number;
  to: number;
  branchId?: string;
  service?: ServiceCode;
}

const t = (iso?: string) => (iso ? Date.parse(iso) : NaN);
const inRange = (ms: number, f: KpiFilter) => ms >= f.from && ms <= f.to;

export function jobMatches(j: Job, f: Pick<KpiFilter, 'branchId' | 'service'>) {
  if (f.branchId && j.branchId !== f.branchId) return false;
  if (f.service && !j.serviceCodes.includes(f.service)) return false;
  return true;
}

export interface Ratio {
  num: number;
  den: number;
  pct: number | null;
}
const ratio = (num: number, den: number): Ratio => ({ num, den, pct: den ? (num / den) * 100 : null });

export function computeKpis(db: ServerDB, f: KpiFilter) {
  const jobs = Object.values(db.jobs).filter((j) => jobMatches(j, f));
  const jobIds = new Set(jobs.map((j) => j.id));
  const invoices = Object.values(db.invoices).filter((i) => jobIds.has(i.jobId));
  const invInRange = invoices.filter((i) => inRange(t(i.issuedAt), f));
  const revenue = invInRange.reduce((s, i) => s + i.subtotal, 0);
  const collected = Object.values(db.payments).filter((p) => jobIds.has(p.jobId) && inRange(t(p.paidAt), f)).reduce((s, p) => s + p.amount, 0);
  const active = jobs.filter((j) => OPEN_STATUSES.includes(j.status));
  const closedInRange = jobs.filter((j) => j.status === 'closed' && inRange(t(j.closedAt), f));
  const certsInRange = jobs.filter((j) => j.certifiedAt && inRange(t(j.certifiedAt), f));

  // Dispatch ≤ 2 h
  const dispatched = jobs.filter((j) => j.assignedAt && j.confirmedAt && inRange(t(j.assignedAt), f));
  const dispatchOk = dispatched.filter((j) => (t(j.assignedAt) - t(j.confirmedAt)) / 60000 <= DISPATCH_SLA_MIN);
  const dispatchMinutes = dispatched.map((j) => (t(j.assignedAt) - t(j.confirmedAt)) / 60000).sort((a, b) => a - b);
  const medianDispatch = dispatchMinutes.length ? dispatchMinutes[Math.floor(dispatchMinutes.length / 2)] : null;

  // Same-shift evidence upload
  const submitted = jobs.filter((j) => j.fieldSubmittedAt && inRange(t(j.fieldSubmittedAt), f) && j.summary);
  const sameShift = submitted.filter((j) => j.summary?.sameShiftEvidence);

  // Same-day certificate: issued ≤ 12 h after data complete (field report, or COA if lab required)
  const sameDay = certsInRange.filter((j) => {
    const ready = Math.max(t(j.fieldSubmittedAt), j.labCompletedAt ? t(j.labCompletedAt) : 0);
    return Number.isFinite(ready) && t(j.certifiedAt) - ready <= 12 * HOUR;
  });

  // Invoice ≤ 1 day after close
  const invoicedJobs = jobs.filter((j) => j.invoicedAt && j.closedAt && inRange(t(j.invoicedAt), f));
  const invoiceOk = invoicedJobs.filter((j) => t(j.invoicedAt) - t(j.closedAt) <= DAY);
  const closedNeedingInvoice = jobs.filter((j) => j.status === 'closed' && inRange(t(j.closedAt), f));
  const invoiceCompletion = ratio(closedNeedingInvoice.filter((j) => j.invoiceId).length, closedNeedingInvoice.length);

  // Complaints within SLA (resolution within SLA for resolved/closed; response for open)
  const complaints = Object.values(db.complaints).filter((c) => (!f.branchId || (c.jobId && db.jobs[c.jobId]?.branchId === f.branchId)) && inRange(t(c.createdAt), f));
  const resolvedCompl = complaints.filter((c) => c.resolvedAt);
  const complOk = resolvedCompl.filter((c) => t(c.resolvedAt) <= t(c.resolutionDueAt));
  const openCompl = Object.values(db.complaints).filter((c) => c.status === 'open' || c.status === 'in_progress');

  // Surveyor utilisation: field hours / (on-duty surveyors × 8 h × days)
  const surveyors = Object.values(db.users).filter((u) => u.role === 'surveyor' && (!f.branchId || u.branchId === f.branchId));
  const days = Math.max(1, (Math.min(f.to, nowMs()) - f.from) / DAY);
  let fieldHours = 0;
  for (const j of jobs) {
    if (!j.startedAt) continue;
    const s = Math.max(t(j.startedAt), f.from);
    const e = Math.min(j.fieldSubmittedAt ? t(j.fieldSubmittedAt) : nowMs(), f.to);
    if (e > s && (!f.branchId || surveyors.some((u) => u.id === j.surveyorId))) fieldHours += Math.min((e - s) / HOUR, 14 * Math.ceil((e - s) / DAY));
  }
  const capacityHours = surveyors.filter((u) => u.availability !== 'leave').length * 8 * days * (5 / 7);
  const utilization = capacityHours ? Math.min(100, (fieldHours / capacityHours) * 100) : null;

  // Calibration compliance (now)
  const eq = Object.values(db.equipment).filter((e) => CALIBRATED_TYPES.includes(e.type) && (!f.branchId || e.branchId === f.branchId));
  const calOk = eq.filter((e) => t(e.calibrationDue) >= nowMs());

  const deployed = new Set(active.filter((j) => ['assigned', 'accepted', 'in_progress', 'revision'].includes(j.status)).map((j) => j.surveyorId));
  const onDuty = surveyors.filter((u) => u.availability === 'on_duty');

  const activeVessels = new Set(active.map((j) => j.vesselId));

  return {
    revenue,
    collected,
    invoicesIssued: invInRange.length,
    activeJobs: active.length,
    completedJobs: closedInRange.length,
    activeVessels: activeVessels.size,
    certificatesIssued: certsInRange.length,
    surveyorsDeployed: deployed.size,
    surveyorsOnDuty: onDuty.length,
    dispatch: ratio(dispatchOk.length, dispatched.length),
    medianDispatch,
    sameShift: ratio(sameShift.length, submitted.length),
    sameDayCert: ratio(sameDay.length, certsInRange.length),
    invoiceOneDay: ratio(invoiceOk.length, invoicedJobs.length),
    invoiceCompletion,
    complaintSla: ratio(complOk.length, resolvedCompl.length),
    complaintsOpen: openCompl.length,
    complaintsInRange: complaints.length,
    utilization,
    calibration: ratio(calOk.length, eq.length),
    portalShare: ratio(jobs.filter((j) => inRange(t(j.createdAt), f) && j.source === 'sim_portal').length, jobs.filter((j) => inRange(t(j.createdAt), f)).length),
  };
}

export type Kpis = ReturnType<typeof computeKpis>;

export function monthlySeries(db: ServerDB, f: Pick<KpiFilter, 'branchId' | 'service'>, months = 6) {
  const now = nowMs();
  const keys: string[] = [];
  const d = new Date(now + 7 * HOUR);
  for (let i = months - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 15));
    keys.push(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const rows = keys.map((k) => ({ key: k, revenue: 0, jobs: 0, dispatchOk: 0, dispatchN: 0, certOk: 0, certN: 0, shiftOk: 0, shiftN: 0, invOk: 0, invN: 0 }));
  const idx = Object.fromEntries(keys.map((k, i) => [k, i]));
  for (const j of Object.values(db.jobs)) {
    if (!jobMatches(j, f)) continue;
    if (j.closedAt) {
      const i = idx[monthKey(t(j.closedAt))];
      if (i !== undefined) rows[i].jobs++;
    }
    if (j.assignedAt && j.confirmedAt) {
      const i = idx[monthKey(t(j.assignedAt))];
      if (i !== undefined) {
        rows[i].dispatchN++;
        if ((t(j.assignedAt) - t(j.confirmedAt)) / 60000 <= DISPATCH_SLA_MIN) rows[i].dispatchOk++;
      }
    }
    if (j.certifiedAt) {
      const i = idx[monthKey(t(j.certifiedAt))];
      if (i !== undefined) {
        rows[i].certN++;
        const ready = Math.max(t(j.fieldSubmittedAt), j.labCompletedAt ? t(j.labCompletedAt) : 0);
        if (t(j.certifiedAt) - ready <= 12 * HOUR) rows[i].certOk++;
      }
    }
    if (j.fieldSubmittedAt && j.summary) {
      const i = idx[monthKey(t(j.fieldSubmittedAt))];
      if (i !== undefined) {
        rows[i].shiftN++;
        if (j.summary.sameShiftEvidence) rows[i].shiftOk++;
      }
    }
    if (j.invoicedAt && j.closedAt) {
      const i = idx[monthKey(t(j.invoicedAt))];
      if (i !== undefined) {
        rows[i].invN++;
        if (t(j.invoicedAt) - t(j.closedAt) <= DAY) rows[i].invOk++;
      }
    }
  }
  for (const inv of Object.values(db.invoices)) {
    const j = db.jobs[inv.jobId];
    if (!j || !jobMatches(j, f)) continue;
    const i = idx[monthKey(t(inv.issuedAt))];
    if (i !== undefined) rows[i].revenue += inv.subtotal;
  }
  return rows.map((r) => ({
    ...r,
    dispatchPct: r.dispatchN ? (r.dispatchOk / r.dispatchN) * 100 : null,
    certPct: r.certN ? (r.certOk / r.certN) * 100 : null,
    shiftPct: r.shiftN ? (r.shiftOk / r.shiftN) * 100 : null,
    invPct: r.invN ? (r.invOk / r.invN) * 100 : null,
  }));
}

export function revenueBy(db: ServerDB, f: KpiFilter, by: 'service' | 'branch') {
  const out: Record<string, number> = {};
  for (const inv of Object.values(db.invoices)) {
    const j = db.jobs[inv.jobId];
    if (!j || !jobMatches(j, f) || !inRange(t(inv.issuedAt), f)) continue;
    if (by === 'branch') out[j.branchId] = (out[j.branchId] ?? 0) + inv.subtotal;
    else {
      // allocate by pricing lines per service (first service gets discounts)
      const share = j.serviceCodes.length;
      for (const c of j.serviceCodes) out[c] = (out[c] ?? 0) + inv.subtotal / share;
    }
  }
  return out;
}

export function jobsBy(db: ServerDB, f: KpiFilter, by: 'service' | 'branch') {
  const out: Record<string, number> = {};
  for (const j of Object.values(db.jobs)) {
    if (!jobMatches(j, f) || j.status === 'cancelled' || !inRange(t(j.createdAt), f)) continue;
    const keys = by === 'branch' ? [j.branchId] : j.serviceCodes;
    for (const k of keys) out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/** FLP 2026 strategic targets (from the FLP Group 9 final presentation). Not computed from demo data. */
export const FLP_TARGETS = {
  revenuePath: [
    { year: 2025, value: 708, label: 'Actual (baseline)' },
    { year: 2027, value: 822 },
    { year: 2028, value: 884 },
    { year: 2029, value: 949 },
    { year: 2030, value: 1058, label: 'SOM target' },
  ],
  gapIdrBn: 350,
  ebitdaMargin: [
    { year: 2026, value: 23.3 },
    { year: 2027, value: 23.2 },
    { year: 2028, value: 23.5 },
    { year: 2029, value: 23.6 },
    { year: 2030, value: 24.1 },
  ],
  process2027: {
    jobsTrackedOnPortal: 60,
    invoicesOnSchedule: 90,
    complaintsWithinSla: 90,
    quotationsWithin2Days: 90,
    csi: 90.0,
    retention: 90.0,
  },
  portfolio: { npvIdrBn: 76.8, irrPct: 69.9, payback: 2029, peakFundingIdrBn: 40.2 },
  complaintAreas: [
    { area: 'Work process & quality', pct: 18.5 },
    { area: 'Payment & billing', pct: 10.8 },
    { area: 'After-sales service', pct: 6.9 },
    { area: 'Quotation & order', pct: 3.4 },
  ],
  ecosystems: [
    { name: 'Tanjung Priok', exportUsdBn: 64.8, share: 24.0 },
    { name: 'Tanjung Perak', exportUsdBn: 21.1, share: 7.8 },
    { name: 'Bahodopi', exportUsdBn: 16.4, share: 6.1 },
  ],
  source: 'FLP 2026 Group 9 final presentation (RJPP 2026–2030 based; estimates pending validation)',
};
