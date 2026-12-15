import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Camera, Crosshair, ImageIcon, ImagePlus, RotateCcw, Save, Sparkles, Trash2, Undo2 } from 'lucide-react';
import type { EvidenceCategory, LocalEvidence, VesselType } from '@/data/types';
import { EVIDENCE_LABEL } from '@/api/validation';
import { illustrationDataUrl, type IllustrationSpec } from '@/data/seed/images';
import { addLocalEvidence } from '@/store/device';
import { putBlob } from '@/store/persistence';
import { nowIso } from '@/lib/clock';
import { fmtCoord, fmtDateTime } from '@/lib/format';
import { uid } from '@/lib/ids';
import { Badge, Callout, Field, Spinner, Toggle } from '@/ui/kit';
import { showError, toast } from '@/ui/toast';
import { getFix, processPhoto, readFileAsDataUrl, useDevUser, warnNotSavedOnDevice, type Fix, type WorkOrderView } from './common';

export const CATEGORY_ORDER: EvidenceCategory[] = ['overview', 'damage', 'container_no', 'seal', 'draft_mark', 'measurement', 'sampling', 'cargo', 'equipment', 'document', 'safety', 'other'];

export interface CaptureRequest {
  category?: EvidenceCategory;
  object?: string;
  damageId?: string;
  lockCategory?: boolean;
}

const vesselKind = (t?: VesselType): IllustrationSpec['vesselKind'] => (t === 'Container Ship' ? 'container' : t === 'Bulk Carrier' ? 'bulk' : t === 'LPG Carrier' ? 'lpg' : t === 'Tanker' ? 'tanker' : 'general');

function sampleSpec(view: WorkOrderView, category: EvidenceCategory, object: string, n: number): IllustrationSpec {
  const j = view.snap.job;
  const eir = view.draft?.eir;
  const cno = eir?.containerNo || j.containers?.[0]?.number;
  const seal = eir?.seal || j.containers?.[0]?.seal;
  const lower = object.toLowerCase();
  const svc = j.serviceCodes;
  switch (category) {
    case 'damage':
      return { category, variant: n, damage: lower.includes('hole') ? 'hole' : lower.includes('corros') ? 'corrosion' : lower.includes('bent') ? 'bent' : 'dent' };
    case 'container_no':
      return { category, variant: n, containerNo: cno?.replace('-', ' ') ?? 'ABCU 123456 1', iso: eir?.isoCode || '22G1', seal };
    case 'seal':
      return { category, seal: seal ?? 'SL 000000' };
    case 'draft_mark':
      return { category, draftLevel: 0.3 + ((n * 0.21) % 0.5), draftLabel: object || 'Draft mark' };
    case 'measurement':
    case 'equipment':
      return svc.includes('LPG') ? { category, measureTitle: 'UTI gauge', measureValue: (2 + n * 1.37).toFixed(3), measureUnit: 'm ullage' } : svc.includes('DRAFT') ? { category, measureTitle: 'Hydrometer', measureValue: '1.0185', measureUnit: 't/m³' } : { category, measureTitle: 'Reading', measureValue: String(120 + n * 7), measureUnit: 'cm' };
    case 'document':
      return { category, docTitle: svc.includes('BUNKER') ? 'Bunker Delivery Note' : 'Statement of facts' };
    case 'cargo':
      return { category, cargoKind: svc.includes('PRELOAD') ? 'coils' : svc.includes('LASH') ? 'lashing' : svc.includes('STF') ? 'boxes' : 'bags' };
    case 'overview':
      return j.containers?.length ? { category, variant: n } : { category, vesselKind: vesselKind(view.snap.vessel?.type) };
    case 'sampling':
      return { category, seal };
    default:
      return { category };
  }
}

/** Photo capture: camera / gallery / illustrative sample → annotate → stamp, hash, store locally, queue upload. */
export function CapturePanel({ view, request, onDone, onCancel }: { view: WorkOrderView; request?: CaptureRequest; onDone: (ev: LocalEvidence) => void; onCancel?: () => void }) {
  const user = useDevUser();
  const j = view.snap.job;
  const [category, setCategory] = useState<EvidenceCategory>(request?.category ?? 'overview');
  const [object, setObject] = useState(request?.object ?? '');
  const [notes, setNotes] = useState('');
  const [src, setSrc] = useState<string>();
  const [source, setSource] = useState<'camera' | 'sample'>();
  const [markers, setMarkers] = useState<{ x: number; y: number }[]>([]);
  const [fix, setFix] = useState<Fix>();
  const [locating, setLocating] = useState(false);
  const [simGps, setSimGps] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileCam = useRef<HTMLInputElement>(null);
  const fileGal = useRef<HTMLInputElement>(null);
  const count = view.evidence.filter((e) => e.category === category).length;

  const locate = async (sim: boolean) => {
    setLocating(true);
    const f = await getFix({ lat: view.snap.locationLat, lng: view.snap.locationLng }, sim ? 'simulated' : 'auto', 4000);
    setFix(f);
    setLocating(false);
  };
  useEffect(() => {
    void locate(simGps);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simGps]);
  useEffect(() => {
    if (!request?.object) setObject(`${EVIDENCE_LABEL[category]} ${count + 1}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.error('Please choose an image file');
    if (f.size > 15 * 1024 * 1024) return toast.error('Image is larger than 15 MB');
    setSrc(await readFileAsDataUrl(f));
    setSource('camera');
    setMarkers([]);
  };
  const useSample = () => {
    const coords = fix ? `${fmtCoord(fix.lat, fix.lng)}${fix.source === 'simulated' ? ' (SIMULATED)' : ''}` : 'GPS: n/a';
    setSrc(illustrationDataUrl(sampleSpec(view, category, object, count), { jobId: j.id, time: fmtDateTime(nowIso()), coords, label: object }));
    setSource('sample');
    setMarkers([]);
  };

  const save = async () => {
    if (!src) return;
    if (!object.trim()) return toast.error('Give the photo a short description');
    setSaving(true);
    try {
      const at = nowIso();
      const coords = fix ? fmtCoord(fix.lat, fix.lng) : 'GPS n/a';
      const p = await processPhoto(src, { jobId: j.id, label: object, at: fmtDateTime(at), coords, simulated: fix?.source === 'simulated' }, markers);
      const id = uid('EV');
      await putBlob(id, p.blob);
      const ev: LocalEvidence = {
        id,
        jobId: j.id,
        surveyorId: user.id,
        category,
        object: object.trim(),
        notes: notes.trim(),
        capturedAt: at,
        lat: fix?.lat,
        lng: fix?.lng,
        gpsSource: fix ? fix.source : 'none',
        accuracy: fix?.accuracy,
        hash: p.hash,
        width: p.width,
        height: p.height,
        sizeKb: p.sizeKb,
        thumb: p.thumb,
        hasBlob: true,
        annotated: markers.length > 0,
        damageId: request?.damageId,
        synthetic: source === 'sample',
        syncStatus: 'pending',
      };
      // confirm only once the photo record and its upload are in the device's storage
      if (await addLocalEvidence(ev)) toast.success('Evidence saved on device', `${p.sizeKb} KB · SHA-256 ${p.hash.slice(0, 12)}… · queued for upload`);
      else warnNotSavedOnDevice('Photo not saved on this device');
      onDone(ev);
    } catch (err) {
      showError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {!src ? (
        <div className="grid gap-2 sm:grid-cols-3">
          <button type="button" className="card flex flex-col items-center gap-2 p-4 text-center hover:border-ocean-200" onClick={() => fileCam.current?.click()}>
            <Camera className="h-7 w-7 text-ocean" />
            <span className="text-[13px] font-semibold text-navy">Take photo</span>
            <span className="text-2xs text-ink-muted">Device camera</span>
          </button>
          <button type="button" className="card flex flex-col items-center gap-2 p-4 text-center hover:border-ocean-200" onClick={() => fileGal.current?.click()}>
            <ImagePlus className="h-7 w-7 text-ocean" />
            <span className="text-[13px] font-semibold text-navy">From gallery</span>
            <span className="text-2xs text-ink-muted">Existing image</span>
          </button>
          <button type="button" className="card flex flex-col items-center gap-2 border-dashed p-4 text-center hover:border-amber-300" onClick={useSample}>
            <Sparkles className="h-7 w-7 text-amber-600" />
            <span className="text-[13px] font-semibold text-navy">Sample photo</span>
            <span className="text-2xs text-ink-muted">Illustrative demo image – no camera needed</span>
          </button>
          <input ref={fileCam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
          <input ref={fileGal} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        </div>
      ) : (
        <div>
          <div className="relative overflow-hidden rounded-lg border border-line bg-slate-900">
            <img
              src={src}
              alt="Captured evidence preview"
              className="mx-auto max-h-[46vh] w-full cursor-crosshair object-contain"
              onClick={(e) => {
                const r = (e.target as HTMLImageElement).getBoundingClientRect();
                setMarkers((m) => [...m, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }]);
              }}
            />
            {markers.map((m, i) => (
              <span key={i} className="pointer-events-none absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-red-500" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }} />
            ))}
            {source === 'sample' && <span className="absolute left-2 top-2 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-950">Illustrative demo image</span>}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <Crosshair className="h-3.5 w-3.5" /> Tap the photo to mark damage / areas of interest ({markers.length})
            <span className="ml-auto flex gap-1.5">
              <button className="btn-ghost btn-sm" disabled={!markers.length} onClick={() => setMarkers((m) => m.slice(0, -1))}>
                <Undo2 className="h-3.5 w-3.5" /> Undo
              </button>
              <button className="btn-ghost btn-sm" onClick={() => { setSrc(undefined); setMarkers([]); }}>
                <RotateCcw className="h-3.5 w-3.5" /> Retake
              </button>
            </span>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Evidence category" required>
          <select className="select" value={category} disabled={request?.lockCategory} onChange={(e) => setCategory(e.target.value as EvidenceCategory)}>
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {EVIDENCE_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Description" required>
          <input className="input" value={object} onChange={(e) => setObject(e.target.value)} placeholder="e.g. Left side wall – dent close-up" />
        </Field>
      </div>
      <Field label="Notes">
        <textarea className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional observation" />
      </Field>

      <div className="rounded-md border border-line bg-canvas p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">Geotag</p>
          {locating ? (
            <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
              <Spinner /> Locating…
            </span>
          ) : fix ? (
            <Badge tone={fix.source === 'simulated' ? 'amber' : 'green'}>{fix.source === 'simulated' ? 'SIMULATED GPS' : 'Device GPS'}</Badge>
          ) : null}
        </div>
        {fix && (
          <p className="num mt-1 text-xs text-ink-soft">
            {fmtCoord(fix.lat, fix.lng)} · {Math.round(fix.distanceM)} m from site
            {fix.note && <span className="mt-0.5 block font-sans text-amber-800">{fix.note}</span>}
          </p>
        )}
        <div className="mt-2">
          <Toggle checked={simGps} onChange={setSimGps} label="Use simulated position" />
        </div>
      </div>

      {source === 'sample' && (
        <Callout tone="sim" icon={<ImageIcon />}>
          Sample photos are generated illustrations stamped “ILLUSTRATIVE DEMO IMAGE”. They count as evidence only for this demonstration.
        </Callout>
      )}

      <div className="flex flex-wrap justify-end gap-2 pt-1">
        {onCancel && (
          <button className="btn-secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
        <button className={clsx('btn-primary', !src && 'opacity-60')} onClick={save} disabled={!src || saving || locating}>
          {saving ? <Spinner /> : <Save className="h-4 w-4" />} Save evidence
        </button>
      </div>
    </div>
  );
}

export function DeleteEvidenceButton({ onDelete, disabled }: { onDelete: () => void; disabled?: boolean }) {
  return (
    <button className="btn-danger-outline btn-sm" onClick={onDelete} disabled={disabled}>
      <Trash2 className="h-3.5 w-3.5" /> Delete
    </button>
  );
}
