/** QA/QC review, revision loop and e-Certificate issuance (e-Certificate system SIMULATED). */
import type { Certificate, Job, ServerDB } from '@/data/types';
import { commit } from '@/store/db';
import { nowIso, nowMs, wibParts } from '@/lib/clock';
import { fmtCertNo, fmtECertRef, uid } from '@/lib/ids';
import { summarizeSurvey } from '@/lib/draftSurvey';
import { verificationCode } from '@/data/seed';
import { ApiError, assert, integrate, logAct, notifyTx, type Actor, requirePerm } from './core';
import { evaluateJob } from './validation';
import { LAB_STATUS_LABEL } from './lab';

export function qaEvaluation(db: ServerDB, jobId: string) {
  const job = db.jobs[jobId];
  const insp = db.inspections[jobId];
  const services = job.serviceCodes.map((c) => db.services[c]);
  const labVerified = Object.values(db.labSamples).some((s) => s.jobId === jobId && s.status === 'coa_issued');
  return evaluateJob({
    job,
    services,
    vessel: db.vessels[job.vesselId],
    checklist: insp?.checklist,
    checkIn: insp?.checkIn,
    eir: insp?.eir,
    draftSurvey: insp?.draftSurvey,
    forms: insp?.forms ?? {},
    findings: insp?.findings ?? '',
    declaration: insp?.declaration,
    evidence: Object.values(db.evidence),
    labVerified,
    stage: 'approve',
  });
}

export interface PackageItem {
  key: string;
  label: string;
  /** System the document comes from. */
  source: string;
  number?: string;
  state: 'ready' | 'waiting' | 'later' | 'missing';
  note: string;
  /** Released to the SIM customer portal. */
  released: boolean;
}

/**
 * The documents the customer receives for a job, consolidated at QA/QC review: the field report from DEV, the
 * COA from SIMLAB (laboratory jobs), the e-Certificate issued on approval and the ERP invoice issued on closing.
 * Approval releases the reports and the certificate to the SIM portal together.
 */
export function customerPackage(db: ServerDB, job: Job): PackageItem[] {
  const reports = Object.values(db.reports).filter((r) => r.jobId === job.id);
  const field = reports.find((r) => r.type === 'eir' || r.type === 'draft_survey' || r.type === 'inspection');
  const coa = reports.find((r) => r.type === 'coa');
  const sample = Object.values(db.labSamples).find((x) => x.jobId === job.id);
  const cert = job.certificateId ? db.certificates[job.certificateId] : undefined;
  const inv = job.invoiceId ? db.invoices[job.invoiceId] : undefined;
  const items: PackageItem[] = [
    {
      key: 'field',
      label: field?.title ?? 'Field report',
      source: 'DEV',
      number: field?.reportNo,
      state: field ? 'ready' : 'missing',
      note: !field ? 'Not submitted from DEV yet' : field.visibleToCustomer ? 'Released to the customer' : 'Received – released on approval',
      released: !!field?.visibleToCustomer,
    },
  ];
  if (job.labRequired)
    items.push({
      key: 'coa',
      label: 'Certificate of Analysis',
      source: 'SIMLAB',
      number: coa?.reportNo,
      state: coa ? 'ready' : 'waiting',
      note: coa ? (coa.visibleToCustomer ? 'Released to the customer' : 'Received from SIMLAB – released on approval') : sample ? `Waiting for SIMLAB: ${LAB_STATUS_LABEL[sample.status]}` : 'Waiting for the sample',
      released: !!coa?.visibleToCustomer,
    });
  items.push({ key: 'certificate', label: 'e-Certificate', source: 'e-Certificate', number: cert?.certNo, state: cert ? 'ready' : 'later', note: cert ? 'Issued and released to the customer' : 'Issued on approval', released: !!cert && cert.status === 'valid' });
  items.push({ key: 'invoice', label: 'Invoice', source: 'ERP', number: inv?.invoiceNo, state: inv ? 'ready' : 'later', note: inv ? 'Issued and released to the customer' : 'Issued when the job is closed', released: !!inv });
  return items;
}

export function qaComment(actor: Actor, jobId: string, text: string) {
  requirePerm(actor, 'operations');
  return commit((tx) => {
    const job = tx.must('jobs', jobId);
    assert(text.trim().length >= 3, 'Comment is empty');
    tx.patch('jobs', jobId, { qaComments: [...job.qaComments, { id: uid('QC'), at: nowIso(), by: actor.id, kind: 'comment', text: text.trim() }], qaReviewerId: actor.id, updatedAt: nowIso() });
    logAct(tx, actor, 'QA/QC comment added', 'job', jobId, jobId, text.trim().slice(0, 120));
  });
}

export function qaRequestRevision(actor: Actor, jobId: string, text: string) {
  requirePerm(actor, 'qa');
  return commit((tx) => {
    const job = tx.must('jobs', jobId);
    assert(job.status === 'qa_review', 'Revision can only be requested during QA/QC review');
    assert(text.trim().length >= 10, 'Describe what the surveyor must correct (min. 10 characters)');
    const now = nowIso();
    tx.patch('jobs', jobId, { status: 'revision', revisionCount: job.revisionCount + 1, qaReviewerId: actor.id, qaComments: [...job.qaComments, { id: uid('QC'), at: now, by: actor.id, kind: 'revision', text: text.trim() }], updatedAt: now });
    const insp = tx.get('inspections', jobId);
    if (insp) tx.patch('inspections', jobId, { declaration: undefined });
    logAct(tx, actor, 'Revision requested – returned to surveyor', 'job', jobId, jobId, text.trim());
    if (job.surveyorId) notifyTx(tx, { title: `Revision requested – ${jobId}`, body: text.trim(), level: 'warning', userIds: [job.surveyorId], jobId, link: `/dev/jobs/${jobId}` });
    notifyTx(tx, { title: `Returned to field – ${jobId}`, body: `QA/QC requested a revision: ${text.trim().slice(0, 90)}`, level: 'warning', roles: ['ops'], jobId, link: `/cc/operations/${jobId}` });
    notifyTx(tx, { title: `Additional checks in progress – ${jobId}`, body: 'Our QA/QC team requested additional evidence from the surveyor before issuing the certificate.', level: 'info', customerId: job.customerId, jobId, link: `/sim/jobs/${jobId}` });
  });
}

export function qaApprove(actor: Actor, jobId: string, note: string) {
  requirePerm(actor, 'qa');
  return commit((tx) => {
    const job = tx.must('jobs', jobId);
    assert(job.status === 'qa_review', 'Only jobs in QA/QC review can be approved');
    // evaluate against the current transaction state
    const snapshot = snapshotDb(tx);
    const ev = qaEvaluation(snapshot, jobId);
    if (!ev.ok) throw new ApiError('Approval blocked – mandatory evidence or data incomplete', ev.failed.map((f) => `${f.label}${f.detail ? ` (${f.detail})` : ''}`));
    const now = nowIso();
    const year = wibParts(nowMs()).year;
    const n = tx.nextSeq('cert');
    const svc = tx.must('services', job.serviceCodes[0]);
    const cert: Certificate = { id: `CRT-${jobId}`, certNo: fmtCertNo(job.serviceCodes[0], year, n), jobId, title: svc.certificateTitle, issuedAt: now, issuedBy: actor.id, verificationCode: verificationCode(jobId, n + Math.floor(Math.random() * 1000)), status: 'valid', eCertRef: fmtECertRef(year, n) };
    tx.put('certificates', cert);
    for (const r of tx.all('reports').filter((x) => x.jobId === jobId && x.type !== 'work_order')) tx.patch('reports', r.id, { approved: true, approvedAt: now, approvedBy: actor.id, visibleToCustomer: true });
    const insp = tx.get('inspections', jobId);
    tx.patch('jobs', jobId, {
      status: 'certified',
      approvedAt: now,
      certifiedAt: now,
      certificateId: cert.id,
      qaReviewerId: actor.id,
      qaComments: [...job.qaComments, { id: uid('QC'), at: now, by: actor.id, kind: 'approval', text: note.trim() || 'Technical review completed. Results, calculations and evidence verified.' }],
      summary: { ...(job.summary ?? { findings: '', evidenceCount: 0, result: '', sameShiftEvidence: true }), result: 'Certified' },
      updatedAt: now,
    });
    integrate(tx, 'e-Certificate', 'outbound', 'POST /certificates', 'certificate.issued', jobId, { certNo: cert.certNo, eCertRef: cert.eCertRef, verification: cert.verificationCode });
    // export documents
    const ls = tx.get('exportDocs', `LS-${jobId}`);
    if (ls) tx.patch('exportDocs', ls.id, { status: 'submitted', submittedAt: now, inatradeRef: `INATRADE-LS-${String(year).slice(2)}-${String(n * 13).padStart(6, '0')} (sim.)` });
    // vessel record (I-Marine vessel history)
    const vessel = tx.must('vessels', job.vesselId);
    const loc = tx.must('locations', job.locationId);
    const surveyor = job.surveyorId ? tx.get('users', job.surveyorId) : undefined;
    if (insp?.draftSurvey) {
      const sum = summarizeSurvey(vessel, insp.draftSurvey.stages, insp.draftSurvey.operation, insp.draftSurvey.blQuantity);
      tx.put('vesselRecords', { id: `VR-${jobId}`, vesselId: vessel.id, jobId, date: now, port: loc.name, kind: 'draft_survey', operation: insp.draftSurvey.operation, cargo: job.cargo.description, cargoQty: sum.cargo ? Math.round(sum.cargo) : undefined, constant: sum.initial ? Math.round(sum.initial.constant) : undefined, displacement: sum.final ? Math.round(sum.final.displacementDensity) : undefined, holdCleanliness: 'Passed', findings: insp.findings, surveyorName: surveyor?.name ?? '—', reportNo: `RPT/${jobId}/DS` });
    } else {
      tx.put('vesselRecords', { id: `VR-${jobId}`, vesselId: vessel.id, jobId, date: now, port: loc.name, kind: 'inspection', cargo: job.cargo.description, holdCleanliness: 'n/a', findings: insp?.findings ?? '', surveyorName: surveyor?.name ?? '—', reportNo: `RPT/${jobId}/INS` });
    }
    logAct(tx, actor, 'QA/QC approved – e-Certificate issued', 'certificate', cert.id, jobId, `${cert.certNo} · e-Certificate ${cert.eCertRef} (simulated)`);
    notifyTx(tx, { title: `Certificate issued – ${jobId}`, body: `${cert.title} ${cert.certNo} is available in Documents.`, level: 'success', customerId: job.customerId, jobId, link: `/sim/jobs/${jobId}` });
    notifyTx(tx, { title: `Ready to close – ${jobId}`, body: 'Certificate issued. Close the job to trigger invoicing (ERP).', level: 'success', roles: ['ops'], jobId, link: `/cc/orders/${jobId}` });
    if (job.surveyorId) notifyTx(tx, { title: `Report approved – ${jobId}`, body: `QA/QC approved your report. Certificate ${cert.certNo}.`, level: 'success', userIds: [job.surveyorId], jobId });
    return cert;
  });
}

/** Build a read-only ServerDB view from the transaction (for rule evaluation). */
function snapshotDb(tx: import('@/store/db').Tx): ServerDB {
  const names = ['jobs', 'inspections', 'services', 'vessels', 'labSamples', 'evidence'] as const;
  const out: Record<string, Record<string, unknown>> = {};
  for (const n of names) out[n] = Object.fromEntries(tx.all(n).map((r) => [(r as { id: string }).id, r]));
  return out as unknown as ServerDB;
}
