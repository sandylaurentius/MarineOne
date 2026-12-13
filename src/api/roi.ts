/**
 * Report of Inspection (ROI).
 * Unlike the LS/LHV, the ROI is never signed electronically (no TTE, no verification QR, no
 * integration message): it is printed, every party signs it in wet ink, and operations uploads
 * the scan of the signed copy. Marine One records which signatures were received; it cannot
 * verify a wet signature.
 */
import type { Attachment, ExportDoc, ISO, Job, RoiSignatory } from '@/data/types';
import { commit, type Tx } from '@/store/db';
import { nowIso, nowMs, wibParts } from '@/lib/clock';
import { fmtLsNo } from '@/lib/ids';
import { ApiError, assert, logAct, notifyTx, type Actor, requirePerm } from './core';

export const ROI_MIN_PARTIES = 2;
export const ROI_MAX_PARTIES = 8;
export const ROI_TEXT_MAX = 60;

/** Default parties for a loading inspection. Operations edits the list before printing. */
export function defaultRoiSignatories(p: { surveyorName?: string; vesselName?: string; customerName?: string }): RoiSignatory[] {
  return [
    { role: 'Surveyor', organisation: 'PT SUCOFINDO', name: p.surveyorName },
    { role: 'Master / Chief Officer', organisation: p.vesselName },
    { role: 'Shipper / seller representative', organisation: p.customerName },
    { role: 'Buyer / receiver representative' },
  ];
}

export const roiReceivedCount = (d: ExportDoc) => (d.signatories ?? []).filter((s) => s.receivedAt).length;

export function roiStatusLabel(d: ExportDoc): string {
  switch (d.status) {
    case 'pending':
      return 'Awaiting field data';
    case 'draft':
      return 'Ready to print';
    case 'printed':
      return `Awaiting wet signatures (${roiReceivedCount(d)}/${(d.signatories ?? []).length})`;
    case 'signed':
      return 'Wet-signed';
    default:
      return d.status;
  }
}

/** What still blocks confirming the ROI as wet-signed (empty when it can be confirmed or is confirmed). */
export function roiMissing(d: ExportDoc): string[] {
  if (d.status === 'pending') return ['Field data not submitted yet'];
  const out: string[] = [];
  if (d.status === 'draft') out.push('Print the ROI for signing');
  const unsigned = (d.signatories ?? []).filter((s) => !s.receivedAt);
  if (unsigned.length) out.push(`Wet signature not received: ${unsigned.map((s) => s.role).join(', ')}`);
  if (!d.signedCopy) out.push('Upload the scan of the signed copy');
  return out;
}

/** Field data submitted: create the ROI (or move a pending one to draft) and tell operations. */
export function openRoiTx(tx: Tx, job: Job, at: ISO) {
  const id = `ROI-${job.id}`;
  const existing = tx.get('exportDocs', id);
  if (existing && existing.status !== 'pending') {
    // Resubmission after a QA revision: keep the ROI, but a copy already printed may no longer match the field data.
    if (existing.status !== 'draft')
      notifyTx(tx, { title: `Field report revised after the ROI was printed – ${job.id}`, body: `Check that ${existing.docNo} still matches the revised field data before relying on the wet-signed copy.`, level: 'warning', roles: ['ops'], jobId: job.id, link: '/cc/operations?tab=export' }, at);
    return;
  }
  if (existing) tx.patch('exportDocs', id, { status: 'draft' });
  else {
    const branch = tx.must('branches', job.branchId);
    const sv = job.surveyorId ? tx.get('users', job.surveyorId) : undefined;
    tx.put('exportDocs', {
      id,
      jobId: job.id,
      type: 'ROI',
      docNo: fmtLsNo('ROI', branch.code, wibParts(nowMs()).year, 500 + Number(job.id.slice(-4))),
      status: 'draft',
      createdAt: at,
      quantityMt: job.cargo.quantity,
      signatories: defaultRoiSignatories({ surveyorName: sv?.name, vesselName: tx.get('vessels', job.vesselId)?.name, customerName: tx.get('customers', job.customerId)?.name }),
    });
  }
  notifyTx(tx, { title: `ROI ready to print – ${job.id}`, body: 'Report of Inspection: print it and collect the wet-ink signatures of every party. It is not signed electronically.', level: 'info', roles: ['ops'], jobId: job.id, link: '/cc/operations?tab=export' }, at);
}

function mustRoi(tx: Tx, docId: string): ExportDoc {
  const d = tx.must('exportDocs', docId);
  assert(d.type === 'ROI', 'Not a Report of Inspection');
  assert(d.status !== 'pending', 'The ROI becomes available when field data is submitted');
  return d;
}

/** Save the list of parties. Changing it after printing makes the printed copy obsolete. */
export function updateRoiParties(actor: Actor, docId: string, parties: RoiSignatory[]) {
  requirePerm(actor, 'operations');
  return commit((tx) => {
    const d = mustRoi(tx, docId);
    assert(d.status !== 'signed', 'The ROI is already confirmed as wet-signed');
    const clean: RoiSignatory[] = parties.map((p) => ({ role: p.role.trim(), organisation: p.organisation?.trim() || undefined, name: p.name?.trim() || undefined }));
    const problems: string[] = [];
    if (clean.length < ROI_MIN_PARTIES) problems.push(`An ROI needs at least ${ROI_MIN_PARTIES} signing parties`);
    if (clean.length > ROI_MAX_PARTIES) problems.push(`At most ${ROI_MAX_PARTIES} parties fit on the form`);
    if (clean.some((p) => !p.role)) problems.push('Every party needs a role');
    if (clean.some((p) => p.role.length > ROI_TEXT_MAX || (p.organisation?.length ?? 0) > ROI_TEXT_MAX || (p.name?.length ?? 0) > ROI_TEXT_MAX)) problems.push(`Role, organisation and name are limited to ${ROI_TEXT_MAX} characters each (they must fit the signature box)`);
    if (problems.length) throw new ApiError('Parties not saved', problems);
    const wasPrinted = d.status === 'printed';
    // Recorded signatures and the scan belong to the old printed copy, so they are cleared.
    tx.patch('exportDocs', d.id, { signatories: clean, status: 'draft', printedAt: undefined, signedCopy: undefined });
    logAct(tx, actor, wasPrinted ? 'ROI parties changed – print again for signing' : 'ROI parties updated', 'exportDoc', d.id, d.jobId, clean.map((p) => p.role).join(' · '));
  });
}

export function markRoiPrinted(actor: Actor, docId: string) {
  requirePerm(actor, 'operations');
  return commit((tx) => {
    const d = mustRoi(tx, docId);
    assert(d.status !== 'signed', 'The ROI is already confirmed as wet-signed');
    if (d.status === 'printed') return; // a reprint changes nothing
    assert((d.signatories ?? []).length >= ROI_MIN_PARTIES, `Add at least ${ROI_MIN_PARTIES} signing parties before printing`);
    tx.patch('exportDocs', d.id, { status: 'printed', printedAt: nowIso() });
    logAct(tx, actor, 'ROI printed for wet-ink signatures', 'exportDoc', d.id, d.jobId, `${d.docNo} · ${(d.signatories ?? []).length} parties`);
  });
}

export function setRoiSignature(actor: Actor, docId: string, index: number, received: boolean) {
  requirePerm(actor, 'operations');
  return commit((tx) => {
    const d = mustRoi(tx, docId);
    assert(d.status === 'printed', d.status === 'draft' ? 'Print the ROI before recording signatures' : 'The ROI is already confirmed as wet-signed');
    const parties = [...(d.signatories ?? [])];
    assert(parties[index], 'Party not found');
    parties[index] = { ...parties[index], receivedAt: received ? nowIso() : undefined };
    tx.patch('exportDocs', d.id, { signatories: parties });
    logAct(tx, actor, received ? 'ROI wet signature received' : 'ROI wet signature unmarked', 'exportDoc', d.id, d.jobId, parties[index].role);
  });
}

export function attachRoiScan(actor: Actor, docId: string, file: Attachment) {
  requirePerm(actor, 'operations');
  return commit((tx) => {
    const d = mustRoi(tx, docId);
    assert(d.status === 'printed', d.status === 'draft' ? 'Print the ROI and collect the signatures before uploading the scan' : 'The ROI is already confirmed as wet-signed');
    tx.patch('exportDocs', d.id, { signedCopy: file });
    logAct(tx, actor, 'Signed ROI scan uploaded', 'exportDoc', d.id, d.jobId, `${file.name} · ${file.sizeKb} KB`);
  });
}

/** All wet signatures received and the scan uploaded: the ROI is complete. No electronic signing takes place. */
export function confirmRoiSigned(actor: Actor, docId: string) {
  requirePerm(actor, 'operations');
  return commit((tx) => {
    const d = mustRoi(tx, docId);
    assert(d.status !== 'signed', 'The ROI is already confirmed as wet-signed');
    const missing = roiMissing(d);
    if (missing.length) throw new ApiError('ROI not confirmed – wet-signed copy incomplete', missing);
    tx.patch('exportDocs', d.id, { status: 'signed', signedAt: nowIso(), signedConfirmedBy: actor.id });
    logAct(tx, actor, 'ROI confirmed – wet-signed copy on file', 'exportDoc', d.id, d.jobId, `${d.docNo} · ${(d.signatories ?? []).length} parties · ${d.signedCopy?.name ?? ''}`);
  });
}

/** LS/LHV are done once submitted or issued; the ROI only once its wet-signed copy is confirmed. */
export const isExportDocComplete = (d: ExportDoc) => (d.type === 'ROI' ? d.status === 'signed' : d.status === 'submitted' || d.status === 'issued');
