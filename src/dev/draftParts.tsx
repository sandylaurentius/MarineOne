/**
 * Draft survey UI building blocks shared by the job screen and the standalone calculator.
 * All hydrostatic values come from the SIMULATED demo table (lib/hydrostatics).
 */
import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { AlertTriangle, BrainCircuit, ChevronDown, ChevronUp, CircleAlert, ScanLine, Table2 } from 'lucide-react';
import type { Deductibles, DraftReadings, DraftStage, DraftSurveyData, Evidence, Vessel } from '@/data/types';
import { computeStage, summarizeSurvey, sumDeductibles, type StageResult } from '@/lib/draftSurvey';
import { hydroTable } from '@/lib/hydrostatics';
import { solveReadings } from '@/data/seed/drafts';
import { illustrationDataUrl } from '@/data/seed/images';
import { fmtDateTime, fmtNum, fromLocalInput, toLocalInput } from '@/lib/format';
import { nowIso } from '@/lib/clock';
import { Badge, Callout, SimTag, Spinner } from '@/ui/kit';
import { Modal } from '@/ui/Modal';
import { NumInput } from '@/ui/NumInput';

export const STAGE_LABEL: Record<DraftStage['stage'], string> = { initial: 'Initial', intermediate: 'Intermediate', final: 'Final' };
export const STAGE_ORDER: DraftStage['stage'][] = ['initial', 'intermediate', 'final'];
const ROWS: { label: string; p: keyof DraftReadings; s: keyof DraftReadings }[] = [
  { label: 'Forward', p: 'fwdP', s: 'fwdS' },
  { label: 'Midship', p: 'midP', s: 'midS' },
  { label: 'Aft', p: 'aftP', s: 'aftS' },
];
const DED: { key: keyof Deductibles; label: string }[] = [
  { key: 'ballast', label: 'Ballast water' },
  { key: 'freshWater', label: 'Fresh water' },
  { key: 'fuelOil', label: 'Fuel oil' },
  { key: 'dieselOil', label: 'Diesel / gas oil' },
  { key: 'lubOil', label: 'Lubricating oil' },
  { key: 'others', label: 'Others' },
];
const f = (n: number | undefined, dp = 3) => (n === undefined || !Number.isFinite(n) ? '—' : fmtNum(n, dp));

export function HydroDisclaimer({ compact }: { compact?: boolean }) {
  return (
    <Callout tone="sim" title={compact ? undefined : 'Simulated hydrostatic data'}>
      {compact ? 'Hydrostatics: SIMULATED demo table – not vessel data.' : 'Displacement, TPC, LCF and MTC come from a generated demo table, not the vessel’s approved hydrostatic booklet. The calculation sequence follows the UN/ECE draught-survey method in simplified form (no keel, list or squat corrections). Results are for demonstration only and are not certified.'}
    </Callout>
  );
}

export function StageEditor({ stage, onChange, editable, onAi }: { stage: DraftStage; onChange: (s: DraftStage) => void; editable: boolean; onAi?: () => void }) {
  const set = (k: keyof DraftReadings, v: number) => onChange({ ...stage, readings: { ...stage.readings, [k]: v }, aiAssisted: stage.aiAssisted });
  const mean = (a: number, b: number) => (Number.isFinite(a) && Number.isFinite(b) ? ((a + b) / 2).toFixed(3) : '—');
  return (
    <div className="space-y-4">
      <section className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="card-title">Observed drafts (m)</h3>
          <div className="flex items-center gap-2">
            {stage.aiAssisted && (
              <Badge tone="violet">
                <BrainCircuit className="h-3 w-3" /> AI-assisted (simulated)
              </Badge>
            )}
            {editable && onAi && (
              <button className="btn-secondary btn-sm" onClick={onAi}>
                <ScanLine className="h-3.5 w-3.5" /> Read from photo
              </button>
            )}
          </div>
        </div>
        <div className="grid grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)_56px] items-center gap-x-2 gap-y-2 text-xs">
          <span />
          <span className="text-center font-semibold text-ink-muted">Port</span>
          <span className="text-center font-semibold text-ink-muted">Starboard</span>
          <span className="text-center font-semibold text-ink-muted">Mean</span>
          {ROWS.map((r) => (
            <div key={r.label} className="contents">
              <span className="font-medium text-ink">{r.label}</span>
              <NumInput ariaLabel={`${r.label} port`} value={stage.readings[r.p]} onChange={(v) => set(r.p, v)} disabled={!editable} placeholder="0.00" />
              <NumInput ariaLabel={`${r.label} starboard`} value={stage.readings[r.s]} onChange={(v) => set(r.s, v)} disabled={!editable} placeholder="0.00" />
              <span className="num text-center text-ink-soft">{mean(stage.readings[r.p], stage.readings[r.s])}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="card p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="label">Dock water density</span>
            <NumInput value={stage.density} onChange={(v) => onChange({ ...stage, density: v })} disabled={!editable} unit="t/m³" placeholder="1.0185" />
            <span className="field-hint">Hydrometer, corrected – typically 1.000–1.025</span>
          </label>
          <label className="block">
            <span className="label">Observed at</span>
            <input type="datetime-local" className="input" disabled={!editable} value={toLocalInput(stage.at)} onChange={(e) => e.target.value && onChange({ ...stage, at: fromLocalInput(e.target.value) })} />
          </label>
        </div>
      </section>
      <section className="card p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="card-title">Deductibles (t)</h3>
          <span className="num text-xs font-semibold text-navy">Total {fmtNum(sumDeductibles(stage.deductibles), 1)} t</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {DED.map((d) => (
            <label key={d.key} className="block">
              <span className="label">{d.label}</span>
              <NumInput value={stage.deductibles[d.key]} onChange={(v) => onChange({ ...stage, deductibles: { ...stage.deductibles, [d.key]: v } })} disabled={!editable} unit="t" min={0} />
            </label>
          ))}
        </div>
        <p className="mt-2 text-2xs text-ink-muted">From tank soundings with the ship’s officer (ballast, FW, bunkers).</p>
      </section>
    </div>
  );
}

export function StageResultView({ res, stage }: { res: StageResult; stage: DraftStage['stage'] }) {
  const [open, setOpen] = useState(false);
  const fig: [string, string, string?][] = [
    ['Quarter mean draft', `${f(res.mmm)} m`, '(F + 6M + A) / 8'],
    ['True trim', `${f(res.trueTrim)} m`, res.trueTrim >= 0 ? 'by the stern' : 'by the head'],
    ['Deflection', `${f(res.deflection)} m`, res.deflectionKind],
    ['Displacement (table)', `${f(res.hydro.displacement, 1)} t`, 'SIMULATED table, ρ 1.025'],
    ['Trim corrections', `${f(res.ftc + res.stc, 1)} t`, `FTC ${f(res.ftc, 1)} · STC ${f(res.stc, 1)}`],
    ['Density correction', `${f(res.densityCorrection, 1)} t`],
    ['Net displacement', `${f(res.netDisplacement, 1)} t`, 'after deductibles'],
    [stage === 'initial' ? 'Ship’s constant' : 'Net − lightship', `${f(res.constant, 1)} t`],
  ];
  return (
    <section className="card">
      <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h3 className="card-title">{STAGE_LABEL[stage]} – calculation</h3>
        {res.ok ? <Badge tone="teal">Calculated</Badge> : <Badge tone="amber">Incomplete</Badge>}
      </header>
      <div className="p-4">
        {res.errors.length > 0 && (
          <ul className="mb-3 space-y-1 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {res.errors.map((e) => (
              <li key={e} className="flex gap-1.5">
                <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {e}
              </li>
            ))}
          </ul>
        )}
        {res.warnings.length > 0 && (
          <ul className="mb-3 space-y-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {res.warnings.map((e) => (
              <li key={e} className="flex gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {e}
              </li>
            ))}
          </ul>
        )}
        {res.ok ? (
          <div className="grid grid-cols-2 gap-2">
            {fig.map(([k, v, s]) => (
              <div key={k} className={clsx('rounded-md border px-3 py-2', k === 'Net displacement' ? 'border-navy-100 bg-navy-50' : 'border-line')}>
                <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">{k}</p>
                <p className="num font-heading text-[15px] font-semibold text-navy">{v}</p>
                {s && <p className="text-2xs text-ink-muted">{s}</p>}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-ink-muted">Enter all six draft readings and the dock water density to calculate.</p>
        )}
        {res.ok && (
          <button className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-ocean" onClick={() => setOpen((o) => !o)}>
            {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />} {open ? 'Hide' : 'Show'} full calculation ({res.steps.length} steps)
          </button>
        )}
      </div>
      {open && res.ok && (
        <div className="overflow-x-auto border-t border-line">
          <table className="table text-xs">
            <thead>
              <tr>
                <th>Step</th>
                <th>Formula</th>
                <th className="text-right">Value</th>
              </tr>
            </thead>
            <tbody>
              {res.steps.map((s) => (
                <tr key={s.key}>
                  <td>{s.label}</td>
                  <td className="font-mono text-[10.5px] text-ink-muted">{s.formula}</td>
                  <td className="num whitespace-nowrap text-right">
                    {fmtNum(s.value, s.dp)} {s.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="px-4 py-2 text-2xs text-ink-muted">
            Table interpolation between {f(res.hydro.lower.draft, 2)} m and {f(res.hydro.upper.draft, 2)} m (simulated hydrostatic rows).
          </p>
        </div>
      )}
    </section>
  );
}

export function SurveySummary({ vessel, data, historyConstants, onBl, onOperation, editable }: { vessel: Vessel; data: DraftSurveyData; historyConstants?: number[]; onBl?: (n: number) => void; onOperation?: (o: DraftSurveyData['operation']) => void; editable?: boolean }) {
  const sum = useMemo(() => summarizeSurvey(vessel, data.stages, data.operation, data.blQuantity), [vessel, data]);
  const avgConst = historyConstants && historyConstants.length ? historyConstants.reduce((a, b) => a + b, 0) / historyConstants.length : undefined;
  const constDiff = sum.initial?.ok && avgConst !== undefined ? sum.initial.constant - avgConst : undefined;
  return (
    <section className="card">
      <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h3 className="card-title">Survey result</h3>
        <SimTag>Simulated hydrostatics</SimTag>
      </header>
      <div className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">Operation</span>
            <select className="select" disabled={!editable} value={data.operation} onChange={(e) => onOperation?.(e.target.value as DraftSurveyData['operation'])}>
              <option value="loading">Loading</option>
              <option value="discharging">Discharging</option>
            </select>
          </label>
          <label className="block">
            <span className="label">B/L / shore figure</span>
            <NumInput value={data.blQuantity} onChange={(v) => onBl?.(v)} disabled={!editable} unit="MT" />
          </label>
        </div>
        <table className="table text-[13px]">
          <thead>
            <tr>
              <th>Stage</th>
              <th className="text-right">Net displacement</th>
              <th className="text-right">Δ vs initial</th>
            </tr>
          </thead>
          <tbody>
            {STAGE_ORDER.map((k) => {
              const r = sum[k];
              if (!data.stages.some((s) => s.stage === k)) return null;
              const delta = r?.ok && sum.initial?.ok && k !== 'initial' ? (data.operation === 'loading' ? 1 : -1) * (r.netDisplacement - sum.initial.netDisplacement) : undefined;
              return (
                <tr key={k}>
                  <td>{STAGE_LABEL[k]}</td>
                  <td className="num text-right">{r?.ok ? `${fmtNum(r.netDisplacement, 1)} t` : <span className="text-amber-700">incomplete</span>}</td>
                  <td className="num text-right">{delta !== undefined ? `${fmtNum(delta, 1)} t` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className={clsx('rounded-md border px-4 py-3', sum.cargo !== undefined ? 'border-teal-200 bg-teal-50' : 'border-line bg-canvas')}>
          <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Cargo quantity by draft survey</p>
          <p className="num font-heading text-2xl font-semibold text-navy">{sum.cargo !== undefined ? `${fmtNum(sum.cargo, 0)} MT` : '—'}</p>
          {sum.blDifference !== undefined && (
            <p className={clsx('num text-xs', Math.abs(sum.blDifferencePct ?? 0) > 0.5 ? 'font-semibold text-red-700' : 'text-ink-soft')}>
              vs B/L {fmtNum(data.blQuantity, 0)} MT: {sum.blDifference >= 0 ? '+' : ''}
              {fmtNum(sum.blDifference, 0)} MT ({sum.blDifferencePct?.toFixed(2)}%)
            </p>
          )}
          {sum.cargo === undefined && <p className="text-xs text-ink-muted">Requires valid initial and final stages.</p>}
          {sum.intermediateCargo !== undefined && <p className="num text-xs text-ink-soft">Intermediate: {fmtNum(sum.intermediateCargo, 0)} MT loaded/discharged</p>}
        </div>
        {constDiff !== undefined && (
          <p className={clsx('text-xs', Math.abs(constDiff) > 150 ? 'font-medium text-amber-800' : 'text-ink-soft')}>
            Constant {fmtNum(sum.initial!.constant, 0)} t vs vessel history average {fmtNum(avgConst, 0)} t ({constDiff >= 0 ? '+' : ''}
            {fmtNum(constDiff, 0)} t){Math.abs(constDiff) > 150 ? ' – check deductibles and soundings' : ' – consistent'}
          </p>
        )}
        {sum.warnings.map((w) => (
          <p key={w} className="flex gap-1.5 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
          </p>
        ))}
      </div>
    </section>
  );
}

export function HydroTableButton({ vessel }: { vessel: Vessel }) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => (open ? hydroTable(vessel) : []), [open, vessel]);
  return (
    <>
      <button className="btn-ghost btn-sm" onClick={() => setOpen(true)}>
        <Table2 className="h-3.5 w-3.5" /> Hydrostatic table
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Hydrostatic table – ${vessel.name}`} subtitle="SIMULATED demo values – not the vessel’s approved booklet" size="lg">
        <div className="max-h-[60vh] overflow-y-auto">
          <table className="table text-xs">
            <thead className="sticky top-0 bg-white">
              <tr>
                <th className="text-right">Draft (m)</th>
                <th className="text-right">Displacement (t)</th>
                <th className="text-right">TPC (t/cm)</th>
                <th className="text-right">LCF (m)</th>
                <th className="text-right">MTC (t·m/cm)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.draft}>
                  <td className="num text-right">{r.draft.toFixed(2)}</td>
                  <td className="num text-right">{fmtNum(r.displacement)}</td>
                  <td className="num text-right">{r.tpc.toFixed(2)}</td>
                  <td className="num text-right">{r.lcf.toFixed(3)}</td>
                  <td className="num text-right">{r.mtc.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-2xs text-ink-muted">
          LBP {vessel.lbp} m · beam {vessel.beam} m · summer draft {vessel.summerDraft} m · lightship {fmtNum(vessel.lightship)} t · draft marks F {vessel.draftMarks?.fwdFromFP ?? 0} m / A {vessel.draftMarks?.aftFromAP ?? 0} m / M {vessel.draftMarks?.midFromMid ?? 0} m from perpendiculars
        </p>
      </Modal>
    </>
  );
}

/* ---------------- Simulated AI draft reading ---------------- */

function aiSuggest(vessel: Vessel, data: DraftSurveyData, stageKey: DraftStage['stage']): { readings: DraftReadings; confidence: Record<keyof DraftReadings, number> } {
  const st = data.stages.find((s) => s.stage === stageKey);
  const density = st && Number.isFinite(st.density) ? st.density : 1.0185;
  const ded = st?.deductibles ?? { ballast: 0, freshWater: 0, fuelOil: 0, dieselOil: 0, lubOil: 0, others: 0 };
  const init = data.stages.find((s) => s.stage === 'initial');
  const initRes = init && stageKey !== 'initial' ? computeStage(vessel, init) : undefined;
  const initialNet = initRes?.ok ? initRes.netDisplacement : vessel.lightship + 300;
  const sign = data.operation === 'loading' ? 1 : -1;
  const cargo = data.blQuantity && data.blQuantity > 0 ? data.blQuantity : vessel.dwt * 0.85;
  // Simulated reading error: the resulting quantity differs from the B/L by 0.06–0.28 % (either sign), as real surveys do.
  const noise = 1 + (Math.random() < 0.5 ? -1 : 1) * (0.0006 + Math.random() * 0.0022);
  const target = stageKey === 'initial' ? vessel.lightship + 280 + Math.random() * 60 : stageKey === 'final' ? initialNet + sign * cargo * noise : initialNet + sign * cargo * 0.5 * noise;
  const trim = stageKey === 'initial' ? 2.1 : stageKey === 'final' ? 0.25 : 1.1;
  const j = () => Math.round((Math.random() - 0.5) * 2) / 100;
  let readings = solveReadings(vessel, Math.max(vessel.lightship * 0.9, target), ded, density, trim, 0.02, [j(), j(), j()]);
  readings = Object.fromEntries(Object.entries(readings).map(([k, v]) => [k, Math.max(0.5, Math.min(vessel.summerDraft + 0.4, v))])) as unknown as DraftReadings;
  const conf = () => Math.round((0.86 + Math.random() * 0.11) * 100) / 100;
  return { readings, confidence: { fwdP: conf(), fwdS: conf(), midP: conf(), midS: conf(), aftP: conf(), aftS: conf() } };
}

export function AiDraftReader({ open, onClose, vessel, data, stageKey, photos, jobId, onApply }: { open: boolean; onClose: () => void; vessel: Vessel; data: DraftSurveyData; stageKey: DraftStage['stage']; photos: Evidence[]; jobId?: string; onApply: (r: DraftReadings) => void }) {
  const [pick, setPick] = useState<string>('sample');
  const [phase, setPhase] = useState<'select' | 'analysing' | 'result'>('select');
  const [result, setResult] = useState<ReturnType<typeof aiSuggest>>();
  const sample = useMemo(() => illustrationDataUrl({ category: 'draft_mark', draftLevel: 0.45, draftLabel: 'Draft marks – sample' }, { jobId: jobId ?? 'CALCULATOR', time: fmtDateTime(nowIso()), coords: 'n/a', label: 'Sample draft-mark image' }), [jobId]);
  const reset = () => {
    setPhase('select');
    setResult(undefined);
  };
  const analyse = () => {
    setPhase('analysing');
    window.setTimeout(() => {
      setResult(aiSuggest(vessel, data, stageKey));
      setPhase('result');
    }, 1400);
  };
  const close = () => {
    reset();
    onClose();
  };
  return (
    <Modal open={open} onClose={close} title="AI draft reading" subtitle={`${STAGE_LABEL[stageKey]} stage · ${vessel.name}`} size="lg">
      <Callout tone="sim" icon={<BrainCircuit />} title="Simulated AI feature">
        No image recognition runs in this demo. The suggested readings are generated to illustrate the workflow and must be checked by the surveyor against the physical draft marks before use.
      </Callout>
      {phase === 'select' && (
        <div className="mt-3">
          <p className="label">Photo to analyse</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((p) => (
              <button key={p.id} onClick={() => setPick(p.id)} className={clsx('overflow-hidden rounded-md border-2', pick === p.id ? 'border-ocean' : 'border-transparent')}>
                <img src={p.thumb} alt={p.object} className="aspect-[4/3] w-full object-cover" />
                <span className="block truncate px-1 py-0.5 text-2xs">{p.object}</span>
              </button>
            ))}
            <button onClick={() => setPick('sample')} className={clsx('overflow-hidden rounded-md border-2', pick === 'sample' ? 'border-ocean' : 'border-transparent')}>
              <img src={sample} alt="Sample draft marks" className="aspect-[4/3] w-full object-cover" />
              <span className="block truncate px-1 py-0.5 text-2xs">Sample image</span>
            </button>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn-secondary" onClick={close}>
              Cancel
            </button>
            <button className="btn-primary" onClick={analyse}>
              <ScanLine className="h-4 w-4" /> Analyse
            </button>
          </div>
        </div>
      )}
      {phase === 'analysing' && (
        <div className="flex flex-col items-center gap-2 py-10 text-sm text-ink-muted">
          <Spinner className="h-6 w-6 text-ocean" />
          Detecting draft marks and waterline (simulated)…
        </div>
      )}
      {phase === 'result' && result && (
        <div className="mt-3">
          <table className="table text-[13px]">
            <thead>
              <tr>
                <th>Position</th>
                <th className="text-right">Port</th>
                <th className="text-right">Starboard</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td className="num text-right">
                    {result.readings[r.p].toFixed(2)} m <span className="text-2xs text-ink-muted">({Math.round(result.confidence[r.p] * 100)}%)</span>
                  </td>
                  <td className="num text-right">
                    {result.readings[r.s].toFixed(2)} m <span className="text-2xs text-ink-muted">({Math.round(result.confidence[r.s] * 100)}%)</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-2xs text-ink-muted">Percentages are simulated confidence scores. Readings below 90% should be re-read manually.</p>
          <div className="mt-4 flex justify-end gap-2">
            <button className="btn-secondary" onClick={reset}>
              Back
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                onApply(result.readings);
                close();
              }}
            >
              Apply & verify manually
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
