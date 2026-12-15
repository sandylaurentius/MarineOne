/**
 * Access rules shared by the three apps.
 * Customers only see their own jobs and only QA-approved documents.
 */
import type { Certificate, Invoice, Job, Report, ServerDB, User } from '@/data/types';
import { fmtDateTime } from '@/lib/format';
import { LAB_STATUS_LABEL } from './lab';

export function customerJobs(db: ServerDB, customerId: string): Job[] {
  return Object.values(db.jobs)
    .filter((j) => j.customerId === customerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function canCustomerSeeJob(db: ServerDB, user: User | undefined, jobId: string): boolean {
  const job = db.jobs[jobId];
  return !!job && !!user && user.role === 'customer' && user.customerId === job.customerId;
}

/** Documents a customer may download for one job (approved + released only). */
export function customerDocsForJob(db: ServerDB, job: Job): { reports: Report[]; certificate?: Certificate; invoice?: Invoice } {
  const reports = Object.values(db.reports).filter((r) => r.jobId === job.id && r.approved && r.visibleToCustomer && r.type !== 'work_order');
  const cert = job.certificateId ? db.certificates[job.certificateId] : undefined;
  const invoice = job.invoiceId ? db.invoices[job.invoiceId] : undefined;
  return { reports, certificate: cert && cert.status === 'valid' && ['certified', 'closed'].includes(job.status) ? cert : undefined, invoice };
}

export interface TimelineStep {
  key: string;
  label: string;
  state: 'done' | 'current' | 'pending' | 'skipped' | 'attention';
  at?: string;
  note?: string;
}

/** Customer-facing tracking timeline (SIM B3) – also reused in Command Center. */
export function customerTimeline(db: ServerDB, job: Job): TimelineStep[] {
  const sv = job.surveyorId ? db.users[job.surveyorId] : undefined;
  const s = job.status;
  const after = (states: Job['status'][]) => states.includes(s);
  const steps: TimelineStep[] = [];
  steps.push({ key: 'submitted', label: 'Order Submitted', state: 'done', at: job.createdAt, note: job.source === 'sim_portal' ? 'Via SIM customer portal' : job.source === 'eproject' ? 'Imported from eProject (simulated)' : 'Registered by Operations' });
  steps.push({ key: 'confirmed', label: 'Order Confirmed', state: job.confirmedAt ? 'done' : s === 'new' ? 'current' : 'pending', at: job.confirmedAt, note: job.workOrderNo ? `Work order ${job.workOrderNo}` : s === 'new' ? 'Operations is reviewing your request' : undefined });
  steps.push({ key: 'assigned', label: 'Surveyor Assigned', state: job.assignedAt ? 'done' : s === 'confirmed' ? 'current' : 'pending', at: job.assignedAt, note: sv ? `${sv.name}${sv.certifications?.[0] ? ` · ${sv.certifications[0].name}` : ''}` : undefined });
  const inspDone = !!job.fieldSubmittedAt && !after(['in_progress', 'revision']);
  steps.push({
    key: 'inspection',
    label: 'Inspection in Progress',
    state: inspDone ? 'done' : after(['in_progress']) ? 'current' : after(['revision']) ? 'attention' : after(['assigned', 'accepted']) ? 'pending' : job.startedAt ? 'done' : 'pending',
    at: job.startedAt,
    note: after(['revision']) ? 'Additional evidence requested by QA/QC – surveyor completing checks' : after(['accepted']) ? 'Surveyor accepted the work order' : job.fieldSubmittedAt ? `Field work submitted ${fmtDateTime(job.fieldSubmittedAt)}` : undefined,
  });
  if (job.labRequired) {
    const sample = Object.values(db.labSamples).find((x) => x.jobId === job.id);
    const labNote = sample ? `SIMLAB: ${LAB_STATUS_LABEL[sample.status]}` : 'Samples on the way to the laboratory';
    steps.push({ key: 'lab', label: 'Laboratory Testing', state: job.labCompletedAt ? 'done' : s === 'lab_testing' ? 'current' : 'pending', at: job.labCompletedAt, note: s === 'lab_testing' ? labNote : job.labCompletedAt ? 'Certificate of Analysis issued by SIMLAB' : undefined });
  } else {
    steps.push({ key: 'lab', label: 'Laboratory Testing', state: 'skipped', note: 'Not applicable for this service' });
  }
  steps.push({ key: 'qa', label: 'QA/QC Review', state: job.approvedAt ? 'done' : s === 'qa_review' ? 'current' : 'pending', at: job.approvedAt });
  steps.push({ key: 'certificate', label: 'Certificate Issued', state: job.certifiedAt ? 'done' : 'pending', at: job.certifiedAt });
  steps.push({ key: 'invoice', label: 'Invoice Issued', state: job.invoicedAt ? 'done' : s === 'certified' ? 'current' : 'pending', at: job.invoicedAt, note: s === 'certified' ? 'Invoice is generated automatically when the job is closed' : undefined });
  if (s === 'cancelled') return steps.map((st) => (st.state === 'done' || st.state === 'skipped' ? st : { ...st, state: 'pending' as const })).concat([{ key: 'cancelled', label: 'Order Cancelled', state: 'attention', at: job.cancelledAt, note: job.cancelReason }]);
  return steps;
}

/** Progress (0–100) for compact displays. */
export function timelineProgress(steps: TimelineStep[]): number {
  const relevant = steps.filter((s) => s.state !== 'skipped' && s.key !== 'cancelled');
  const done = relevant.filter((s) => s.state === 'done').length;
  return Math.round((done / relevant.length) * 100);
}
