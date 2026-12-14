import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import clsx from 'clsx';
import { Camera, Copy, MousePointerClick, Plus, Trash2 } from 'lucide-react';
import type { ContainerComponent, DamageRecord, DamageType, EirData, Severity } from '@/data/types';
import { updateDraft } from '@/store/device';
import { useStore } from '@/store/db';
import { nowIso } from '@/lib/clock';
import { fmtEirNo, parseContainerNo, uid } from '@/lib/ids';
import { fmtDateTime } from '@/lib/format';
import { COMPONENT_LABEL, ContainerDiagram, SEVERITY_COLOR, SeverityLegend, describeLocation } from '@/ui/ContainerDiagram';
import { Badge, Field, Segmented } from '@/ui/kit';
import { ConfirmDialog, Modal } from '@/ui/Modal';
import { useMediaQuery } from '@/ui/hooks';
import { toast } from '@/ui/toast';
import { useWorkOrder, type WorkOrderView } from './common';
import { ActionBar, EDITABLE, JobBar, JobScreen, MissingJob, NotStarted, SectionTitle, SplitView, useAutoSync, useLocalEval } from './bits';
import { CapturePanel } from './CaptureFlow';

const DAMAGE_TYPES: DamageType[] = ['Dent', 'Hole', 'Cut / Tear', 'Bent', 'Bulge', 'Crack', 'Corrosion', 'Missing part', 'Broken', 'Delamination', 'Scratch / Gouge', 'Contamination', 'Loose'];
const SEVERITIES: Severity[] = ['Minor', 'Moderate', 'Major', 'Critical'];
const REPAIRS: DamageRecord['repair'][] = ['No repair', 'Straighten', 'Patch', 'Weld', 'Replace', 'Clean'];
const CONDITIONS: DamageRecord['condition'][] = ['Serviceable', 'Repair required', 'Unserviceable'];
const MOVEMENTS: EirData['movement'][] = ['Condition survey', 'Gate-in', 'Gate-out', 'Discharge', 'On-hire', 'Off-hire'];
const OVERALL: EirData['overallCondition'][] = ['Sound', 'Damaged – serviceable', 'Damaged – repair required', 'Unserviceable'];
const CLEAN: EirData['cleanliness'][] = ['Clean', 'Dirty', 'Odour', 'Wet'];
const COMPONENTS = Object.keys(COMPONENT_LABEL) as ContainerComponent[];

const isoFor = (size: string, type: string) => {
  const t = type.toLowerCase();
  const g = t.includes('reefer') ? 'R1' : t.includes('open') ? 'U1' : t.includes('flat') ? 'P1' : t.includes('tank') ? 'T1' : 'G1';
  return `${size === '20' ? '22' : size === '45' ? 'L5' : t.includes('hc') || t.includes('high') ? '45' : '42'}${g}`;
};

function deriveOverall(damages: DamageRecord[]): EirData['overallCondition'] {
  if (!damages.length) return 'Sound';
  if (damages.some((d) => d.condition === 'Unserviceable')) return 'Unserviceable';
  if (damages.some((d) => d.condition === 'Repair required')) return 'Damaged – repair required';
  return 'Damaged – serviceable';
}

export default function Eir() {
  const { id } = useParams();
  const view = useWorkOrder(id);
  const ev = useLocalEval(view);
  const branchCode = useStore((s) => (view ? s.db?.branches[view.snap.job.branchId]?.code : undefined)) ?? 'BR';
  const tablet = useMediaQuery('(min-width: 900px)');
  const [selId, setSelId] = useState<string>();
  const [editorOpen, setEditorOpen] = useState(false);
  const [photoFor, setPhotoFor] = useState<DamageRecord | null>(null);
  const [delId, setDelId] = useState<string>();
  useAutoSync(view, ev?.percent);
  const editable = !!view && EDITABLE.includes(view.status);
  const eir = view?.draft?.eir;

  // initialise the EIR from the work order on first open
  useEffect(() => {
    if (!view || !editable || eir) return;
    const c = view.snap.job.containers?.[0];
    const init: EirData = {
      eirNo: fmtEirNo(branchCode, view.snap.job.id),
      containerNo: c?.number ?? '',
      size: c?.size ?? '20',
      type: c?.type ?? 'Dry (GP)',
      isoCode: isoFor(c?.size ?? '20', c?.type ?? 'Dry'),
      seal: c?.seal ?? '',
      location: view.snap.locationName,
      inspectedAt: nowIso(),
      movement: 'Condition survey',
      overallCondition: 'Sound',
      cleanliness: 'Clean',
      damages: [],
      remarks: '',
    };
    updateDraft(view.snap.job.id, (d) => ({ ...d, eir: d.eir ?? init }));
  }, [view, editable, eir, branchCode]);

  if (!view) return <MissingJob id={id} />;
  const j = view.snap.job;
  const top = <JobBar view={view} current="eir" items={ev?.items} />;
  if (view.status === 'assigned' || view.status === 'accepted')
    return (
      <JobScreen top={top}>
        <NotStarted view={view} />
      </JobScreen>
    );
  if (!eir)
    return (
      <JobScreen top={top}>
        <div className="card p-4 text-sm text-ink-muted">{editable ? 'Preparing EIR…' : 'No EIR recorded for this job.'}</div>
      </JobScreen>
    );

  const setEir = (patch: Partial<EirData>) => updateDraft(j.id, (d) => ({ ...d, eir: { ...(d.eir ?? eir), ...patch } }));
  const setDamages = (fn: (ds: DamageRecord[]) => DamageRecord[]) =>
    updateDraft(j.id, (d) => {
      const cur = d.eir ?? eir;
      const damages = fn(cur.damages);
      return { ...d, eir: { ...cur, damages, overallCondition: deriveOverall(damages) } };
    });
  const selected = eir.damages.find((d) => d.id === selId);
  const cno = parseContainerNo(eir.containerNo);

  const addDamage = (component: ContainerComponent, x: number, y: number, label: string) => {
    if (!editable) return;
    const rec: DamageRecord = { id: uid('DMG'), component, x, y, locationLabel: label, type: 'Dent', severity: 'Minor', repair: 'Straighten', condition: 'Serviceable', remarks: '', photoIds: [], createdAt: nowIso() };
    setDamages((ds) => [...ds, rec]);
    setSelId(rec.id);
    if (!tablet) setEditorOpen(true);
    toast.info(`Damage ${eir.damages.length + 1} added – ${label}`, 'Set type, severity and size, then attach a photo.');
  };

  const diagram = (
    <section className="card p-3">
      <SectionTitle right={<SeverityLegend />}>Container diagram</SectionTitle>
      <ContainerDiagram damages={eir.damages} onPick={editable ? addDamage : undefined} selectedId={selId} onSelectDamage={(dId) => { setSelId(dId); if (!tablet) setEditorOpen(true); }} readOnly={!editable} highlight={selected?.component} />
      {editable && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
          <MousePointerClick className="h-3.5 w-3.5" /> Tap the exact spot on a component (front, sides, roof, floor, doors, corner posts, understructure) to record damage.
        </p>
      )}
    </section>
  );

  const damageList = (
    <section className="card">
      <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="card-title">Damage records ({eir.damages.length})</h2>
        {eir.damages.length > 0 && <span className="text-2xs text-ink-muted">{eir.damages.filter((d) => d.photoIds.length === 0).length} without photo</span>}
      </header>
      {eir.damages.length === 0 ? (
        <p className="px-4 py-4 text-[13px] text-ink-muted">No damage recorded. If the container is sound, leave the overall condition as “Sound”.</p>
      ) : (
        <ul className="divide-y divide-line">
          {eir.damages.map((d, i) => (
            <li key={d.id}>
              <button className={clsx('flex w-full items-start gap-3 px-4 py-2.5 text-left', selId === d.id ? 'bg-ocean-50/70' : 'hover:bg-canvas')} onClick={() => { setSelId(d.id); if (!tablet) setEditorOpen(true); }}>
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ background: SEVERITY_COLOR[d.severity] }}>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-ink">
                    {d.type} · {d.severity}
                  </span>
                  <span className="block truncate text-xs text-ink-muted">{d.locationLabel}</span>
                  <span className="mt-0.5 block text-2xs text-ink-muted">
                    {[d.length && `L ${d.length} cm`, d.width && `W ${d.width} cm`, d.depth && `D ${d.depth} cm`].filter(Boolean).join(' × ') || 'size not set'} · {d.repair} · {d.condition}
                  </span>
                </span>
                {d.photoIds.length ? <Badge tone="teal">{d.photoIds.length} photo</Badge> : <Badge tone="amber">No photo</Badge>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const header = (
    <section className="card p-4">
      <SectionTitle right={<span className="num text-2xs text-ink-muted">{eir.eirNo}</span>}>Equipment Interchange Receipt</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        {(j.containers?.length ?? 0) > 1 && (
          <Field label="Container from work order" className="sm:col-span-2">
            <select
              className="select"
              disabled={!editable}
              value={j.containers!.findIndex((c) => c.number === eir.containerNo)}
              onChange={(e) => {
                const c = j.containers![Number(e.target.value)];
                if (c) setEir({ containerNo: c.number, size: c.size, type: c.type, seal: c.seal ?? '', isoCode: isoFor(c.size, c.type) });
              }}
            >
              <option value={-1}>Other / not in list</option>
              {j.containers!.map((c, i) => (
                <option key={c.number} value={i}>
                  {c.number} · {c.size} ft {c.type}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Container number" required error={eir.containerNo && !cno.validFormat ? 'Not in ISO 6346 format (owner code + U/J/Z + 6 digits + check digit)' : !eir.containerNo ? 'Required' : undefined} hint="Format checked against ISO 6346">
          <input className="input num uppercase" disabled={!editable} value={eir.containerNo} onChange={(e) => setEir({ containerNo: e.target.value.toUpperCase() })} onBlur={() => cno.validFormat && setEir({ containerNo: cno.normalized })} />
        </Field>
        <Field label="Seal number" required error={!eir.seal ? 'Required' : undefined}>
          <input className="input num" disabled={!editable} value={eir.seal} onChange={(e) => setEir({ seal: e.target.value })} />
        </Field>
        <Field label="Size" required>
          <select className="select" disabled={!editable} value={eir.size} onChange={(e) => setEir({ size: e.target.value as EirData['size'], isoCode: isoFor(e.target.value, eir.type) })}>
            <option value="20">20 ft</option>
            <option value="40">40 ft</option>
            <option value="45">45 ft</option>
          </select>
        </Field>
        <Field label="Type / ISO code" required>
          <div className="flex gap-2">
            <input className="input" disabled={!editable} value={eir.type} onChange={(e) => setEir({ type: e.target.value })} />
            <input className="input num w-24" disabled={!editable} value={eir.isoCode} onChange={(e) => setEir({ isoCode: e.target.value.toUpperCase() })} aria-label="ISO size-type code" />
          </div>
        </Field>
        <Field label="Inspection location" required>
          <input className="input" disabled={!editable} value={eir.location} onChange={(e) => setEir({ location: e.target.value })} />
        </Field>
        <Field label="Movement / purpose">
          <select className="select" disabled={!editable} value={eir.movement} onChange={(e) => setEir({ movement: e.target.value as EirData['movement'] })}>
            {MOVEMENTS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="Overall condition" hint={eir.damages.length ? 'Derived from damage records – can be overridden' : undefined}>
          <select className="select" disabled={!editable} value={eir.overallCondition} onChange={(e) => setEir({ overallCondition: e.target.value as EirData['overallCondition'] })}>
            {OVERALL.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="Cleanliness">
          <select className="select" disabled={!editable} value={eir.cleanliness} onChange={(e) => setEir({ cleanliness: e.target.value as EirData['cleanliness'] })}>
            {CLEAN.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="EIR remarks" className="sm:col-span-2">
          <textarea className="textarea" rows={2} disabled={!editable} value={eir.remarks} onChange={(e) => setEir({ remarks: e.target.value })} placeholder="e.g. Door gaskets intact; container empty at time of survey" />
        </Field>
      </div>
      <p className="mt-2 text-2xs text-ink-muted">Inspection started {fmtDateTime(eir.inspectedAt)}</p>
    </section>
  );

  const editor = selected ? (
    <DamageEditor
      key={selected.id}
      d={selected}
      index={eir.damages.findIndex((x) => x.id === selected.id)}
      view={view}
      editable={editable}
      onChange={(patch) => setDamages((ds) => ds.map((x) => (x.id === selected.id ? { ...x, ...patch } : x)))}
      onPhoto={() => setPhotoFor(selected)}
      onDelete={() => setDelId(selected.id)}
      onDuplicate={() => {
        const copy: DamageRecord = { ...selected, id: uid('DMG'), photoIds: [], createdAt: nowIso(), x: Math.min(1, selected.x + 0.05) };
        setDamages((ds) => [...ds, copy]);
        setSelId(copy.id);
      }}
    />
  ) : (
    <section className="card flex flex-col items-center gap-2 border-dashed p-6 text-center">
      <Plus className="h-6 w-6 text-ocean" />
      <p className="text-[13px] font-semibold text-navy">Select a damage record or tap the diagram</p>
      <p className="text-xs text-ink-muted">Each damage needs type, severity, dimensions, repair recommendation and at least one photo.</p>
    </section>
  );

  return (
    <>
      <SplitView
        top={top}
        left={
          <div className="space-y-4">
            {diagram}
            {damageList}
          </div>
        }
        right={
          <div className="space-y-4">
            {tablet && editor}
            {header}
          </div>
        }
        bar={<ActionBar view={view} percent={ev?.percent} />}
      />
      {!tablet && (
        <Modal open={editorOpen && !!selected} onClose={() => setEditorOpen(false)} title={selected ? `Damage ${eir.damages.findIndex((x) => x.id === selected.id) + 1}` : 'Damage'} size="lg">
          {editor}
        </Modal>
      )}
      <Modal open={!!photoFor} onClose={() => setPhotoFor(null)} title="Damage photo" subtitle={photoFor?.locationLabel} size="lg">
        {photoFor && (
          <CapturePanel
            view={view}
            request={{ category: 'damage', damageId: photoFor.id, lockCategory: true, object: `Damage ${eir.damages.findIndex((x) => x.id === photoFor.id) + 1} – ${photoFor.locationLabel} – ${photoFor.type.toLowerCase()}` }}
            onCancel={() => setPhotoFor(null)}
            onDone={(e) => {
              setDamages((ds) => ds.map((x) => (x.id === photoFor.id ? { ...x, photoIds: [...x.photoIds, e.id] } : x)));
              setPhotoFor(null);
            }}
          />
        )}
      </Modal>
      <ConfirmDialog
        open={!!delId}
        onClose={() => setDelId(undefined)}
        tone="danger"
        title="Delete damage record?"
        body="Linked photos stay in the evidence gallery."
        confirmLabel="Delete"
        onConfirm={() => {
          setDamages((ds) => ds.filter((x) => x.id !== delId));
          setSelId(undefined);
          setEditorOpen(false);
        }}
      />
    </>
  );
}

function DamageEditor({ d, index, view, editable, onChange, onPhoto, onDelete, onDuplicate }: { d: DamageRecord; index: number; view: WorkOrderView; editable: boolean; onChange: (p: Partial<DamageRecord>) => void; onPhoto: () => void; onDelete: () => void; onDuplicate: () => void }) {
  const photos = view.evidence.filter((e) => d.photoIds.includes(e.id));
  const num = (v: string) => (v === '' ? undefined : Math.max(0, Number(v)));
  return (
    <section className="card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: SEVERITY_COLOR[d.severity] }}>
            {index + 1}
          </span>
          <div>
            <p className="font-heading text-sm font-semibold text-navy">Damage {index + 1}</p>
            <p className="text-2xs text-ink-muted">{d.locationLabel}</p>
          </div>
        </div>
        {editable && (
          <div className="flex gap-1">
            <button className="icon-btn" title="Duplicate" onClick={onDuplicate}>
              <Copy className="h-4 w-4" />
            </button>
            <button className="icon-btn text-red-600" title="Delete" onClick={onDelete}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Component">
          <select className="select" disabled={!editable} value={d.component} onChange={(e) => onChange({ component: e.target.value as ContainerComponent, locationLabel: describeLocation(e.target.value as ContainerComponent, d.x, d.y) })}>
            {COMPONENTS.map((c) => (
              <option key={c} value={c}>
                {COMPONENT_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Damage type" required>
          <select className="select" disabled={!editable} value={d.type} onChange={(e) => onChange({ type: e.target.value as DamageType })}>
            {DAMAGE_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Location on component" className="sm:col-span-2">
          <input className="input" disabled={!editable} value={d.locationLabel} onChange={(e) => onChange({ locationLabel: e.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <span className="label">Severity</span>
          {editable ? <Segmented options={SEVERITIES.map((s) => ({ key: s, label: s }))} value={d.severity} onChange={(s) => onChange({ severity: s })} /> : <Badge>{d.severity}</Badge>}
        </div>
        <div className="grid grid-cols-3 gap-2 sm:col-span-2">
          <Field label="Length (cm)">
            <input className="input num" type="number" inputMode="decimal" min={0} disabled={!editable} value={d.length ?? ''} onChange={(e) => onChange({ length: num(e.target.value) })} />
          </Field>
          <Field label="Width (cm)">
            <input className="input num" type="number" inputMode="decimal" min={0} disabled={!editable} value={d.width ?? ''} onChange={(e) => onChange({ width: num(e.target.value) })} />
          </Field>
          <Field label="Depth (cm)">
            <input className="input num" type="number" inputMode="decimal" min={0} disabled={!editable} value={d.depth ?? ''} onChange={(e) => onChange({ depth: num(e.target.value) })} />
          </Field>
        </div>
        <Field label="Repair recommendation">
          <select className="select" disabled={!editable} value={d.repair} onChange={(e) => onChange({ repair: e.target.value as DamageRecord['repair'] })}>
            {REPAIRS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Condition">
          <select className="select" disabled={!editable} value={d.condition} onChange={(e) => onChange({ condition: e.target.value as DamageRecord['condition'] })}>
            {CONDITIONS.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="Remarks" className="sm:col-span-2">
          <textarea className="textarea" rows={2} disabled={!editable} value={d.remarks} onChange={(e) => onChange({ remarks: e.target.value })} />
        </Field>
      </div>
      <div className="mt-3">
        <span className="label">Photos (required)</span>
        <div className="flex flex-wrap items-center gap-2">
          {photos.map((p) => (
            <img key={p.id} src={p.thumb} alt={p.object} className="h-16 w-20 rounded-md border border-line object-cover" />
          ))}
          {editable && (
            <button className={clsx('flex h-16 w-20 flex-col items-center justify-center gap-0.5 rounded-md border border-dashed text-2xs font-semibold', photos.length ? 'border-line text-ink-soft' : 'border-amber-300 bg-amber-50 text-amber-800')} onClick={onPhoto}>
              <Camera className="h-4 w-4" /> Add photo
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
