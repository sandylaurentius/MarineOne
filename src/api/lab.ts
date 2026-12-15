/**
 * Laboratory through SIMLAB (SIMULATED). Marine One does not enter, verify or certify results: Order Hub opens
 * one SIMLAB analysis request per Job ID (with the same ERP classification as the ERP sales order), DEV
 * registers the sealed samples to it, and SIMLAB reports progress, results and the Certificate of Analysis
 * back. QA/QC then consolidates the COA with the field documents.
 */
import type { Job, LabResult, LabSample, LabStatus, Report } from '@/data/types';
import { commit, type Tx } from '@/store/db';
import { nowIso, nowMs, wibParts } from '@/lib/clock';
import { fmtCoaNo, fmtSimlabRequestNo } from '@/lib/ids';
import { mulberry32 } from '@/data/seed/rng';
import { assert, integrate, logAct, notifyTx, PENDING_ERP_SYNC, PENDING_SIMLAB_SYNC, SIMLAB_ACTOR, type Actor, requirePerm } from './core';

export const LAB_FLOW: LabStatus[] = ['in_transit', 'received', 'preparation', 'testing', 'verification', 'coa_issued'];

export const LAB_STATUS_LABEL: Record<LabStatus, string> = {
  in_transit: 'Registered · in transit',
  received: 'Received by lab',
  preparation: 'Sample preparation',
  testing: 'Analysis',
  verification: 'Verification',
  coa_issued: 'COA issued',
};

/** SIMLAB event behind each status (webhook to Marine One; the first one is Marine One's own registration call). */
export const LAB_EVENT: Record<LabStatus, string> = {
  in_transit: 'sample.registered',
  received: 'sample.received',
  preparation: 'sample.preparation',
  testing: 'analysis.started',
  verification: 'results.verification',
  coa_issued: 'coa.issued',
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

/** Laboratory that analyses a branch's samples (demo routing). */
export const labBranchId = (branchId: string) => (branchId === 'BR-BJM' || branchId === 'BR-BHD' ? branchId : 'BR-SGT');
export const isMineralBranch = (branchId: string) => branchId === 'BR-BHD';
export const sampleSpec = (branchId: string): LabSample['spec'] =>
  isMineralBranch(branchId) ? { Ni: { min: 1.6 }, Fe: { max: 35 }, MC: { max: 35 }, SiO2: { max: 42 } } : { TM: { max: 32 }, IM: { max: 18 }, Ash: { max: 8 }, VM: {}, FC: {}, TS: { max: 0.8 }, 'GCV (adb)': {}, 'GCV (gar)': { min: 4200 } };

const realNo = (no?: string) => (no && no !== PENDING_ERP_SYNC && no !== PENDING_SIMLAB_SYNC ? no : null);

/** Body of POST /analysis-requests: Job ID as idempotency key, the ERP order and the same ERP codes. */
export function analysisRequestPayload(tx: Tx, job: Job) {
  const lab = tx.get('branches', labBranchId(job.branchId));
  return {
    idempotencyKey: job.id,
    jobId: job.id,
    erpOrderNo: realNo(job.erpOrderNo),
    ...job.erp,
    customer: tx.get('customers', job.customerId)?.name,
    vessel: tx.get('vessels', job.vesselId)?.name,
    cargo: job.cargo.description,
    quantity: job.cargo.quantity,
    unit: job.cargo.unit,
    laboratory: lab?.labName,
    parameters: (isMineralBranch(job.branchId) ? MINERAL_PARAMS : COAL_PARAMS).map((p) => p.key),
  };
}

/** Opens the SIMLAB analysis request for a laboratory job – once per Job ID. Returns the request number. */
export function ensureSimlabRequestTx(tx: Tx, jobId: string): string | undefined {
  const job = tx.must('jobs', jobId);
  if (!job.labRequired) return undefined;
  if (job.simlabRequestNo) return job.simlabRequestNo;
  const lab = tx.must('branches', labBranchId(job.branchId));
  const sent = integrate(tx, 'SIMLAB', 'outbound', 'POST /analysis-requests', 'analysis-request.created', job.id, analysisRequestPayload(tx, job));
  const no = sent ? fmtSimlabRequestNo(lab.code, job.id) : PENDING_SIMLAB_SYNC;
  tx.patch('jobs', job.id, { simlabRequestNo: no });
  return no;
}

/** Cancels the SIMLAB request when the job is cancelled or no longer needs the laboratory. */
export function cancelSimlabRequestTx(tx: Tx, jobId: string, reason: string) {
  const job = tx.must('jobs', jobId);
  if (!job.simlabRequestNo) return;
  integrate(tx, 'SIMLAB', 'outbound', 'POST /analysis-requests/{id}/cancel', 'analysis-request.cancelled', job.id, { jobId: job.id, simlabRequestNo: realNo(job.simlabRequestNo), reason });
  tx.patch('jobs', job.id, { simlabRequestNo: undefined });
}

/** Results SIMLAB returns with the COA. Simulated: fixed per sample so a demo replays identically. */
export function simulatedResults(sample: Pick<LabSample, 'id' | 'type'>): Record<string, number> {
  let h = 2166136261;
  for (const ch of sample.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = mulberry32(h);
  const f = (min: number, max: number, dp = 2) => Number((min + (max - min) * r()).toFixed(dp));
  if (sample.type === 'mineral') return { Ni: f(1.62, 1.95), Fe: f(14, 24), MC: f(28, 34), SiO2: f(32, 40), MgO: f(18, 26) };
  const TM = f(26, 31.5);
  const IM = f(12, 16.5);
  const Ash = f(3.2, 7.4);
  const VM = f(39, 43);
  const TS = f(0.12, 0.62);
  const gadb = Math.round(5500 + 550 * r());
  return { TM, IM, Ash, VM, FC: Number((100 - IM - Ash - VM).toFixed(2)), TS, 'GCV (adb)': gadb, 'GCV (gar)': Math.round(adbToAr(gadb, TM, IM)) };
}

/** Analyst and verifier as SIMLAB reports them (demo: the officers of the analysing laboratory). */
export function simlabSignatories(tx: Tx, branchId: string) {
  const lab = labBranchId(branchId);
  const officers = tx.all('users').filter((u) => u.role === 'lab');
  const analyst = officers.find((u) => u.branchId === lab) ?? officers[0];
  const verifier = officers.find((u) => u.id !== analyst?.id);
  return { analyst: analyst?.name ?? 'SIMLAB analyst', verifiedBy: verifier?.name ?? 'SIMLAB verifier' };
}

/** COA received from SIMLAB: store the results, file the COA and hand the job to QA/QC. */
function receiveCoaTx(tx: Tx, s: LabSample, at: string) {
  const job = tx.must('jobs', s.jobId);
  const branchCode = s.sampleNo.split('/')[1] ?? 'LAB';
  const coaNo = fmtCoaNo(branchCode, wibParts(nowMs()).year, 400 + tx.nextSeq('report'));
  const values = simulatedResults(s);
  const res: LabResult = { id: `RES-${job.id}`, sampleId: s.id, jobId: job.id, values, receivedAt: at, ...simlabSignatories(tx, job.branchId) };
  tx.put('labResults', res);
  tx.patch('labSamples', s.id, { status: 'coa_issued', coaNo, coaIssuedAt: at, events: [...s.events, { status: 'coa_issued', at }], updatedAt: at });
  const rep: Report = { id: `RPT-${job.id}-COA`, reportNo: coaNo, jobId: job.id, type: 'coa', title: 'Certificate of Analysis (issued by SIMLAB)', createdAt: at, createdBy: SIMLAB_ACTOR.id, approved: false, visibleToCustomer: false };
  tx.put('reports', rep);
  const patch: Partial<Job> = { labCompletedAt: at, reportIds: [...job.reportIds.filter((r) => r !== rep.id), rep.id], updatedAt: at };
  if (job.status === 'lab_testing') patch.status = 'qa_review';
  tx.patch('jobs', job.id, patch);
  const lhv = tx.get('exportDocs', `LHV-${job.id}`);
  if (lhv) tx.patch('exportDocs', lhv.id, { status: 'issued', issuedAt: at });
  const ls = tx.get('exportDocs', `LS-${job.id}`);
  if (ls && ls.status === 'pending') tx.patch('exportDocs', ls.id, { status: 'draft' });
  integrate(tx, 'SIMLAB', 'inbound', 'POST /webhooks/simlab', 'coa.issued', job.id, { simlabRequestNo: realNo(s.simlabRequestNo), sampleNo: s.sampleNo, coaNo, results: values, coaPdf: `GET /coa/${coaNo}/pdf` });
  logAct(tx, SIMLAB_ACTOR, 'Certificate of Analysis received from SIMLAB', 'labSample', s.id, job.id, coaNo, at);
  if (job.status === 'lab_testing') notifyTx(tx, { title: `COA received – ${job.id} ready for QA/QC`, body: `${coaNo} issued by SIMLAB. Consolidate it with the field documents in QA/QC review.`, level: 'success', roles: ['qaqc'], jobId: job.id, link: `/cc/qa/${job.id}` });
  notifyTx(tx, { title: `Laboratory testing completed – ${job.id}`, body: 'Results are under QA/QC review.', level: 'info', customerId: job.customerId, jobId: job.id, link: `/sim/jobs/${job.id}` });
}

/** The next update SIMLAB would send for a sample, or undefined when the COA is in. */
export function nextLabStatus(s: Pick<LabSample, 'status'>): LabStatus | undefined {
  const i = LAB_FLOW.indexOf(s.status);
  return i >= 0 && i < LAB_FLOW.length - 1 ? LAB_FLOW[i + 1] : undefined;
}

/**
 * SIMLAB SIMULATOR – demo control only. Plays the next update SIMLAB sends by webhook (in production the
 * laboratory works in SIMLAB and these arrive on their own). Nothing is entered or verified in Marine One.
 */
export function simlabAdvance(actor: Actor, sampleId: string) {
  requirePerm(actor, 'lab');
  return commit((tx) => {
    const s = tx.must('labSamples', sampleId);
    assert(!tx.meta.integrationOutage.includes('SIMLAB'), 'SIMLAB is unreachable (simulated outage)', ['Updates arrive once SIMLAB is restored in Integrations.']);
    assert(s.apiStatus === 'sent', 'SIMLAB has not received this sample yet – the registration is still queued');
    const next = nextLabStatus(s);
    assert(next, 'SIMLAB has already issued the COA for this sample');
    const at = nowIso();
    if (next === 'coa_issued') {
      receiveCoaTx(tx, s, at);
      return;
    }
    tx.patch('labSamples', s.id, { status: next, receivedAt: next === 'received' ? at : s.receivedAt, events: [...s.events, { status: next, at }], updatedAt: at });
    integrate(tx, 'SIMLAB', 'inbound', 'POST /webhooks/simlab', LAB_EVENT[next], s.jobId, { simlabRequestNo: realNo(s.simlabRequestNo), sampleNo: s.sampleNo, simlabRef: s.simlabRef, status: next });
    logAct(tx, SIMLAB_ACTOR, `SIMLAB progress: ${LAB_STATUS_LABEL[next]}`, 'labSample', s.id, s.jobId, `${s.sampleNo} · demo simulator used by ${actor.name}`, at);
  });
}
