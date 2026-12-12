import { useState } from 'react';
import { useParams } from 'react-router-dom';
import clsx from 'clsx';
import { Camera, Check, CloudUpload, Fingerprint, Images, Plus } from 'lucide-react';
import type { EvidenceCategory, LocalEvidence } from '@/data/types';
import { EVIDENCE_LABEL, requiredEvidence } from '@/api/validation';
import { deleteLocalEvidence, updateLocalEvidence } from '@/store/device';
import { fmtDateTime } from '@/lib/format';
import { Badge, EmptyState, Field } from '@/ui/kit';
import { ConfirmDialog, Modal } from '@/ui/Modal';
import { GpsLabel, useEvidenceSrc } from '@/ui/Evidence';
import { useMediaQuery } from '@/ui/hooks';
import { toast } from '@/ui/toast';
import { useWorkOrder, type WorkOrderView } from './common';
import { ActionBar, EDITABLE, JobBar, MissingJob, SectionTitle, SplitView, servicesOf, useAutoSync, useLocalEval, useServices } from './bits';
import { CATEGORY_ORDER, CapturePanel, DeleteEvidenceButton } from './CaptureFlow';
import { updateDraft } from '@/store/device';

export default function EvidenceScreen() {
  const { id } = useParams();
  const view = useWorkOrder(id);
  const ev = useLocalEval(view);
  const services = useServices();
  const tablet = useMediaQuery('(min-width: 900px)');
  const [selId, setSelId] = useState<string>();
  const [capture, setCapture] = useState<{ category?: EvidenceCategory } | null>(null);
  useAutoSync(view, ev?.percent);
  if (!view) return <MissingJob id={id} />;
  const j = view.snap.job;
  const canCapture = ['accepted', 'in_progress', 'revision'].includes(view.status);
  const req = requiredEvidence(servicesOf(services, j.serviceCodes));
  const reqCats = (Object.keys(req) as EvidenceCategory[]).sort((a, b) => CATEGORY_ORDER.indexOf(a) - CATEGORY_ORDER.indexOf(b));
  const damagePhotos = view.draft?.eir?.damages.filter((d) => d.photoIds.length === 0).length ?? 0;
  const selected = view.evidence.find((e) => e.id === selId) ?? (tablet ? view.evidence[view.evidence.length - 1] : undefined);

  const left = (
    <div className="space-y-4">
      <section className="card p-4">
        <SectionTitle right={<span className="text-2xs text-ink-muted">{view.evidence.length} on device</span>}>Required evidence</SectionTitle>
        <ul className="space-y-1.5">
          {reqCats.map((c) => {
            const n = view.evidence.filter((e) => e.category === c).length;
            const ok = n >= (req[c] ?? 0);
            return (
              <li key={c} className={clsx('flex items-center gap-2 rounded-md border px-3 py-2', ok ? 'border-teal-200 bg-teal-50/50' : 'border-amber-200 bg-amber-50/50')}>
                <span className={clsx('inline-flex h-5 w-5 items-center justify-center rounded-full text-white', ok ? 'bg-teal-500' : 'bg-amber-400')}>{ok ? <Check className="h-3 w-3" /> : <span className="text-[10px] font-bold">!</span>}</span>
                <span className="min-w-0 flex-1 text-[13px] text-ink">
                  {EVIDENCE_LABEL[c]} <span className="num text-xs text-ink-muted">({n}/{req[c]})</span>
                </span>
                {canCapture && (
                  <button className="btn-ghost btn-sm" onClick={() => setCapture({ category: c })}>
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                )}
              </li>
            );
          })}
          {view.draft?.eir && (
            <li className={clsx('flex items-center gap-2 rounded-md border px-3 py-2', damagePhotos === 0 ? 'border-teal-200 bg-teal-50/50' : 'border-amber-200 bg-amber-50/50')}>
              <span className={clsx('inline-flex h-5 w-5 items-center justify-center rounded-full text-white', damagePhotos === 0 ? 'bg-teal-500' : 'bg-amber-400')}>{damagePhotos === 0 ? <Check className="h-3 w-3" /> : <span className="text-[10px] font-bold">!</span>}</span>
              <span className="flex-1 text-[13px] text-ink">Photo for every damage record {damagePhotos > 0 && <span className="text-xs text-amber-800">({damagePhotos} missing – add from the EIR)</span>}</span>
            </li>
          )}
        </ul>
        {canCapture && (
          <button className="btn-primary mt-3 w-full" onClick={() => setCapture({})}>
            <Camera className="h-4 w-4" /> Capture evidence
          </button>
        )}
      </section>
      <section>
        <SectionTitle>Gallery</SectionTitle>
        {view.evidence.length === 0 ? (
          <div className="card">
            <EmptyState compact icon={<Images />} title="No evidence yet" body="Captured photos are stored on the device and uploaded in the background." />
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {view.evidence.map((e) => (
              <button key={e.id} onClick={() => setSelId(e.id)} className={clsx('group relative overflow-hidden rounded-md border bg-slate-100 text-left', selected?.id === e.id && tablet ? 'border-navy ring-2 ring-navy' : 'border-line')}>
                <img src={e.thumb} alt={e.object} className="aspect-[4/3] w-full object-cover" loading="lazy" />
                <span className="absolute left-1 top-1 rounded bg-navy/80 px-1 py-0.5 text-[9px] font-semibold uppercase text-white">{EVIDENCE_LABEL[e.category]}</span>
                <span className={clsx('absolute bottom-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-white', e.syncStatus === 'synced' ? 'bg-teal-500' : 'bg-amber-500')} title={e.syncStatus === 'synced' ? 'Uploaded' : 'Waiting for upload'}>
                  {e.syncStatus === 'synced' ? <Check className="h-3 w-3" /> : <CloudUpload className="h-3 w-3" />}
                </span>
                <span className="block truncate px-1.5 py-1 text-2xs text-ink-soft">{e.object}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );

  const right = selected ? <EvidenceDetail key={selected.id} e={selected} view={view} onDeleted={() => setSelId(undefined)} /> : <EmptyState icon={<Images />} title="Select a photo to review" body="Check stamp, geotag and hash; edit the description or delete before submission." />;

  return (
    <>
      <SplitView top={<JobBar view={view} current="evidence" items={ev?.items} />} left={left} right={tablet ? right : null} bar={<ActionBar view={view} percent={ev?.percent} />} />
      {!tablet && (
        <Modal open={!!selId && !!selected} onClose={() => setSelId(undefined)} title="Evidence review" size="lg">
          {selected && <EvidenceDetail e={selected} view={view} onDeleted={() => setSelId(undefined)} />}
        </Modal>
      )}
      <Modal open={!!capture} onClose={() => setCapture(null)} title="Capture evidence" subtitle={j.id} size="lg">
        {capture && (
          <CapturePanel
            view={view}
            request={{ category: capture.category }}
            onCancel={() => setCapture(null)}
            onDone={(e) => {
              setCapture(null);
              // Tablet: show the new photo in the review pane. Phone: stay on the list so the next
              // mandatory photo can be captured straight away (tap a thumbnail to review it).
              if (tablet) setSelId(e.id);
            }}
          />
        )}
      </Modal>
    </>
  );
}

function EvidenceDetail({ e, view, onDeleted }: { e: LocalEvidence; view: WorkOrderView; onDeleted: () => void }) {
  const src = useEvidenceSrc(e, true);
  const editable = EDITABLE.includes(view.status) || view.status === 'accepted';
  const [object, setObject] = useState(e.object);
  const [notes, setNotes] = useState(e.notes);
  const [confirm, setConfirm] = useState(false);
  const linkedDamage = view.draft?.eir?.damages.find((d) => d.photoIds.includes(e.id));
  const dirty = object !== e.object || notes !== e.notes;
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg border border-line bg-slate-900">
        <img src={src} alt={e.object} className="mx-auto max-h-[52vh] w-full object-contain" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="navy">{EVIDENCE_LABEL[e.category]}</Badge>
        {e.syncStatus === 'synced' ? <Badge tone="teal">Uploaded {e.uploadedAt ? fmtDateTime(e.uploadedAt) : ''}</Badge> : <Badge tone="amber">Waiting for upload</Badge>}
        {e.annotated && <Badge tone="ocean">Annotated</Badge>}
        {e.synthetic && <Badge tone="amber">Illustrative demo image</Badge>}
        {linkedDamage && <Badge tone="red">Damage: {linkedDamage.locationLabel}</Badge>}
      </div>
      <div className="grid gap-1 text-xs text-ink-soft">
        <span>Captured {fmtDateTime(e.capturedAt)} · {e.width}×{e.height} px · {e.sizeKb} KB</span>
        <GpsLabel e={e} />
        <span className="inline-flex items-center gap-1 break-all font-mono text-[10.5px] text-ink-muted">
          <Fingerprint className="h-3 w-3 shrink-0" /> SHA-256 {e.hash}
        </span>
      </div>
      <Field label="Description">
        <input className="input" value={object} disabled={!editable} onChange={(x) => setObject(x.target.value)} />
      </Field>
      <Field label="Notes">
        <textarea className="textarea" rows={2} value={notes} disabled={!editable} onChange={(x) => setNotes(x.target.value)} />
      </Field>
      {editable && (
        <div className="flex flex-wrap justify-between gap-2">
          <DeleteEvidenceButton onDelete={() => setConfirm(true)} />
          <button
            className="btn-primary btn-sm"
            disabled={!dirty || !object.trim()}
            onClick={() => {
              updateLocalEvidence(e.id, { object: object.trim(), notes: notes.trim() });
              toast.success('Evidence details updated');
            }}
          >
            Save details
          </button>
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        tone="danger"
        title="Delete this evidence?"
        body={linkedDamage ? 'The photo is linked to a damage record; the record will need another photo before submission.' : 'The photo is removed from the device and, if already uploaded, from the job.'}
        confirmLabel="Delete"
        onConfirm={() => {
          if (linkedDamage) updateDraft(view.snap.job.id, (d) => (d.eir ? { ...d, eir: { ...d.eir, damages: d.eir.damages.map((x) => ({ ...x, photoIds: x.photoIds.filter((p) => p !== e.id) })) } } : d));
          deleteLocalEvidence(e.id);
          toast.info('Evidence deleted');
          onDeleted();
        }}
      />
    </div>
  );
}
