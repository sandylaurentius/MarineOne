/**
 * Virtual-backend handlers for DEV field operations (they run in the browser in this prototype). The DEV app queues these as
 * sync operations (offline-first) and the sync engine calls them when online.
 */
import type { CheckIn, Evidence, InspectionDraft, Job, LabSample, Measurement, Report, SafetyChecklistState, SosAlert } from '@/data/types';
import { commit, type Tx } from '@/store/db';
import { HOUR, nowIso, nowMs, wibParts } from '@/lib/clock';
import { fmtLsNo, fmtReportNo, fmtSampleNo, fmtSimlabRef, uid } from '@/lib/ids';
import { fmtDateTime } from '@/lib/format';
import { checklistItemsFor } from '@/data/checklist';
import { CALIBRATED_TYPES } from '@/data/seed/reference';
import { bunkerQuantity, lpgQuantity } from '@/data/forms';
import { summarizeSurvey } from '@/lib/draftSurvey';
import { ApiError, assert, integrate, logAct, notifyTx, type Actor, requirePerm } from './core';
import { evaluateJob } from './validation';
import { openRoiTx } from './roi';

function surveyorActor(tx: Tx, surveyorId: string): Actor {
  const u = tx.must('users', surveyorId);
  return { id: u.id, name: u.name, role: u.role, app: 'DEV' };
}

function ownJob(tx: Tx, surveyorId: string, jobId: string): Job {
  const job = tx.get('jobs', jobId);
  if (!job) throw new ApiError(`Job ${jobId} no longer exists`);
  if (job.surveyorId !== surveyorId) throw new ApiError(`${jobId} is no longer assigned to you (re-assigned by operations)`);
  if (job.status === 'cancelled') throw new ApiError(`${jobId} was cancelled by operations`);
  return job;
}

const offlineNote = (at: string) => {
  const lag = nowMs() - Date.parse(at);
  return lag > 2 * 60_000 ? ` · captured ${fmtDateTime(at)}, synced ${fmtDateTime(nowIso())}` : '';
};

export function serverAcceptJob(surveyorId: string, jobId: string, at: string) {
  return commit((tx) => {
    const job = ownJob(tx, surveyorId, jobId);
    if (job.status !== 'assigned') {
      if (['accepted', 'in_progress'].includes(job.status)) return; // idempotent
      throw new ApiError(`Cannot accept: job is "${job.status}"`);
    }
    const actor = surveyorActor(tx, surveyorId);
    tx.patch('jobs', jobId, { status: 'accepted', acceptedAt: at, updatedAt: nowIso() });
    logAct(tx, actor, 'Work order accepted', 'job', jobId, jobId, `E-Instruction acknowledged${offlineNote(at)}`, at);
    notifyTx(tx, { title: `Work order accepted – ${jobId}`, body: `${actor.name} accepted the work order.`, level: 'success', roles: ['ops'], jobId, link: `/cc/operations/${jobId}` });
  });
}

export function serverDeclineJob(surveyorId: string, jobId: string, reason: string, at: string) {
  return commit((tx) => {
    const job = ownJob(tx, surveyorId, jobId);
    assert(job.status === 'assigned', 'Only newly assigned work orders can be declined');
    const actor = surveyorActor(tx, surveyorId);
    for (const a of tx.all('assignments').filter((x) => x.jobId === jobId && x.status === 'active')) tx.patch('assignments', a.id, { status: 'declined' });
    for (const eid of job.equipmentIds) {
      const e = tx.get('equipment', eid);
      if (e && e.assignedJobId === jobId) tx.patch('equipment', eid, { status: 'available', assignedJobId: undefined, assignedSurveyorId: undefined });
    }
    tx.patch('jobs', jobId, { status: 'confirmed', surveyorId: undefined, equipmentIds: [], declineHistory: [...(job.declineHistory ?? []), { surveyorId, at, reason }], updatedAt: nowIso() });
    logAct(tx, actor, 'Work order declined', 'job', jobId, jobId, reason, at);
    notifyTx(tx, { title: `Work order declined – ${jobId}`, body: `${actor.name}: ${reason}. Re-dispatch required.`, level: 'critical', roles: ['ops'], jobId, link: `/cc/dispatch?job=${jobId}` });
  });
}

export function serverStartJob(surveyorId: string, jobId: string, checklist: SafetyChecklistState, checkIn: CheckIn | undefined, at: string) {
  return commit((tx) => {
    const job = ownJob(tx, surveyorId, jobId);
    if (job.status === 'in_progress') return;
    assert(job.status === 'accepted', `Cannot start: job is "${job.status}" (accept the work order first)`);
    const missing = checklistItemsFor(job).filter((i) => !checklist.items[i.key]);
    if (missing.length) throw new ApiError('Safety checklist incomplete – survey cannot start', missing.map((m) => m.label));
    assert(checkIn, 'Location check-in is required before starting');
    const expired = job.equipmentIds.map((id) => tx.get('equipment', id)).filter((e) => e && CALIBRATED_TYPES.includes(e.type) && Date.parse(e.calibrationDue) < Date.parse(at));
    if (expired.length) throw new ApiError('Calibration expired – replace equipment before starting', expired.map((e) => `${e!.tag} due ${fmtDateTime(e!.calibrationDue)}`));
    const actor = surveyorActor(tx, surveyorId);
    const existing = tx.get('inspections', jobId);
    tx.put('inspections', {
      ...(existing ?? { forms: {}, findings: '', progress: 0 }),
      id: jobId,
      jobId,
      surveyorId,
      checklist: { ...checklist, completedAt: checklist.completedAt ?? at },
      checkIn,
      syncedAt: nowIso(),
      updatedAt: at,
    } as never);
    tx.patch('jobs', jobId, { status: 'in_progress', startedAt: at, updatedAt: nowIso() });
    logAct(tx, actor, 'Safety checklist completed – survey started', 'inspection', jobId, jobId, `Check-in ${checkIn.source === 'simulated' ? '(SIMULATED GPS)' : '(device GPS)'} ${Math.round(checkIn.distanceM)} m from site${offlineNote(at)}`, at);
    notifyTx(tx, { title: `Inspection in progress – ${jobId}`, body: `Surveyor ${actor.name} started the survey.`, level: 'info', customerId: job.customerId, jobId, link: `/sim/jobs/${jobId}` });
  });
}

function applyDraft(tx: Tx, job: Job, draft: InspectionDraft, progress: number) {
  const existing = tx.get('inspections', job.id);
  tx.put('inspections', {
    id: job.id,
    jobId: job.id,
    surveyorId: job.surveyorId!,
    checklist: draft.checklist ?? existing?.checklist,
    checkIn: draft.checkIn ?? existing?.checkIn,
    eir: draft.eir,
    draftSurvey: draft.draftSurvey,
    forms: draft.forms ?? {},
    findings: draft.findings ?? '',
    declaration: draft.declaration,
    progress,
    syncedAt: nowIso(),
    submittedAt: existing?.submittedAt,
    updatedAt: draft.updatedAt,
  });
}

export function serverSaveInspection(surveyorId: string, jobId: string, draft: InspectionDraft, progress: number) {
  return commit((tx) => {
    const job = ownJob(tx, surveyorId, jobId);
    if (!['in_progress', 'revision'].includes(job.status)) {
      if (['qa_review', 'lab_testing', 'certified', 'closed'].includes(job.status)) return; // stale save after submit – ignore
      throw new ApiError(`Cannot save inspection while job is "${job.status}"`);
    }
    applyDraft(tx, job, draft, progress);
  });
}

export function serverUploadEvidence(surveyorId: string, ev: Evidence) {
  return commit((tx) => {
    const job = ownJob(tx, surveyorId, ev.jobId);
    assert(['accepted', 'in_progress', 'revision', 'qa_review', 'lab_testing'].includes(job.status), `Cannot upload evidence while job is "${job.status}"`);
    const rec: Evidence = { ...ev, uploadedAt: nowIso() };
    delete (rec as Partial<Evidence> & { syncStatus?: string }).syncStatus;
    tx.put('evidence', rec);
    integrate(tx, 'DEV Sync', 'inbound', 'POST /sync/evidence', 'evidence.uploaded', ev.jobId, { evidenceId: ev.id, category: ev.category, sizeKb: ev.sizeKb, gps: ev.gpsSource, sha256: ev.hash.slice(0, 16) + '…' });
  });
}

export function serverDeleteEvidence(surveyorId: string, evidenceId: string) {
  return commit((tx) => {
    const ev = tx.get('evidence', evidenceId);
    if (!ev) return;
    const job = ownJob(tx, surveyorId, ev.jobId);
    assert(['in_progress', 'revision', 'accepted'].includes(job.status), 'Evidence can no longer be deleted (report submitted)');
    tx.patch('evidence', evidenceId, { deleted: true });
    logAct(tx, surveyorActor(tx, surveyorId), 'Evidence deleted', 'evidence', evidenceId, ev.jobId, ev.object);
  });
}

export function serverSubmitJob(surveyorId: string, jobId: string, draft: InspectionDraft, at: string) {
  return commit((tx) => {
    const job = ownJob(tx, surveyorId, jobId);
    if (['qa_review', 'lab_testing'].includes(job.status) && job.fieldSubmittedAt) return; // idempotent
    assert(['in_progress', 'revision'].includes(job.status), `Cannot submit: job is "${job.status}"`);
    const services = job.serviceCodes.map((c) => tx.must('services', c));
    const vessel = tx.must('vessels', job.vesselId);
    const evidence = tx.all('evidence').filter((e) => e.jobId === jobId && !e.deleted);
    const evalRes = evaluateJob({ job, services, vessel, checklist: draft.checklist, checkIn: draft.checkIn, eir: draft.eir, draftSurvey: draft.draftSurvey, forms: draft.forms, findings: draft.findings, declaration: draft.declaration, evidence, stage: 'submit' });
    if (!evalRes.ok) throw new ApiError('Submission rejected by validation – complete the missing items', evalRes.failed.map((f) => `${f.label}${f.detail ? ` (${f.detail})` : ''}`));
    const actor = surveyorActor(tx, surveyorId);
    const wasRevision = job.status === 'revision';
    applyDraft(tx, job, draft, 100);
    tx.patch('inspections', jobId, { submittedAt: at });
    const startedAt = Date.parse(job.startedAt ?? at);
    const sameShift = evidence.every((e) => Date.parse(e.uploadedAt ?? nowIso()) <= startedAt + 12 * HOUR);
    // field report
    const module = services[0].module;
    const type: Report['type'] = module === 'eir' ? 'eir' : services.some((s) => s.module === 'draft') ? 'draft_survey' : 'inspection';
    const rid = `RPT-${jobId}-FLD`;
    tx.put('reports', { id: rid, reportNo: fmtReportNo(jobId, type === 'eir' ? 'EIR' : type === 'draft_survey' ? 'DS' : 'INS'), jobId, type, title: type === 'eir' ? 'Digital EIR & Container Survey Report' : type === 'draft_survey' ? 'Draft Survey Report' : `${services[0].shortName} Inspection Report`, createdAt: at, createdBy: surveyorId, approved: false, visibleToCustomer: false });
    // measurements
    const meas: Measurement[] = [];
    if (draft.draftSurvey) {
      const sum = summarizeSurvey(vessel, draft.draftSurvey.stages, draft.draftSurvey.operation, draft.draftSurvey.blQuantity);
      if (sum.initial) meas.push({ id: uid('MEA'), jobId, parameter: 'Constant (initial)', value: Math.round(sum.initial.constant * 10) / 10, unit: 't', group: 'Draft survey', at, source: 'DEV' });
      if (sum.final) meas.push({ id: uid('MEA'), jobId, parameter: 'Net displacement (final)', value: Math.round(sum.final.netDisplacement * 10) / 10, unit: 't', group: 'Draft survey', at, source: 'DEV' });
      if (sum.cargo !== undefined) meas.push({ id: uid('MEA'), jobId, parameter: 'Cargo quantity by draft survey', value: Math.round(sum.cargo * 10) / 10, unit: 'MT', group: 'Draft survey', at, source: 'DEV' });
    }
    if (draft.forms.LPG) {
      const q = lpgQuantity(draft.forms.LPG);
      if (Number.isFinite(q.mass)) meas.push({ id: uid('MEA'), jobId, parameter: 'LPG transferred (simplified)', value: Math.round(q.mass * 1000) / 1000, unit: 't', group: 'LPG custody transfer', at, source: 'DEV' });
    }
    if (draft.forms.BUNKER) {
      const q = bunkerQuantity(draft.forms.BUNKER);
      if (q.complete) meas.push({ id: uid('MEA'), jobId, parameter: 'Bunker delivered (simplified)', value: Math.round(q.delivered * 1000) / 1000, unit: 'MT', group: 'Bunker survey', at, source: 'DEV' });
    }
    if (draft.eir) meas.push({ id: uid('MEA'), jobId, parameter: 'Damage records', value: draft.eir.damages.length, unit: draft.eir.damages.length === 1 ? 'record' : 'records', group: 'Container EIR', at, source: 'DEV' });
    for (const m of tx.all('measurements').filter((x) => x.jobId === jobId && x.source === 'DEV')) tx.del('measurements', m.id);
    meas.forEach((m) => tx.put('measurements', m));
    // laboratory
    let next: Job['status'] = 'qa_review';
    if (job.labRequired) {
      const samples = tx.all('labSamples').filter((s) => s.jobId === jobId);
      const done = samples.some((s) => s.status === 'coa_issued');
      if (!samples.length) {
        const branch = tx.must('branches', job.branchId);
        const labBranch = tx.must('branches', job.branchId === 'BR-BJM' || job.branchId === 'BR-BHD' ? job.branchId : 'BR-SGT');
        const n = tx.nextSeq('sample');
        const year = wibParts(nowMs()).year;
        const coalForm = draft.forms.COAL ?? {};
        const sample: LabSample = {
          id: `SMP-${jobId}`,
          sampleNo: fmtSampleNo(labBranch.code, year, n),
          jobId,
          type: job.branchId === 'BR-BHD' ? 'mineral' : 'coal',
          description: job.branchId === 'BR-BHD' ? 'Nickel ore – gross sample' : 'Steam coal – gross sample (as received)',
          lab: (job.branchId === 'BR-BHD' ? labBranch.labName : (coalForm.labDestination as string)) || labBranch.labName || 'Laboratory (demo)',
          sealNo: (coalForm.sealNumbers as string) || `SCI-${branch.code} pending`,
          massKg: typeof coalForm.sampleMassKg === 'number' ? coalForm.sampleMassKg : undefined,
          collectedAt: at,
          collectedBy: surveyorId,
          status: 'in_transit',
          spec: job.branchId === 'BR-BHD' ? { Ni: { min: 1.6 }, Fe: { max: 35 }, MC: { max: 35 }, SiO2: { max: 42 } } : { TM: { max: 32 }, IM: { max: 18 }, Ash: { max: 8 }, VM: {}, FC: {}, TS: { max: 0.8 }, 'GCV (adb)': {}, 'GCV (gar)': { min: 4200 } },
          simlabRef: fmtSimlabRef(labBranch.code, year, n),
          updatedAt: at,
        };
        tx.put('labSamples', sample);
        integrate(tx, 'SIMLAB', 'outbound', 'POST /samples', 'sample.registered', jobId, { sampleNo: sample.sampleNo, simlabRef: sample.simlabRef, lab: sample.lab, seal: sample.sealNo });
        logAct(tx, actor, 'Sample dispatched to laboratory (SIMLAB – simulated)', 'labSample', sample.id, jobId, `${sample.sampleNo} · seal ${sample.sealNo}`, at);
        notifyTx(tx, { title: `Sample in transit – ${jobId}`, body: `${sample.sampleNo} to ${sample.lab}.`, level: 'info', roles: ['lab'], jobId, link: '/cc/lab' });
      }
      if (!done) next = 'lab_testing';
      // Export documents: LS (electronic, INATRADE – simulated) and ROI (printed, wet-ink signatures – no TTE)
      if (job.branchId !== 'BR-BHD') {
        const ls = tx.get('exportDocs', `LS-${jobId}`);
        if (!ls) {
          const b = tx.must('branches', job.branchId);
          tx.put('exportDocs', { id: `LS-${jobId}`, jobId, type: 'LS', docNo: fmtLsNo('LS', b.code, wibParts(nowMs()).year, 500 + Number(jobId.slice(-4))), status: 'pending', createdAt: at, quantityMt: job.cargo.quantity });
        }
        openRoiTx(tx, job, at);
      }
    }
    for (const eid of job.equipmentIds) {
      const e = tx.get('equipment', eid);
      if (e && e.assignedJobId === jobId) tx.patch('equipment', eid, { status: 'available', assignedJobId: undefined, assignedSurveyorId: undefined });
    }
    tx.patch('jobs', jobId, {
      status: next,
      fieldSubmittedAt: at,
      reportIds: [...job.reportIds.filter((r) => r !== rid), rid],
      summary: { findings: draft.findings.slice(0, 160), evidenceCount: evidence.length, result: next === 'lab_testing' ? 'Awaiting laboratory results' : 'Awaiting QA/QC review', sameShiftEvidence: sameShift },
      qaComments: wasRevision ? [...job.qaComments, { id: uid('QC'), at: nowIso(), by: surveyorId, kind: 'comment', text: 'Resubmitted after revision.' }] : job.qaComments,
      updatedAt: nowIso(),
    });
    logAct(tx, actor, wasRevision ? 'Field report resubmitted after revision' : 'Field report submitted to QA/QC', 'inspection', jobId, jobId, `${evidence.length} evidence item(s) · ${sameShift ? 'same-shift upload' : 'uploaded after shift'}${offlineNote(at)}`, at);
    integrate(tx, 'DEV Sync', 'inbound', 'POST /sync/inspections', 'inspection.submitted', jobId, { jobId, evidence: evidence.length, next });
    if (next === 'qa_review') notifyTx(tx, { title: `Field report ready for QA – ${jobId}`, body: `${actor.name} ${wasRevision ? 'resubmitted' : 'submitted'} the report (${evidence.length} evidence items).`, level: 'info', roles: ['qaqc'], jobId, link: `/cc/qa/${jobId}` });
    notifyTx(tx, { title: `Field work completed – ${jobId}`, body: next === 'lab_testing' ? 'Samples sent to laboratory; QA/QC review follows the COA.' : 'Report is under QA/QC review.', level: 'info', customerId: job.customerId, jobId, link: `/sim/jobs/${jobId}` });
  });
}

export function serverRaiseSos(surveyorId: string, payload: { jobId?: string; lat: number; lng: number; gpsSource: SosAlert['gpsSource']; incidentType: string; description: string; at: string; queued: boolean }) {
  return commit((tx) => {
    const u = tx.must('users', surveyorId);
    const sos: SosAlert = { id: uid('SOS'), at: payload.at, surveyorId, jobId: payload.jobId, lat: payload.lat, lng: payload.lng, gpsSource: payload.gpsSource, incidentType: payload.incidentType, description: payload.description, emergencyContact: u.emergencyContact ?? 'Branch coordinator', status: 'active', deliveredVia: payload.queued ? 'queued_offline' : 'live' };
    tx.put('sosAlerts', sos);
    logAct(tx, surveyorActor(tx, surveyorId), 'EMERGENCY SOS raised (demo – no external message sent)', 'sos', sos.id, payload.jobId, `${payload.incidentType} · ${payload.lat.toFixed(5)}, ${payload.lng.toFixed(5)} (${payload.gpsSource === 'simulated' ? 'SIMULATED GPS' : 'device GPS'})`, payload.at);
    notifyTx(tx, { title: `SOS – ${u.name}`, body: `${payload.incidentType}${payload.jobId ? ` · ${payload.jobId}` : ''}. Last location ${payload.lat.toFixed(4)}, ${payload.lng.toFixed(4)}. Acknowledge in Survey Operations.`, level: 'critical', roles: ['ops', 'executive'], jobId: payload.jobId, link: '/cc/operations?tab=sos' }, payload.at);
    return sos;
  });
}

export function acknowledgeSos(actor: Actor, sosId: string) {
  requirePerm(actor, 'operations');
  return commit((tx) => {
    const s = tx.must('sosAlerts', sosId);
    assert(s.status === 'active', 'Alert already acknowledged');
    tx.patch('sosAlerts', sosId, { status: 'acknowledged', acknowledgedBy: actor.id, acknowledgedAt: nowIso() });
    logAct(tx, actor, 'SOS acknowledged', 'sos', sosId, s.jobId);
    notifyTx(tx, { title: 'SOS acknowledged by Command Center', body: `${actor.name} acknowledged your alert. Stay safe; help is coordinated (demo).`, level: 'warning', userIds: [s.surveyorId], jobId: s.jobId });
  });
}

export function resolveSos(actor: Actor, sosId: string) {
  requirePerm(actor, 'operations');
  return commit((tx) => {
    const s = tx.must('sosAlerts', sosId);
    assert(s.status !== 'resolved', 'Alert already resolved');
    tx.patch('sosAlerts', sosId, { status: 'resolved', resolvedAt: nowIso(), acknowledgedBy: s.acknowledgedBy ?? actor.id, acknowledgedAt: s.acknowledgedAt ?? nowIso() });
    logAct(tx, actor, 'SOS resolved', 'sos', sosId, s.jobId);
  });
}
