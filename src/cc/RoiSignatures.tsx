import { useState } from 'react';
import clsx from 'clsx';
import { CheckCircle2, Download, Loader2, Paperclip, PenLine, Plus, Printer, Trash2, Upload } from 'lucide-react';
import type { ExportDoc, RoiSignatory } from '@/data/types';
import { useDb } from '@/ui/hooks';
import { Modal } from '@/ui/Modal';
import { Badge, Callout, EmptyState } from '@/ui/kit';
import { ok } from '@/ui/toast';
import { fileToAttachment } from '@/ui/complaintBits';
import { downloadDoc } from '@/pdf';
import { fmtDateTime } from '@/lib/format';
import { attachRoiScan, confirmRoiSigned, markRoiPrinted, roiMissing, roiReceivedCount, ROI_MAX_PARTIES, ROI_MIN_PARTIES, ROI_TEXT_MAX, setRoiSignature, updateRoiParties } from '@/api/roi';
import { useCan, useCCActor, SwitchRoleHint } from './common';

export const ROI_STEPS = ['pending', 'draft', 'printed', 'signed'] as const;
/** Status wording (table cells). */
const STEP_LABEL: Record<(typeof ROI_STEPS)[number], string> = { pending: 'Awaiting field data', draft: 'Ready to print', printed: 'Out for signing', signed: 'Wet-signed' };
/** The step each status waits on (progress strip in the dialog). */
const STEP_NAME: Record<(typeof ROI_STEPS)[number], string> = { pending: 'Field data submitted', draft: 'Print for signing', printed: 'Wet signatures + scan', signed: 'Confirmed' };

export function roiShortStatus(d: ExportDoc) {
  return STEP_LABEL[d.status as (typeof ROI_STEPS)[number]] ?? d.status;
}

function partyProblems(list: RoiSignatory[]): string[] {
  const out: string[] = [];
  if (list.length < ROI_MIN_PARTIES) out.push(`At least ${ROI_MIN_PARTIES} parties`);
  if (list.some((p) => !p.role.trim())) out.push('Every party needs a role');
  if (list.some((p) => p.role.length > ROI_TEXT_MAX || (p.organisation?.length ?? 0) > ROI_TEXT_MAX || (p.name?.length ?? 0) > ROI_TEXT_MAX)) out.push(`Max. ${ROI_TEXT_MAX} characters per field`);
  return out;
}

/**
 * Report of Inspection: list the signing parties, print the form, tick each wet-ink signature
 * as the signed copy comes back, upload its scan, then confirm. Nothing is signed electronically.
 */
export function RoiModal({ docId, onClose }: { docId: string; onClose: () => void }) {
  const db = useDb();
  const actor = useCCActor();
  const canOps = useCan('operations');
  const d = db.exportDocs[docId];
  const job = d ? db.jobs[d.jobId] : undefined;
  /** Unsaved party list while editing; null when showing the stored list. */
  const [edit, setEdit] = useState<RoiSignatory[] | null>(null);
  const [confirmReedit, setConfirmReedit] = useState(false);
  const [busy, setBusy] = useState<'print' | 'scan' | null>(null);

  if (!d || d.type !== 'ROI' || !job)
    return (
      <Modal open onClose={onClose} title="Report of Inspection">
        <EmptyState title="ROI not found" body="It may have been removed by a demo reset. Close this window and pick a job from the list." />
      </Modal>
    );

  const stored = d.signatories ?? [];
  const editable = canOps && (d.status === 'draft' || (d.status === 'printed' && edit !== null));
  const parties = edit ?? stored;
  const problems = edit ? partyProblems(edit) : [];
  const missing = roiMissing(d);
  const received = roiReceivedCount(d);
  const vessel = db.vessels[job.vesselId];

  const change = (i: number, patch: Partial<RoiSignatory>) => setEdit(parties.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  const save = () => {
    if (ok(() => updateRoiParties(actor, d.id, parties), d.status === 'printed' ? 'Parties changed – print the ROI again for signing' : 'Signing parties saved')) setEdit(null);
  };
  const print = async () => {
    setBusy('print');
    const done = await downloadDoc('roi', job.id);
    setBusy(null);
    if (done && d.status === 'draft') ok(() => markRoiPrinted(actor, d.id), 'ROI marked as printed – collect the wet-ink signatures');
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy('scan');
    try {
      const att = await fileToAttachment(file, actor.id);
      ok(() => attachRoiScan(actor, d.id, att), 'Scan of the signed ROI attached', [att.name]);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Report of Inspection · ${d.docNo}`}
      subtitle={`${job.id} · ${vessel?.name ?? ''} · ${job.cargo.description}`}
      footer={
        <>
          {d.status === 'printed' && missing.length > 0 && <p className="mr-auto min-w-[12rem] flex-1 text-2xs text-ink-muted">Still needed: {missing.join(' · ')}</p>}
          <button className="btn-secondary" onClick={onClose}>
            Close
          </button>
          {d.status === 'printed' && canOps && (
            <button className="btn-teal" disabled={missing.length > 0 || edit !== null} onClick={() => ok(() => confirmRoiSigned(actor, d.id), 'ROI confirmed – wet-signed copy on file')}>
              <CheckCircle2 className="h-3.5 w-3.5" /> Confirm wet-signed copy
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <Callout tone="warning" icon={<PenLine />} title="Wet-ink signatures – not electronically signed (no TTE)">
          The ROI must carry the handwritten signature (and stamp where applicable) of every party, so it has no electronic signature and no verification QR. Print it, collect the signatures, then record each one here and upload the scan of the signed copy. Marine One records what operations confirms; it cannot verify a wet signature.
        </Callout>
        {!canOps && <SwitchRoleHint perm="operations" />}

        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="ROI progress">
          {ROI_STEPS.map((st, i) => {
            const at = ROI_STEPS.indexOf(d.status as (typeof ROI_STEPS)[number]);
            const done = i < at || d.status === 'signed';
            return (
              <li key={st} className={clsx('rounded-md border px-2.5 py-1.5 text-2xs', i === at && d.status !== 'signed' ? 'border-ocean bg-ocean-50 text-ocean-700' : done ? 'border-teal-200 bg-teal-50 text-teal-800' : 'border-line text-ink-muted')}>
                <span className="font-semibold">{i + 1}.</span> {STEP_NAME[st]}
              </li>
            );
          })}
        </ol>

        <section>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-navy">
              Signing parties <span className="font-normal text-ink-muted">({parties.length})</span>
            </h3>
            {d.status === 'printed' && canOps && edit === null && !confirmReedit && (
              <button className="btn-ghost btn-sm" onClick={() => setConfirmReedit(true)}>
                <PenLine className="h-3.5 w-3.5" /> Edit parties
              </button>
            )}
          </div>
          {confirmReedit && edit === null && (
            <Callout
              tone="warning"
              className="mb-2"
              action={
                <div className="flex gap-1.5">
                  <button className="btn-secondary btn-sm" onClick={() => setConfirmReedit(false)}>
                    Keep printed copy
                  </button>
                  <button
                    className="btn-primary btn-sm"
                    onClick={() => {
                      setConfirmReedit(false);
                      setEdit(stored.map((p) => ({ role: p.role, organisation: p.organisation, name: p.name })));
                    }}
                  >
                    Edit anyway
                  </button>
                </div>
              }
            >
              Changing the parties makes the printed copy obsolete: the recorded signatures and the scan are cleared and the ROI must be printed and signed again.
            </Callout>
          )}

          {editable ? (
            <div className="space-y-2">
              {parties.map((p, i) => (
                <div key={i} className="grid gap-2 rounded-md border border-line p-2 sm:grid-cols-[1.25fr_1.25fr_1fr_auto] sm:items-center">
                  <input className={clsx('input', !p.role.trim() && 'input-error')} aria-label={`Party ${i + 1} role`} placeholder="Role (required)" value={p.role} maxLength={ROI_TEXT_MAX} onChange={(e) => change(i, { role: e.target.value })} />
                  <input className="input" aria-label={`Party ${i + 1} organisation`} placeholder="Organisation / vessel" value={p.organisation ?? ''} maxLength={ROI_TEXT_MAX} onChange={(e) => change(i, { organisation: e.target.value })} />
                  <input className="input" aria-label={`Party ${i + 1} name`} placeholder="Name (optional)" value={p.name ?? ''} maxLength={ROI_TEXT_MAX} onChange={(e) => change(i, { name: e.target.value })} />
                  <button className="icon-btn justify-self-end" aria-label={`Remove party ${i + 1}`} title={parties.length <= ROI_MIN_PARTIES ? `An ROI needs at least ${ROI_MIN_PARTIES} parties` : 'Remove party'} disabled={parties.length <= ROI_MIN_PARTIES} onClick={() => setEdit(parties.filter((_, k) => k !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <button className="btn-ghost btn-sm" disabled={parties.length >= ROI_MAX_PARTIES} title={parties.length >= ROI_MAX_PARTIES ? `At most ${ROI_MAX_PARTIES} parties fit on the form` : undefined} onClick={() => setEdit([...parties, { role: '' }])}>
                  <Plus className="h-3.5 w-3.5" /> Add party
                </button>
                <span className="flex-1" />
                {problems.length > 0 && <span className="text-2xs text-red-600">{problems.join(' · ')}</span>}
                {edit !== null && (
                  <>
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() => {
                        setEdit(null);
                        setConfirmReedit(false);
                      }}
                    >
                      Discard changes
                    </button>
                    <button className="btn-primary btn-sm" disabled={problems.length > 0} onClick={save}>
                      Save parties
                    </button>
                  </>
                )}
              </div>
              <p className="text-2xs text-ink-muted">Default list for a loading inspection – adjust it to the parties that actually sign this ROI. A blank name leaves a line for the signer to write their name by hand.</p>
            </div>
          ) : (
            <ul className="divide-y divide-line rounded-md border border-line">
              {stored.map((p, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  {d.status === 'printed' ? (
                    <label className="flex min-w-[10rem] flex-1 cursor-pointer items-start gap-2.5">
                      <input type="checkbox" className="mt-0.5 h-4 w-4" disabled={!canOps} checked={!!p.receivedAt} onChange={(e) => ok(() => setRoiSignature(actor, d.id, i, e.target.checked))} aria-label={`Wet signature received – ${p.role}`} />
                      <PartyText p={p} n={i + 1} />
                    </label>
                  ) : (
                    <div className="min-w-[10rem] flex-1">
                      <PartyText p={p} n={i + 1} />
                    </div>
                  )}
                  {p.receivedAt ? <Badge tone="teal">Signed (wet) · {fmtDateTime(p.receivedAt)}</Badge> : d.status === 'printed' ? <Badge tone="amber">Awaiting signature</Badge> : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-md border border-line p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Printer className="h-4 w-4 text-navy" />
            <h3 className="text-[13px] font-semibold text-navy">Printed form</h3>
            <span className="text-2xs text-ink-muted">{d.printedAt ? `Printed for signing ${fmtDateTime(d.printedAt)}` : d.status === 'draft' ? 'Not printed yet' : 'Available once the field data is submitted'}</span>
            <span className="flex-1" />
            {d.status === 'pending' ? null : d.status === 'draft' && canOps ? (
              <button className="btn-primary btn-sm" disabled={busy !== null || edit !== null || stored.length < ROI_MIN_PARTIES} title={edit !== null ? 'Save or discard the party changes first' : undefined} onClick={print}>
                {busy === 'print' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} Print for signing
              </button>
            ) : (
              <button className="btn-secondary btn-sm" disabled={busy !== null} onClick={print}>
                {busy === 'print' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} {d.status === 'printed' ? 'Download again (reprint)' : 'Download PDF'}
              </button>
            )}
          </div>
          {d.status === 'draft' && edit !== null && <p className="mt-1 text-2xs text-ink-muted">Save or discard the party changes before printing.</p>}
        </section>

        <section className="rounded-md border border-line p-3">
          <div className="flex flex-wrap items-center gap-2">
            <Paperclip className="h-4 w-4 text-navy" />
            <h3 className="text-[13px] font-semibold text-navy">Scan of the signed copy</h3>
            {d.status === 'printed' && <span className="text-2xs text-ink-muted">{received}/{stored.length} wet signatures recorded</span>}
            <span className="flex-1" />
            {d.status === 'printed' && canOps && (
              <label className={clsx('btn-secondary btn-sm cursor-pointer', busy !== null && 'pointer-events-none opacity-50')}>
                {busy === 'scan' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} {d.signedCopy ? 'Replace scan' : 'Upload scan'}
                <input
                  type="file"
                  className="sr-only"
                  accept="application/pdf,image/*"
                  data-testid="roi-scan-input"
                  onChange={(e) => {
                    void upload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
          {d.signedCopy ? (
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
              {d.signedCopy.dataUrl && d.signedCopy.type.startsWith('image/') && <img src={d.signedCopy.dataUrl} alt="Scan of the signed ROI" className="h-20 w-auto rounded border border-line" />}
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{d.signedCopy.name}</p>
                <p className="text-2xs text-ink-muted">
                  {d.signedCopy.sizeKb} KB · uploaded {fmtDateTime(d.signedCopy.uploadedAt)} by {db.users[d.signedCopy.uploadedBy]?.name ?? '—'}
                </p>
                {d.signedCopy.dataUrl ? (
                  <a className="text-2xs font-semibold text-ocean hover:underline" href={d.signedCopy.dataUrl} download={d.signedCopy.name}>
                    Download scan
                  </a>
                ) : (
                  <p className="text-2xs text-ink-muted">File name only – the content is not stored in demo mode.</p>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-1 text-2xs text-ink-muted">{d.status === 'printed' ? 'No scan uploaded yet. Upload a PDF or photo of the copy carrying every signature.' : 'Available after the ROI is printed for signing.'}</p>
          )}
        </section>

        {d.status === 'signed' && (
          <Callout tone="success" icon={<CheckCircle2 />} title="Wet-signed copy on file">
            Confirmed by {db.users[d.signedConfirmedBy ?? '']?.name ?? '—'} on {d.signedAt ? fmtDateTime(d.signedAt) : '—'} · {stored.length} parties signed.
          </Callout>
        )}
      </div>
    </Modal>
  );
}

function PartyText({ p, n }: { p: RoiSignatory; n: number }) {
  return (
    <span className="min-w-0">
      <span className="block text-[13px] font-medium text-ink">
        {n}. {p.role}
      </span>
      <span className="block truncate text-2xs text-ink-muted">{[p.organisation, p.name ?? 'name handwritten'].filter(Boolean).join(' · ')}</span>
    </span>
  );
}
