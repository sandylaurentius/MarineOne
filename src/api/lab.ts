/** Laboratory (SIMLAB – SIMULATED): sample receipt, analysis, verification and COA. */
import type { LabResult, LabSample, Report } from '@/data/types';
import { commit } from '@/store/db';
import { nowIso, nowMs, wibParts } from '@/lib/clock';
import { fmtCoaNo, uid } from '@/lib/ids';
import { assert, integrate, logAct, notifyTx, type Actor, requirePerm } from './core';

export const LAB_STATUS_LABEL: Record<LabSample['status'], string> = {
  in_transit: 'In transit',
  received: 'Received',
  preparation: 'Sample preparation',
  testing: 'Testing',
  results_entered: 'Results entered',
  verified: 'Verified',
  coa_issued: 'COA issued',
};

export const COAL_PARAMS: { key: string; label: string; unit: string; basis: string }[] = [
  { key: 'TM', label: 'Total moisture', unit: '%', basis: 'ar' },
  { key: 'IM', label: 'Inherent moisture', unit: '%', basis: 'adb' },
  { key: 'Ash', label: 'Ash', unit: '%', basis: 'adb' },
  { key: 'VM', label: 'Volatile matter', unit: '%', basis: 'adb' },
  { key: 'FC', label: 'Fixed carbon (by difference)', unit: '%', basis: 'adb' },
  { key: 'TS', label: 'Total sulphur', unit: '%', basis: 'adb' },
  { key: 'GCV (adb)', label: 'Gross calorific value', unit: 'kcal/kg', basis: 'adb' },
  { key: 'GCV (gar)', label: 'Gross calorific value', unit: 'kcal/kg', basis: 'ar (calculated)' },
];
export const MINERAL_PARAMS: { key: string; label: string; unit: string; basis: string }[] = [
  { key: 'Ni', label: 'Nickel', unit: '%', basis: 'dry' },
  { key: 'Fe', label: 'Iron', unit: '%', basis: 'dry' },
  { key: 'MC', label: 'Moisture content', unit: '%', basis: 'ar' },
  { key: 'SiO2', label: 'Silica', unit: '%', basis: 'dry' },
  { key: 'MgO', label: 'Magnesia', unit: '%', basis: 'dry' },
];

/** Basis conversion adb → ar: X_ar = X_adb × (100 − TM) / (100 − IM). */
export function adbToAr(value: number, tm: number, im: number) {
  return (value * (100 - tm)) / (100 - im);
}

export function specCheck(sample: LabSample, values: Record<string, number>) {
  const out: { key: string; ok: boolean; text: string }[] = [];
  for (const [k, lim] of Object.entries(sample.spec)) {
    const v = values[k];
    if (v === undefined || !Number.isFinite(v)) continue;
    if (lim.min !== undefined && v < lim.min) out.push({ key: k, ok: false, text: `${k} ${v} below min ${lim.min}` });
    else if (lim.max !== undefined && v > lim.max) out.push({ key: k, ok: false, text: `${k} ${v} above max ${lim.max}` });
    else if (lim.min !== undefined || lim.max !== undefined) out.push({ key: k, ok: true, text: `${k} within spec` });
  }
  return out;
}

export function labReceive(actor: Actor, sampleId: string) {
  requirePerm(actor, 'lab');
  return commit((tx) => {
    const s = tx.must('labSamples', sampleId);
    assert(s.status === 'in_transit', 'Sample already received');
    tx.patch('labSamples', sampleId, { status: 'received', receivedAt: nowIso(), updatedAt: nowIso() });
    integrate(tx, 'SIMLAB', 'inbound', 'POST /webhooks/samples', 'sample.received', s.jobId, { sampleNo: s.sampleNo });
    logAct(tx, actor, 'Sample received at laboratory', 'labSample', sampleId, s.jobId, `${s.sampleNo} · seal ${s.sealNo} intact`);
  });
}

export function labSetStatus(actor: Actor, sampleId: string, status: 'preparation' | 'testing') {
  requirePerm(actor, 'lab');
  return commit((tx) => {
    const s = tx.must('labSamples', sampleId);
    assert(['received', 'preparation', 'testing'].includes(s.status), 'Status cannot be changed at this stage');
    tx.patch('labSamples', sampleId, { status, updatedAt: nowIso() });
    logAct(tx, actor, `Sample status: ${LAB_STATUS_LABEL[status]}`, 'labSample', sampleId, s.jobId, s.sampleNo);
  });
}

export function labEnterResults(actor: Actor, sampleId: string, values: Record<string, number>) {
  requirePerm(actor, 'lab');
  return commit((tx) => {
    const s = tx.must('labSamples', sampleId);
    assert(['received', 'preparation', 'testing', 'results_entered'].includes(s.status), 'Results can no longer be edited');
    const params = s.type === 'mineral' ? MINERAL_PARAMS : COAL_PARAMS;
    const required = params.filter((p) => p.key !== 'GCV (gar)' && p.key !== 'FC');
    const missing = required.filter((p) => !Number.isFinite(values[p.key]));
    assert(missing.length === 0, 'Enter all required parameters', missing.map((m) => m.label + ` (${m.key})`));
    const v = { ...values };
    if (s.type === 'coal') {
      v.FC = Math.round((100 - v.IM - v.Ash - v.VM) * 100) / 100;
      v['GCV (gar)'] = Math.round(adbToAr(v['GCV (adb)'], v.TM, v.IM));
      assert(v.FC > 0, 'Moisture + ash + volatile matter exceed 100% – check entries');
    }
    const existing = tx.all('labResults').find((r) => r.sampleId === sampleId);
    const res: LabResult = { id: existing?.id ?? uid('RES'), sampleId, jobId: s.jobId, values: v, enteredBy: actor.id, enteredAt: nowIso() };
    tx.put('labResults', res);
    tx.patch('labSamples', sampleId, { status: 'results_entered', updatedAt: nowIso() });
    logAct(tx, actor, 'Laboratory results entered', 'labResult', res.id, s.jobId, Object.entries(v).slice(0, 4).map(([k, x]) => `${k} ${x}`).join(' · '));
  });
}

export function labVerify(actor: Actor, sampleId: string) {
  requirePerm(actor, 'lab');
  return commit((tx) => {
    const s = tx.must('labSamples', sampleId);
    assert(s.status === 'results_entered', 'Enter results before verification');
    const res = tx.all('labResults').find((r) => r.sampleId === sampleId);
    assert(res, 'No results to verify');
    tx.patch('labResults', res.id, { verifiedBy: actor.id, verifiedAt: nowIso() });
    tx.patch('labSamples', sampleId, { status: 'verified', updatedAt: nowIso() });
    logAct(tx, actor, res.enteredBy === actor.id ? 'Results verified (same officer – demo mode)' : 'Results verified (four-eyes)', 'labResult', res.id, s.jobId, s.sampleNo);
  });
}

export function labIssueCoa(actor: Actor, sampleId: string) {
  requirePerm(actor, 'lab');
  return commit((tx) => {
    const s = tx.must('labSamples', sampleId);
    assert(s.status === 'verified', 'Verify results before issuing the COA');
    const job = tx.must('jobs', s.jobId);
    const branchCode = s.sampleNo.split('/')[1] ?? 'LAB';
    const year = wibParts(nowMs()).year;
    const n = tx.nextSeq('report');
    const coaNo = fmtCoaNo(branchCode, year, 400 + n);
    const now = nowIso();
    tx.patch('labSamples', sampleId, { status: 'coa_issued', coaNo, coaIssuedAt: now, updatedAt: now });
    const rep: Report = { id: `RPT-${job.id}-COA`, reportNo: coaNo, jobId: job.id, type: 'coa', title: 'Certificate of Analysis (SIMLAB)', createdAt: now, createdBy: actor.id, approved: false, visibleToCustomer: false };
    tx.put('reports', rep);
    const patch: Partial<typeof job> = { labCompletedAt: now, reportIds: [...job.reportIds.filter((r) => r !== rep.id), rep.id], updatedAt: now };
    if (job.status === 'lab_testing') patch.status = 'qa_review';
    tx.patch('jobs', job.id, patch);
    const lhv = tx.get('exportDocs', `LHV-${job.id}`);
    if (lhv) tx.patch('exportDocs', lhv.id, { status: 'issued', issuedAt: now });
    const ls = tx.get('exportDocs', `LS-${job.id}`);
    if (ls && ls.status === 'pending') tx.patch('exportDocs', ls.id, { status: 'draft' });
    integrate(tx, 'SIMLAB', 'inbound', 'POST /webhooks/results', 'coa.issued', job.id, { sampleNo: s.sampleNo, coaNo });
    logAct(tx, actor, 'Certificate of Analysis issued', 'labSample', sampleId, job.id, coaNo);
    if (job.status === 'lab_testing') notifyTx(tx, { title: `COA issued – ${job.id} ready for QA/QC`, body: `${coaNo}. Quantity (draft survey) and quality (SIMLAB) now share one Job ID.`, level: 'success', roles: ['qaqc'], jobId: job.id, link: `/cc/qa/${job.id}` });
    notifyTx(tx, { title: `Laboratory testing completed – ${job.id}`, body: 'Results are under QA/QC review.', level: 'info', customerId: job.customerId, jobId: job.id, link: `/sim/jobs/${job.id}` });
  });
}
