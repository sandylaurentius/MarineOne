import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { Check, FlaskConical, Paperclip, Plus, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import type { Attachment, ContainerItem, Job, ServerDB, ServiceCode } from '@/data/types';
import { quoteFor, validateOrder, type OrderInput } from '@/api/jobs';
import { needsTonnage as serviceNeedsTonnage } from '@/api/pricing';
import { parseContainerNo, uid } from '@/lib/ids';
import { fmtIDR, fmtNum, fromLocalInput, toLocalInput } from '@/lib/format';
import { nowIso, nowMs, HOUR } from '@/lib/clock';
import { Callout, Field } from './kit';
import { toast } from './toast';
import { ErpFields } from './ErpFields';
import { suggestErp } from '@/data/erpMaster';

const CARGO_TYPES = ['Containers', 'Steam coal', 'Nickel ore', 'LPG', 'Fuel oil / bunker', 'General cargo', 'Steel products', 'Vessel (condition survey)', 'Other'];
const SIZE: ContainerItem['size'][] = ['20', '40', '45'];
const CTYPES = ['Dry GP', 'High Cube', 'Reefer', 'Open Top', 'Flat Rack', 'Tank'];

export interface OrderFormProps {
  db: ServerDB;
  mode: 'cc' | 'sim';
  customerId?: string; // fixed for SIM
  initial?: Job;
  userId: string;
  submitLabel: string;
  onSubmit: (input: OrderInput) => void;
  onCancel?: () => void;
  showDemoFill?: boolean;
  /** Field values to pre-fill on a new order (e.g. vessel chosen on the map). */
  prefill?: Partial<OrderInput>;
}

function fromJob(j?: Job): OrderInput & { tonnageStr?: string } {
  if (!j)
    return {
      customerId: '',
      serviceCodes: [],
      vesselId: '',
      locationId: '',
      cargo: { description: '', type: 'Containers' },
      containers: [],
      priority: 'normal',
      scheduledStart: new Date(Math.ceil((nowMs() + 3 * HOUR) / 1_800_000) * 1_800_000).toISOString(),
    };
  return {
    customerId: j.customerId,
    serviceCodes: j.serviceCodes,
    vesselId: j.vesselId,
    locationId: j.locationId,
    cargo: { description: j.cargo.description, type: j.cargo.type },
    boxCount: j.boxCount,
    tonnage: j.cargo.unit === 'MT' ? j.cargo.quantity : undefined,
    containers: j.containers ?? [],
    eta: j.eta,
    etd: j.etd,
    scheduledStart: j.scheduledStart,
    instructions: j.instructions,
    customerRef: j.customerRef,
    attachments: j.attachments,
    priority: j.priority,
    erp: j.erp,
  };
}

export function OrderFormCore({ db, mode, customerId, initial, userId, submitLabel, onSubmit, onCancel, showDemoFill, prefill }: OrderFormProps) {
  const [f, setF] = useState<OrderInput>(() => {
    const base = initial ? fromJob(initial) : { ...fromJob(), ...prefill };
    return customerId ? { ...base, customerId } : base;
  });
  const [errors, setErrors] = useState<string[]>([]);
  const set = <K extends keyof OrderInput>(k: K, v: OrderInput[K]) => setF((s) => ({ ...s, [k]: v }));

  const services = Object.values(db.services);
  const selected = f.serviceCodes.map((c) => db.services[c]).filter(Boolean);
  const needsBoxes = selected.some((s) => s.pricingUnit === 'per_box');
  const needsTonnage = selected.some(serviceNeedsTonnage);
  const containerModule = selected.some((s) => s.module === 'eir' || s.module === 'stuffing');
  const labRequired = selected.some((s) => s.labRequired);
  const q = useMemo(() => quoteFor(db, f), [db, f]);
  // ERP classification (Order Hub only): follows the services and cargo type until the operator changes it.
  const erpSuggestion = useMemo(() => suggestErp(f.serviceCodes, f.cargo.type), [f.serviceCodes, f.cargo.type]);
  const erpValue = f.erp ?? erpSuggestion;
  const vessel = db.vessels[f.vesselId];
  const vessels = Object.values(db.vessels).sort((a, b) => a.name.localeCompare(b.name));
  const branches = Object.values(db.branches);

  const toggleService = (code: ServiceCode) => setF((s) => ({ ...s, serviceCodes: s.serviceCodes.includes(code) ? s.serviceCodes.filter((c) => c !== code) : [...s.serviceCodes, code] }));

  const updateContainer = (i: number, patch: Partial<ContainerItem>) => setF((s) => ({ ...s, containers: (s.containers ?? []).map((c, idx) => (idx === i ? { ...c, ...patch } : c)) }));

  const fillDemo = () => {
    setF({
      customerId: customerId ?? 'CUS-NSL',
      serviceCodes: ['CTR'],
      vesselId: 'v-nstar',
      locationId: 'loc-priok-ct',
      cargo: { description: 'Discharged import container – reported dent on left side wall', type: 'Containers' },
      boxCount: 1,
      containers: [{ number: 'DEMU 123456-7', size: '20', type: 'Dry GP', seal: 'NSL 0098812' }],
      scheduledStart: new Date(Math.ceil((nowMs() + 2 * HOUR) / 1_800_000) * 1_800_000).toISOString(),
      eta: db.vessels['v-nstar']?.eta,
      instructions: 'Container DEMU 123456-7 discharged from MV Nusantara Star at CT3. Consignee reported a dent on the left side wall. Please perform a condition/damage survey with photo evidence before delivery to consignee.',
      customerRef: 'NSL/CLM/2027/1213',
      priority: 'normal',
      attachments: f.attachments,
    });
    setErrors([]);
  };

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    const out: Attachment[] = [];
    for (const file of Array.from(files).slice(0, 5)) {
      const att: Attachment = { id: uid('ATT'), name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)), type: file.type || 'application/octet-stream', uploadedAt: nowIso(), uploadedBy: userId };
      if (file.size <= 1.5 * 1024 * 1024) {
        att.dataUrl = await new Promise<string>((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(String(r.result));
          r.onerror = () => rej(r.error);
          r.readAsDataURL(file);
        });
      } else toast.warning(`${file.name} is larger than 1.5 MB`, ['Only the file name and size are stored in demo mode.']);
      out.push(att);
    }
    setF((s) => ({ ...s, attachments: [...(s.attachments ?? []), ...out] }));
  };

  const submit = () => {
    const input: OrderInput = {
      ...f,
      containers: containerModule ? (f.containers ?? []).filter((c) => c.number.trim()) : undefined,
      boxCount: needsBoxes ? f.boxCount || (f.containers?.filter((c) => c.number.trim()).length ?? 0) || undefined : undefined,
      tonnage: needsTonnage ? f.tonnage : undefined,
      cargo: { ...f.cargo, quantity: needsTonnage ? f.tonnage : undefined, unit: needsTonnage ? 'MT' : undefined },
      erp: mode === 'cc' ? erpValue : undefined,
    };
    const errs = validateOrder(db, input, { requireErp: mode === 'cc' });
    setErrors(errs);
    if (errs.length) {
      toast.error('Please complete the order form', errs);
      return;
    }
    onSubmit(input);
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        {showDemoFill && (
          <Callout tone="info" icon={<Sparkles />} title="Demo shortcut" action={<button className="btn btn-primary btn-sm" onClick={fillDemo}>Fill featured demo order</button>}>
            Container Condition / Damage Survey · MV Nusantara Star · Tanjung Priok · DEMU 123456-7
          </Callout>
        )}
        <section className="card p-4">
          <h3 className="section-title mb-3">1. Customer & services</h3>
          {mode === 'cc' && (
            <Field label="Customer" required className="mb-3">
              <select className="select" value={f.customerId} onChange={(e) => set('customerId', e.target.value)}>
                <option value="">Select customer…</option>
                {Object.values(db.customers).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.accountTier}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <span className="label">
            Services<span className="ml-0.5 text-red-500">*</span>
          </span>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((s) => {
              const on = f.serviceCodes.includes(s.code);
              return (
                <button type="button" key={s.code} onClick={() => toggleService(s.code)} className={clsx('rounded-md border p-2.5 text-left transition-colors', on ? 'border-ocean bg-ocean-50/60' : 'border-line hover:border-navy-200')} aria-pressed={on}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[13px] font-semibold leading-snug text-ink">{s.name}</span>
                    {/* visual checkbox only – the button itself is the control (aria-pressed) */}
                    <span aria-hidden className={clsx('mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border', on ? 'border-ocean bg-ocean text-white' : 'border-slate-300 bg-white')}>
                      {on && <Check className="h-3 w-3" />}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-2xs text-ink-muted">
                    <span>{s.segment}</span>·<span>{s.pricingUnit === 'per_box' ? 'per box' : s.pricingUnit === 'per_mt' ? 'per MT' : s.pricingUnit === 'per_transfer' ? 'per transfer' : 'per survey'}</span>
                    {s.labRequired && (
                      <span className="inline-flex items-center gap-0.5 text-violet-700">
                        <FlaskConical className="h-3 w-3" /> lab
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="card p-4">
          <h3 className="section-title mb-3">2. Vessel, location & schedule</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="Vessel" required hint={vessel ? `${vessel.type} · IMO ${vessel.imo} (sim.) · ${vessel.flag} · DWT ${fmtNum(vessel.dwt)}` : undefined}>
              <select className="select" value={f.vesselId} onChange={(e) => set('vesselId', e.target.value)}>
                <option value="">Select vessel…</option>
                {vessels.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.type}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Port / location" required>
              <select className="select" value={f.locationId} onChange={(e) => set('locationId', e.target.value)}>
                <option value="">Select location…</option>
                {branches.map((b) => (
                  <optgroup key={b.id} label={b.name}>
                    {Object.values(db.locations)
                      .filter((l) => l.branchId === b.id && l.type !== 'lab')
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </Field>
            <Field label="Requested start" hint="Western Indonesia Time (WIB)">
              <input type="datetime-local" className="input" value={f.scheduledStart ? toLocalInput(f.scheduledStart) : ''} onChange={(e) => set('scheduledStart', e.target.value ? fromLocalInput(e.target.value) : undefined)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vessel ETA">
                <input type="datetime-local" className="input" value={f.eta ? toLocalInput(f.eta) : ''} onChange={(e) => set('eta', e.target.value ? fromLocalInput(e.target.value) : undefined)} />
              </Field>
              <Field label="Vessel ETD">
                <input type="datetime-local" className="input" value={f.etd ? toLocalInput(f.etd) : ''} onChange={(e) => set('etd', e.target.value ? fromLocalInput(e.target.value) : undefined)} />
              </Field>
            </div>
          </div>
        </section>

        <section className="card p-4">
          <h3 className="section-title mb-3">3. Cargo & scope</h3>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_200px]">
            <Field label="Cargo description" required>
              <input className="input" value={f.cargo.description} onChange={(e) => set('cargo', { ...f.cargo, description: e.target.value })} placeholder="e.g. Steam coal GAR 4,200 – export" />
            </Field>
            <Field label="Cargo type">
              <select className="select" value={f.cargo.type} onChange={(e) => set('cargo', { ...f.cargo, type: e.target.value })}>
                {CARGO_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </Field>
            {needsBoxes && (
              <Field label="Number of containers (boxes)" required hint="Per-box tariff">
                <input type="number" min={1} className="input" value={f.boxCount ?? ''} onChange={(e) => set('boxCount', e.target.value ? Number(e.target.value) : undefined)} />
              </Field>
            )}
            {needsTonnage && (
              <Field label="Cargo quantity" required hint="B/L or nominated quantity">
                <div className="relative">
                  <input type="number" min={1} className="input pr-10" value={f.tonnage ?? ''} onChange={(e) => set('tonnage', e.target.value ? Number(e.target.value) : undefined)} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-muted">MT</span>
                </div>
              </Field>
            )}
          </div>
          {containerModule && (
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="label mb-0">Container numbers (ISO 6346)</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('containers', [...(f.containers ?? []), { number: '', size: '20', type: 'Dry GP', seal: '' }])}>
                  <Plus className="h-3.5 w-3.5" /> Add container
                </button>
              </div>
              {(f.containers ?? []).length === 0 && <p className="rounded-md border border-dashed border-line px-3 py-3 text-xs text-ink-muted">Optional – container numbers can also be captured in the field.</p>}
              <div className="space-y-2">
                {(f.containers ?? []).map((c, i) => {
                  const p = c.number ? parseContainerNo(c.number) : undefined;
                  return (
                    <div key={i} className="grid grid-cols-[minmax(0,1fr)_80px_110px_minmax(0,1fr)_32px] items-start gap-2">
                      <div>
                        <input className={clsx('input font-mono uppercase', p && !p.validFormat && 'input-error')} value={c.number} onChange={(e) => updateContainer(i, { number: e.target.value.toUpperCase() })} onBlur={() => p?.validFormat && updateContainer(i, { number: p.normalized })} placeholder="ABCU 123456-7" aria-label="Container number" />
                        {p && !p.validFormat && <p className="field-error">4 letters (owner + U/J/Z) and 7 digits</p>}
                      </div>
                      <select className="select" value={c.size} onChange={(e) => updateContainer(i, { size: e.target.value as ContainerItem['size'] })} aria-label="Size">
                        {SIZE.map((s) => (
                          <option key={s} value={s}>
                            {s} ft
                          </option>
                        ))}
                      </select>
                      <select className="select" value={c.type} onChange={(e) => updateContainer(i, { type: e.target.value })} aria-label="Type">
                        {CTYPES.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                      <input className="input" value={c.seal ?? ''} onChange={(e) => updateContainer(i, { seal: e.target.value })} placeholder="Seal number" aria-label="Seal number" />
                      <button type="button" className="icon-btn mt-0.5" onClick={() => set('containers', (f.containers ?? []).filter((_, idx) => idx !== i))} aria-label="Remove container">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_200px]">
            <Field label={mode === 'sim' ? 'Special instructions for the surveyor' : 'Instructions / E-Instruction notes'}>
              <textarea className="textarea" value={f.instructions ?? ''} onChange={(e) => set('instructions', e.target.value)} placeholder="Scope, access arrangements, contact on site…" />
            </Field>
            <div className="space-y-3">
              <Field label="Your reference / PO">
                <input className="input" value={f.customerRef ?? ''} onChange={(e) => set('customerRef', e.target.value)} />
              </Field>
              <Field label="Priority">
                <select className="select" value={f.priority} onChange={(e) => set('priority', e.target.value as Job['priority'])}>
                  <option value="normal">Normal</option>
                  <option value="urgent">Urgent (same day)</option>
                </select>
              </Field>
            </div>
          </div>
          <div className="mt-3">
            <span className="label">Attachments (shipping documents, photos)</span>
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn btn-secondary btn-sm cursor-pointer">
                <Paperclip className="h-3.5 w-3.5" /> Attach files
                <input type="file" multiple className="hidden" onChange={(e) => void onFiles(e.target.files)} />
              </label>
              {(f.attachments ?? []).map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1 rounded-md border border-line bg-canvas px-2 py-1 text-xs">
                  {a.name} <span className="text-ink-muted">({a.sizeKb} KB)</span>
                  <button type="button" className="text-ink-muted hover:text-red-600" onClick={() => set('attachments', (f.attachments ?? []).filter((x) => x.id !== a.id))} aria-label={`Remove ${a.name}`}>
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </section>

        {mode === 'cc' && (
          <section className="card p-4">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="section-title">4. ERP classification</h3>
                <p className="mt-0.5 text-2xs text-ink-muted">Sent unchanged to ERP (sales order) and, for laboratory services, to SIMLAB (analysis request) – simulated.</p>
              </div>
              {f.erp && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('erp', undefined)}>
                  <Wand2 className="h-3.5 w-3.5" /> Use suggestion
                </button>
              )}
            </div>
            <ErpFields value={erpValue} onChange={(v) => set('erp', v)} errors={errors} />
            <p className="mt-2 text-2xs text-ink-muted">
              {f.erp ? 'Set by you.' : 'Suggested from the selected services and cargo type – check before saving.'} Demo master data: replace with the ERP master list that SIMLAB also uses.
            </p>
          </section>
        )}
      </div>

      <aside className="space-y-4 xl:sticky xl:top-[72px] xl:self-start">
        <section className="card p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="section-title">{mode === 'sim' ? 'Estimated price' : 'Quotation (tariff engine)'}</h3>
          </div>
          {q.lines.length === 0 ? (
            <p className="text-xs text-ink-muted">Select services to see the price.</p>
          ) : (
            <table className="w-full text-xs">
              <tbody>
                {q.lines.map((l, i) => (
                  <tr key={i} className="border-b border-line/60 align-top">
                    <td className="py-1.5 pr-2">
                      <div className="font-medium text-ink">{l.description}</div>
                      <div className="text-ink-muted">
                        {fmtNum(l.qty)} {l.unit} × {fmtIDR(l.unitPrice)}
                      </div>
                    </td>
                    <td className={clsx('num py-1.5 text-right', l.amount < 0 && 'text-teal-700')}>{fmtIDR(l.amount)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="pt-2 text-ink-muted">Subtotal</td>
                  <td className="num pt-2 text-right">{fmtIDR(q.subtotal)}</td>
                </tr>
                <tr>
                  <td className="text-ink-muted">VAT {Math.round(q.taxRate * 100)}% (demo setting)</td>
                  <td className="num text-right">{fmtIDR(q.tax)}</td>
                </tr>
                <tr>
                  <td className="pt-1.5 text-[13px] font-semibold text-navy">Total</td>
                  <td className="num pt-1.5 text-right text-[15px] font-bold text-navy">{fmtIDR(q.total)}</td>
                </tr>
              </tbody>
            </table>
          )}
          {q.warnings.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-4 text-2xs text-amber-700">
              {q.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-2xs text-ink-muted">Per-unit tariffs from the supplied tariff table (configurable in Command Center → Settings). {labRequired && 'Laboratory testing is included in the workflow for the selected service.'}</p>
        </section>
        {errors.length > 0 && (
          <Callout tone="danger" title="Missing information">
            <ul className="list-disc pl-4 text-xs">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Callout>
        )}
        <div className="flex gap-2">
          {onCancel && (
            <button className="btn btn-secondary flex-1" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button className="btn btn-primary btn-lg flex-1" onClick={submit}>
            {submitLabel}
          </button>
        </div>
      </aside>
    </div>
  );
}
