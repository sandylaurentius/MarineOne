import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Database, Download, Plus, Trash2, Wrench } from 'lucide-react';
import type { Equipment, Tariff, User } from '@/data/types';
import { useDb, useNow } from '@/ui/hooks';
import { Badge, Callout, Card, EmptyState, Field, KV, PageHeader, SearchInput, Tabs } from '@/ui/kit';
import { Modal } from '@/ui/Modal';
import { NumInput } from '@/ui/NumInput';
import { ok, toast } from '@/ui/toast';
import { ResetDemoButton } from '@/ui/ResetDemo';
import { recordCalibration, setSurveyorAvailability, updateTariff } from '@/api/system';
import { tierFor } from '@/api/pricing';
import { CALIBRATED_TYPES } from '@/data/seed/reference';
import { DAY, nowMs } from '@/lib/clock';
import { fmtDate, fmtDateTime, fmtIDR, fmtNum, fromLocalInput, toLocalInput } from '@/lib/format';
import { useCan, useCCActor, SwitchRoleHint } from './common';

type Tab = 'tariffs' | 'equipment' | 'surveyors' | 'customers' | 'demo';

export default function SettingsPage() {
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'tariffs';
  return (
    <div>
      <PageHeader eyebrow="Settings & Master Data" title="Settings & master data" subtitle="Configurable tariffs, equipment calibration, surveyor availability, customer accounts and demo data controls." />
      <Tabs<Tab>
        className="mb-4"
        value={tab}
        onChange={(t) => setSp(t === 'tariffs' ? {} : { tab: t })}
        tabs={[
          { key: 'tariffs', label: 'Tariffs & pricing' },
          { key: 'equipment', label: 'Equipment & calibration' },
          { key: 'surveyors', label: 'Surveyors' },
          { key: 'customers', label: 'Customers' },
          { key: 'demo', label: 'Demo data' },
        ]}
      />
      {tab === 'tariffs' && <Tariffs />}
      {tab === 'equipment' && <EquipmentTab />}
      {tab === 'surveyors' && <Surveyors />}
      {tab === 'customers' && <Customers />}
      {tab === 'demo' && <DemoData />}
    </div>
  );
}

/* ---------------- Tariffs ---------------- */

function Tariffs() {
  const db = useDb();
  const actor = useCCActor();
  const canEdit = useCan('orders');
  const list = Object.values(db.tariffs).sort((a, b) => a.serviceCode.localeCompare(b.serviceCode));
  const [selId, setSelId] = useState(list[0]?.id);
  const cur = selId ? db.tariffs[selId] : undefined;
  const [draft, setDraft] = useState<Tariff | undefined>(cur);
  const [qty, setQty] = useState(50);
  useEffect(() => setDraft(cur ? structuredClone(cur) : undefined), [selId, cur?.effectiveFrom]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!draft) return <EmptyState title="No tariffs" />;
  const svc = db.services[draft.serviceCode];
  const tier = tierFor(draft, qty);
  const unitQty = svc?.pricingUnit === 'per_box' || svc?.pricingUnit === 'per_mt' ? qty : 1;
  const amount = Math.max(draft.minCharge ?? 0, (tier?.price ?? 0) * unitQty);
  const setTier = (i: number, patch: Partial<Tariff['tiers'][number]>) => setDraft({ ...draft, tiers: draft.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const dirty = JSON.stringify(draft) !== JSON.stringify(cur);
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div className="card max-h-[70vh] overflow-y-auto">
        <ul className="divide-y divide-line">
          {list.map((t) => (
            <li key={t.id}>
              <button className={clsx('w-full px-4 py-2.5 text-left', selId === t.id ? 'bg-ocean-50' : 'hover:bg-canvas')} onClick={() => setSelId(t.id)}>
                <span className="flex items-center justify-between gap-2">
                  <span className="font-mono text-2xs font-semibold text-navy-600">{t.serviceCode}</span>
                  <span className="num text-2xs text-ink-muted">{t.tiers.length} tier{t.tiers.length > 1 ? 's' : ''}</span>
                </span>
                <span className="block truncate text-[13px] text-ink">{t.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Card title={draft.name} subtitle={`${svc?.name ?? draft.serviceCode} · per ${draft.unitLabel} · effective ${fmtDateTime(cur?.effectiveFrom)}`} actions={!canEdit && <SwitchRoleHint perm="orders" compact />}>
        <Callout tone="sim" className="mb-3">
          Illustrative demo tariff – not SUCOFINDO’s published price list. Changes apply to new quotations only; existing orders keep their quoted price.
        </Callout>
        <table className="table">
          <thead>
            <tr>
              <th>From ({draft.unitLabel})</th>
              <th>To ({draft.unitLabel})</th>
              <th>Unit price (IDR)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {draft.tiers.map((t, i) => (
              <tr key={i}>
                <td className="w-36">
                  <NumInput value={t.min} onChange={(n) => setTier(i, { min: n })} disabled={!canEdit} ariaLabel="Tier from" />
                </td>
                <td className="w-36">
                  <NumInput value={t.max} onChange={(n) => setTier(i, { max: Number.isFinite(n) ? n : undefined })} disabled={!canEdit} placeholder="and above" ariaLabel="Tier to" />
                </td>
                <td className="w-48">
                  <NumInput value={t.price} onChange={(n) => setTier(i, { price: n })} disabled={!canEdit} ariaLabel="Unit price" min={1} />
                </td>
                <td className="text-right">
                  {canEdit && draft.tiers.length > 1 && (
                    <button className="icon-btn" onClick={() => setDraft({ ...draft, tiers: draft.tiers.filter((_, j) => j !== i) })} aria-label="Remove tier">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {canEdit && (
          <button className="btn-ghost btn-sm mt-2" onClick={() => { const last = draft.tiers[draft.tiers.length - 1]; setDraft({ ...draft, tiers: [...draft.tiers.slice(0, -1), { ...last, max: last.max ?? last.min + 99 }, { min: (last.max ?? last.min + 99) + 1, price: Math.round(last.price * 0.9) }] }); }}>
            <Plus className="h-3.5 w-3.5" /> Add tier
          </button>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Minimum charge (IDR)">
            <NumInput value={draft.minCharge} onChange={(n) => setDraft({ ...draft, minCharge: Number.isFinite(n) ? n : undefined })} disabled={!canEdit} placeholder="None" />
          </Field>
          <Field label="Notes">
            <input className="input" value={draft.notes ?? ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} disabled={!canEdit} />
          </Field>
        </div>
        <div className="mt-4 rounded-md border border-line bg-canvas p-3">
          <p className="label">Price check</p>
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            {unitQty !== 1 || svc?.pricingUnit === 'per_box' || svc?.pricingUnit === 'per_mt' ? (
              <span className="flex items-center gap-2">
                <NumInput value={qty} onChange={(n) => setQty(Number.isFinite(n) ? n : 0)} className="w-28" unit={draft.unitLabel} ariaLabel="Quantity" /> →
              </span>
            ) : (
              <span>1 {draft.unitLabel} →</span>
            )}
            <span>
              tier {tier?.min}
              {tier?.max ? `–${tier.max}` : '+'} at <b className="num">{fmtIDR(tier?.price)}</b> = <b className="num">{fmtIDR(amount)}</b> {draft.minCharge && amount === draft.minCharge ? '(minimum charge)' : ''} excl. VAT
            </span>
          </div>
          {svc?.pricingUnit === 'per_box' && <p className="mt-1 text-2xs text-ink-muted">Per-box pricing: the tier reached by the order’s box count applies to every box in the order.</p>}
        </div>
        {canEdit && (
          <div className="mt-4 flex gap-2">
            <button className="btn-primary" disabled={!dirty} onClick={() => ok(() => updateTariff(actor, draft), 'Tariff saved', 'New orders are priced with this tariff from now on.')}>
              Save tariff
            </button>
            <button className="btn-secondary" disabled={!dirty} onClick={() => setDraft(cur ? structuredClone(cur) : undefined)}>
              Discard changes
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------------- Equipment ---------------- */

function EquipmentTab() {
  const db = useDb();
  const now = useNow(60_000);
  const canEdit = useCan('equipment');
  const [q, setQ] = useState('');
  const [branch, setBranch] = useState('');
  const [due, setDue] = useState<'all' | 'soon' | 'expired'>('all');
  const [cal, setCal] = useState<Equipment | null>(null);
  const rows = Object.values(db.equipment)
    .filter((e) => !branch || e.branchId === branch)
    .filter((e) => !q || [e.tag, e.name, e.serial].some((s) => s.toLowerCase().includes(q.toLowerCase())))
    .filter((e) => {
      if (due === 'all') return true;
      if (!CALIBRATED_TYPES.includes(e.type)) return false;
      const d = (Date.parse(e.calibrationDue) - now) / DAY;
      return due === 'expired' ? d < 0 : d >= 0 && d < 30;
    })
    .sort((a, b) => a.tag.localeCompare(b.tag));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Tag, instrument, serial" className="w-full sm:w-64" />
        <select className="select w-auto" value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch">
          <option value="">All branches</option>
          {Object.values(db.branches).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {(['all', 'soon', 'expired'] as const).map((d) => (
          <button key={d} className={clsx('chip', due === d && 'chip-active')} onClick={() => setDue(d)}>
            {d === 'all' ? 'All' : d === 'soon' ? 'Due ≤ 30 days' : 'Expired'}
          </button>
        ))}
        {!canEdit && <SwitchRoleHint perm="equipment" />}
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Tag</th>
              <th>Instrument</th>
              <th>Branch</th>
              <th>Status</th>
              <th>Calibration</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const calibrated = CALIBRATED_TYPES.includes(e.type);
              const d = (Date.parse(e.calibrationDue) - now) / DAY;
              return (
                <tr key={e.id}>
                  <td className="num text-xs font-semibold">{e.tag}</td>
                  <td className="text-xs">
                    {e.name}
                    <span className="block text-2xs text-ink-muted">S/N {e.serial}</span>
                  </td>
                  <td className="text-xs">{db.branches[e.branchId]?.code}</td>
                  <td className="text-xs">
                    <Badge tone={e.status === 'available' ? 'teal' : e.status === 'in_use' ? 'ocean' : 'amber'}>{e.status.replace('_', ' ')}</Badge>
                    {e.assignedJobId && (
                      <Link to={`/cc/orders/${e.assignedJobId}`} className="num ml-1 text-2xs text-ocean hover:underline">
                        {e.assignedJobId}
                      </Link>
                    )}
                  </td>
                  <td className="text-xs">
                    {calibrated ? (
                      <>
                        <Badge tone={d < 0 ? 'red' : d < 30 ? 'amber' : 'green'}>{d < 0 ? 'Expired' : d < 30 ? `Due in ${Math.ceil(d)} d` : 'Valid'}</Badge>
                        <span className="ml-1 text-ink-muted">due {fmtDate(e.calibrationDue)}</span>
                      </>
                    ) : (
                      <span className="text-ink-muted">Not a calibrated instrument</span>
                    )}
                  </td>
                  <td className="text-right">
                    {calibrated && canEdit && (
                      <button className="btn-secondary btn-sm" onClick={() => setCal(e)}>
                        <Wrench className="h-3.5 w-3.5" /> Record calibration
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <CalibrationModal eq={cal} onClose={() => setCal(null)} />
    </div>
  );
}

function CalibrationModal({ eq, onClose }: { eq: Equipment | null; onClose: () => void }) {
  const db = useDb();
  const actor = useCCActor();
  const [certNo, setCertNo] = useState('');
  const [lab, setLab] = useState('KAN-accredited calibration laboratory (demo)');
  const [at, setAt] = useState(toLocalInput(nowMs()));
  const [dueAt, setDueAt] = useState(toLocalInput(nowMs() + 365 * DAY));
  const [result, setResult] = useState<'Pass' | 'Adjusted' | 'Fail'>('Pass');
  useEffect(() => {
    if (eq) {
      setCertNo(`CAL/${eq.tag}/${new Date(nowMs()).getUTCFullYear()}/${String(Math.floor(Math.random() * 900) + 100)}`);
      setAt(toLocalInput(nowMs()));
      setDueAt(toLocalInput(nowMs() + 365 * DAY));
      setResult('Pass');
    }
  }, [eq]);
  const history = useMemo(() => (eq ? Object.values(db.calibrations).filter((c) => c.equipmentId === eq.id).sort((a, b) => b.calibratedAt.localeCompare(a.calibratedAt)) : []), [db.calibrations, eq]);
  return (
    <Modal
      open={!!eq}
      onClose={onClose}
      title={eq ? `Record calibration · ${eq.tag}` : ''}
      subtitle={eq?.name}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => eq && ok(() => recordCalibration(actor, eq.id, { certificateNo: certNo, lab, calibratedAt: fromLocalInput(at), dueAt: fromLocalInput(dueAt), result }), result === 'Fail' ? 'Calibration failed – instrument moved to maintenance' : 'Calibration recorded', result === 'Fail' ? undefined : 'Dispatch can assign this instrument again.') && onClose()}>
            Save calibration
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Certificate no." required>
          <input className="input" value={certNo} onChange={(e) => setCertNo(e.target.value)} />
        </Field>
        <Field label="Result">
          <select className="select" value={result} onChange={(e) => setResult(e.target.value as typeof result)}>
            <option>Pass</option>
            <option>Adjusted</option>
            <option>Fail</option>
          </select>
        </Field>
        <Field label="Calibrated at">
          <input type="datetime-local" className="input" value={at} onChange={(e) => setAt(e.target.value)} />
        </Field>
        <Field label="Next due">
          <input type="datetime-local" className="input" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
        </Field>
        <Field label="Laboratory" className="sm:col-span-2">
          <input className="input" value={lab} onChange={(e) => setLab(e.target.value)} />
        </Field>
      </div>
      {history.length > 0 && (
        <div className="mt-4">
          <p className="label">History</p>
          <ul className="divide-y divide-line rounded-md border border-line text-xs">
            {history.map((c) => (
              <li key={c.id} className="flex justify-between gap-2 px-3 py-1.5">
                <span>
                  {fmtDate(c.calibratedAt)} · {c.certificateNo}
                </span>
                <Badge tone={c.result === 'Fail' ? 'red' : 'teal'}>{c.result}</Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- Surveyors ---------------- */

function Surveyors() {
  const db = useDb();
  const actor = useCCActor();
  const canEdit = useCan('dispatch');
  const now = nowMs();
  const list = Object.values(db.users)
    .filter((u) => u.role === 'surveyor')
    .sort((a, b) => (a.branchId ?? '').localeCompare(b.branchId ?? '') || a.name.localeCompare(b.name));
  return (
    <div className="card overflow-x-auto">
      {!canEdit && (
        <div className="border-b border-line p-3">
          <SwitchRoleHint perm="dispatch" />
        </div>
      )}
      <table className="table">
        <thead>
          <tr>
            <th>Surveyor</th>
            <th>Branch</th>
            <th>Competencies</th>
            <th>Certifications</th>
            <th>Availability</th>
          </tr>
        </thead>
        <tbody>
          {list.map((u) => (
            <tr key={u.id}>
              <td className="text-xs">
                <p className="font-medium text-ink">{u.name}</p>
                <p className="text-2xs text-ink-muted">
                  {u.title} · {u.yearsExperience ?? '—'} yrs · {u.shift}
                </p>
              </td>
              <td className="text-xs">{db.branches[u.branchId ?? '']?.name}</td>
              <td className="text-xs">
                <span className="inline-flex flex-wrap gap-1">
                  {u.competencies?.map((c) => (
                    <span key={c} className="rounded bg-navy-50 px-1.5 py-0.5 font-mono text-2xs font-semibold text-navy-600">
                      {c}
                    </span>
                  ))}
                </span>
              </td>
              <td className="text-xs">
                {u.certifications?.map((c) => {
                  const d = (Date.parse(c.expiresAt) - now) / DAY;
                  return (
                    <p key={c.id} className="flex items-center gap-1">
                      <Badge tone={d < 0 ? 'red' : d < 60 ? 'amber' : 'green'}>{d < 0 ? 'Expired' : d < 60 ? `${Math.ceil(d)} d` : 'Valid'}</Badge>
                      <span className="truncate">{c.name}</span>
                    </p>
                  );
                })}
              </td>
              <td className="text-xs">
                <select className="select w-auto py-1 text-xs" value={u.availability} disabled={!canEdit} onChange={(e) => ok(() => setSurveyorAvailability(actor, u.id, e.target.value as User['availability']), `${u.name}: availability updated`)} aria-label={`Availability of ${u.name}`}>
                  <option value="on_duty">On duty</option>
                  <option value="off_shift">Off shift</option>
                  <option value="leave">On leave</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Customers ---------------- */

function Customers() {
  const db = useDb();
  const jobsBy = useMemo(() => {
    const m: Record<string, number> = {};
    for (const j of Object.values(db.jobs)) m[j.customerId] = (m[j.customerId] ?? 0) + 1;
    return m;
  }, [db.jobs]);
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            <th>Customer</th>
            <th>Segment</th>
            <th>Account</th>
            <th>Terms</th>
            <th>Technical PIC</th>
            <th>SIM portal</th>
            <th className="text-right">Jobs</th>
          </tr>
        </thead>
        <tbody>
          {Object.values(db.customers).map((c) => (
            <tr key={c.id}>
              <td className="text-xs">
                <p className="font-medium text-ink">{c.name}</p>
                <p className="text-2xs text-ink-muted">
                  {c.city} · NPWP {c.npwp} (demo)
                </p>
              </td>
              <td className="text-xs">
                {c.segment}
                <span className="block text-2xs text-ink-muted">{c.industry}</span>
              </td>
              <td className="text-xs">
                <Badge tone={c.accountTier === 'Key Account' ? 'navy' : c.accountTier === 'Corporate' ? 'ocean' : 'gray'}>{c.accountTier}</Badge>
                {c.contractRef && <span className="block text-2xs text-ink-muted">{c.contractRef}</span>}
              </td>
              <td className="num text-xs">{c.paymentTermsDays} days</td>
              <td className="text-xs">{db.users[c.technicalPicId]?.name}</td>
              <td className="text-xs">{c.portalEnabled ? <Badge tone="teal">Enabled</Badge> : <Badge>Not enabled</Badge>}</td>
              <td className="num text-right text-xs">{jobsBy[c.id] ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------- Demo data ---------------- */

function DemoData() {
  const db = useDb();
  const counts = [
    ['Jobs', Object.keys(db.jobs).length],
    ['Evidence items', Object.keys(db.evidence).length],
    ['Invoices', Object.keys(db.invoices).length],
    ['Audit-trail entries', Object.keys(db.activity).length],
    ['Integration messages', Object.keys(db.integrations).length],
  ] as const;
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marine-one-demo-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success('Demo data exported', 'JSON snapshot of all collections (photos are stored separately and not included).');
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Demo dataset" subtitle="Stored locally in this browser (IndexedDB)">
        <KV
          items={[
            ['Storage', 'IndexedDB “marine-one-demo” – persists across refresh; synchronised between open tabs'],
            ['Seeded', fmtDateTime(db.meta.seededAt)],
            ['Starting point', db.meta.demoMode === 'presubmitted' ? `Featured order ${db.meta.trackedJobId} pre-submitted` : 'Clean start (submit the featured order from SIM)'],
            ['Demo clock', 'Anchored to Monday 13 Dec 2027 (WIB) with the real time of day'],
            ...counts.map(([k, v]) => [k, fmtNum(v)] as [string, string]),
          ]}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <ResetDemoButton />
          <button className="btn btn-secondary" onClick={exportJson}>
            <Download className="h-3.5 w-3.5" /> Export data (JSON)
          </button>
          <Link to="/demo" className="btn btn-ghost">
            Open demo guide
          </Link>
        </div>
      </Card>
      <Card title="What is simulated" subtitle="Disclosed on every relevant screen">
        <ul className="space-y-2 text-[13px] text-ink-soft">
          <li className="flex gap-2">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-ocean" /> eProject, SIMLAB, e-Certificate, ERP Pranata and the AIS feed are simulated in the browser – no connection to SUCOFINDO production systems.
          </li>
          <li className="flex gap-2">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-ocean" /> Draft-survey hydrostatics are a simulated model; the calculation follows a simplified UN/ECE sequence and is not a certified method.
          </li>
          <li className="flex gap-2">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-ocean" /> GPS falls back to a clearly labelled simulated position when the device is not at the site; AI draft reading is a labelled simulation.
          </li>
          <li className="flex gap-2">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-ocean" /> Emergency SOS never sends a real message; virtual-account numbers are marked “DEMO – DO NOT PAY”.
          </li>
          <li className="flex gap-2">
            <Database className="mt-0.5 h-4 w-4 shrink-0 text-ocean" /> Customers, vessels, IMO/MMSI numbers, tariffs and people are fictitious demo records.
          </li>
        </ul>
      </Card>
    </div>
  );
}
