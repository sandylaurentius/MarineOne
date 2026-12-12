import type { Job, JobStatus, ServerDB } from '@/data/types';

export const svcNames = (db: ServerDB, job: Job, short = false) => job.serviceCodes.map((c) => (short ? db.services[c]?.shortName : db.services[c]?.name) ?? c).join(' + ');

export const NEXT_ACTION: Record<JobStatus, string> = {
  new: 'Confirm order',
  confirmed: 'Assign surveyor',
  assigned: 'Awaiting surveyor acceptance',
  accepted: 'Surveyor to start survey',
  in_progress: 'Field inspection',
  lab_testing: 'Laboratory testing',
  qa_review: 'QA/QC review',
  revision: 'Surveyor revising report',
  certified: 'Close job → invoice',
  closed: 'Completed',
  cancelled: '—',
};

export const STATUS_GROUPS: { key: string; label: string; statuses: JobStatus[] }[] = [
  { key: 'all', label: 'All', statuses: [] },
  { key: 'new', label: 'New', statuses: ['new'] },
  { key: 'dispatch', label: 'Awaiting dispatch', statuses: ['confirmed'] },
  { key: 'field', label: 'In field', statuses: ['assigned', 'accepted', 'in_progress', 'revision'] },
  { key: 'lab', label: 'Laboratory', statuses: ['lab_testing'] },
  { key: 'qa', label: 'QA/QC', statuses: ['qa_review'] },
  { key: 'certified', label: 'Certified', statuses: ['certified'] },
  { key: 'closed', label: 'Closed', statuses: ['closed'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];

export function locationLabel(db: ServerDB, job: Job) {
  const l = db.locations[job.locationId];
  return l ? l.name : '—';
}

export function branchCode(db: ServerDB, job: Job) {
  return db.branches[job.branchId]?.code ?? '';
}
