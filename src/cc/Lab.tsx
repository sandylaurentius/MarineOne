import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { CheckCircle2, Download, FlaskConical, PackageCheck, Play, ShieldCheck, Stamp, TestTube2, Truck } from 'lucide-react';
import type { LabSample } from '@/data/types';
import { useDb, useMediaQuery } from '@/ui/hooks';
import { Badge, Callout, Card, EmptyState, KV, PageHeader, SearchInput, SimTag, Stat, StatusBadge } from '@/ui/kit';
import { NumInput } from '@/ui/NumInput';
import { ok } from '@/ui/toast';
import { adbToAr, COAL_PARAMS, LAB_STATUS_LABEL, labEnterResults, labIssueCoa, labReceive, labSetStatus, labVerify, MINERAL_PARAMS, specCheck } from '@/api/lab';
import { summarizeSurvey } from '@/lib/draftSurvey';
import { fmtDateTime, fmtNum, fmtRelative } from '@/lib/format';
import { downloadDoc } from '@/pdf';
import { useCan, useCCActor, SwitchRoleHint } from './common';

const GROUPS: { key: string; label: string; statuses: LabSample['status'][] }[] = [
  { key: 'open', label: 'Open', statuses: ['in_transit', 'received', 'preparation', 'testing', 'results_entered', 'verified'] },
  { key: 'transit', label: 'In transit', statuses: ['in_transit'] },
  { key: 'testing', label: 'In analysis', statuses: ['received', 'preparation', 'testing'] },
  { key: 'verify', label: 'To verify', statuses: ['results_entered'] },
  { key: 'coa', label: 'COA to issue', statuses: ['verified'] },
  { key: 'done', label: 'COA issued', statuses: ['coa_issued'] },
];
const FLOW: LabSample['status'][] = ['in_transit', 'received', 'preparation', 'testing', 'results_entered', 'verified', 'coa_issued'];

export default function Lab() {
  const db = useDb();
  const [sp, setSp] = useSearchParams();
  const wide = useMediaQuery('(min-width: 1100px)');
  const [q, setQ] = useState('');
  const group = sp.get('status') ?? 'open';
  const samples = Object.values(db.labSamples).sort((a, b) => FLOW.indexOf(a.status) - FLOW.indexOf(b.status) || b.updatedAt.localeCompare(a.updatedAt));
  const g = GROUPS.find((x) => x.key === group) ?? GROUPS[0];
  const rows = samples.filter((s) => g.statuses.includes(s.status)).filter((s) => !q || [s.sampleNo, s.jobId, s.description, s.simlabRef].some((t) => t.toLowerCase().includes(q.toLowerCase())));
  const jobParam = sp.get('job');
  const selId = sp.get('sample') ?? (jobParam ? samples.find((s) => s.jobId === jobParam)?.id : undefined) ?? (wide ? rows[0]?.id : undefined);
  const sel = selId ? db.labSamples[selId] : undefined;
  const pick = (id: string) => {
    const n = new URLSearchParams(sp);
    n.set('sample', id);
    n.delete('job');
    setSp(n, { replace: true });
  };

  return (
    <div>
      <PageHeader
        eyebrow="A7 · Laboratory"
        title="Laboratory · SIMLAB"
        subtitle="Sample custody, analysis, four-eyes verification and Certificate of Analysis – quality results join the draft-survey quantity under the same Job ID."
        actions={<SimTag title="SIMLAB is simulated: sample registration and COA events are recorded locally, not sent to the real SIMLAB.">SIMLAB simulated</SimTag>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="In transit" value={samples.filter((s) => s.status === 'in_transit').length} icon={<Truck />} />
        <Stat label="In analysis" value={samples.filter((s) => ['received', 'preparation', 'testing'].includes(s.status)).length} icon={<TestTube2 />} tone="ocean" />
        <Stat label="Awaiting verification / COA" value={samples.filter((s) => ['results_entered', 'verified'].includes(s.status)).length} icon={<ShieldCheck />} tone="amber" />
        <Stat label="COA issued" value={samples.filter((s) => s.status === 'coa_issued').length} icon={<Stamp />} tone="teal" />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {GROUPS.map((x) => (
            <button key={x.key} className={clsx('chip shrink-0', group === x.key && 'chip-active')} onClick={() => setSp(x.key === 'open' ? {} : { status: x.key })}>
              {x.label} <span className="num text-2xs opacity-70">{samples.filter((s) => x.statuses.includes(s.status)).length}</span>
            </button>
          ))}
        </div>
        <SearchInput value={q} onChange={setQ} placeholder="Sample no., Job ID, SIMLAB ref" className="w-full sm:ml-auto sm:w-64" />
      </div>
      <div className={clsx('grid gap-4', wide && 'grid-cols-[380px_minmax(0,1fr)]')}>
        {(wide || !sel) && (
          <div className="card max-h-[calc(100vh-260px)] overflow-y-auto">
            {rows.length === 0 ? (
              <EmptyState icon={<FlaskConical />} title="No samples in this queue" />
            ) : (
              <ul className="divide-y divide-line">
                {rows.map((s) => (
                  <li key={s.id}>
                    <button className={clsx('w-full px-4 py-3 text-left', sel?.id === s.id ? 'bg-ocean-50' : 'hover:bg-canvas')} onClick={() => pick(s.id)}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="num text-xs font-semibold text-ocean">{s.sampleNo}</span>
                        <SampleBadge s={s} />
                      </div>
                      <p className="mt-0.5 truncate text-[13px] text-ink">{s.description}</p>
                      <p className="text-2xs text-ink-muted">
                        <span className="num">{s.jobId}</span> · {s.lab} · updated {fmtRelative(s.updatedAt)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {sel ? <SampleDetail key={sel.id} s={sel} onBack={!wide ? () => setSp({}) : undefined} /> : wide && <Card><EmptyState title="Select a sample" /></Card>}
      </div>
    </div>
  );
}

function SampleBadge({ s }: { s: LabSample }) {
  const tone = s.status === 'coa_issued' ? 'teal' : s.status === 'verified' || s.status === 'results_entered' ? 'amber' : s.status === 'in_transit' ? 'gray' : 'ocean';
  return <Badge tone={tone}>{LAB_STATUS_LABEL[s.status]}</Badge>;
}

function SampleDetail({ s, onBack }: { s: LabSample; onBack?: () => void }) {
  const db = useDb();
  const actor = useCCActor();
  const canLab = useCan('lab');
  const job = db.jobs[s.jobId];
  const res = Object.values(db.labResults).find((r) => r.sampleId === s.id);
  const params = s.type === 'mineral' ? MINERAL_PARAMS : COAL_PARAMS;
  const editable = ['received', 'preparation', 'testing', 'results_entered'].includes(s.status);
  const [vals, setVals] = useState<Record<string, number>>(() => ({ ...(res?.values ?? {}) }));
  useEffect(() => setVals({ ...(res?.values ?? {}) }), [res?.id, res?.enteredAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const derived = useMemo(() => {
    if (s.type === 'mineral') return vals;
    const v = { ...vals };
    if ([v.IM, v.Ash, v.VM].every(Number.isFinite)) v.FC = Math.round((100 - v.IM - v.Ash - v.VM) * 100) / 100;
    if ([v['GCV (adb)'], v.TM, v.IM].every(Number.isFinite)) v['GCV (gar)'] = Math.round(adbToAr(v['GCV (adb)'], v.TM, v.IM));
    return v;
  }, [vals, s.type]);
  const checks = specCheck(s, derived);
  const fails = checks.filter((c) => !c.ok);

  // Quantity from the draft survey (same Job ID)
  const insp = job ? db.inspections[job.id] : undefined;
  const vessel = job ? db.vessels[job.vesselId] : undefined;
  const ds = insp?.draftSurvey;
  const sum = ds && vessel?.hydro ? summarizeSurvey(vessel as Parameters<typeof summarizeSurvey>[0], ds.stages, ds.operation, ds.blQuantity) : undefined;
  const qty = sum?.cargo ?? job?.cargo.quantity;
  const qtySource = sum?.cargo !== undefined ? 'Draft survey (DEV)' : job?.cargo.quantity ? 'Declared / B/L quantity' : undefined;
  const coaRep = job ? db.reports[`RPT-${job.id}-COA`] : undefined;

  const step = FLOW.indexOf(s.status);
  return (
    <div className="space-y-4">
      <Card
        title={
          <span className="flex flex-wrap items-center gap-2">
            {onBack && (
              <button className="text-xs font-medium text-ink-muted" onClick={onBack}>
                ← Queue
              </button>
            )}
            <span className="num">{s.sampleNo}</span>
            <SampleBadge s={s} />
          </span>
        }
        subtitle={`${s.simlabRef} · ${s.lab}`}
        actions={
          job && (
            <Link to={`/cc/orders/${job.id}`} className="num text-xs font-semibold text-ocean hover:underline">
              {job.id}
            </Link>
          )
        }
      >
        <ol className="mb-4 grid grid-cols-7 gap-1">
          {FLOW.map((f, i) => (
            <li key={f} className="min-w-0">
              <div className={clsx('h-1.5 rounded-full', i <= step ? (i === step ? 'bg-ocean' : 'bg-teal-500') : 'bg-slate-200')} />
              <p className={clsx('mt-1 truncate text-[10px]', i === step ? 'font-semibold text-ink' : 'text-ink-muted')}>{LAB_STATUS_LABEL[f]}</p>
            </li>
          ))}
        </ol>
        <div className="grid gap-4 lg:grid-cols-2">
          <KV
            items={[
              ['Sample', s.description],
              ['Type', s.type === 'mineral' ? 'Mineral (nickel ore)' : s.type === 'coal' ? 'Coal' : 'LPG'],
              ['Seal no.', s.sealNo],
              ['Mass', s.massKg ? `${fmtNum(s.massKg)} kg` : '—'],
              ['Collected', `${fmtDateTime(s.collectedAt)} · ${db.users[s.collectedBy]?.name ?? '—'}`],
              ['Received', s.receivedAt ? fmtDateTime(s.receivedAt) : '—'],
            ]}
          />
          <div className="space-y-2">
            {job && (
              <div className="rounded-md border border-line p-3">
                <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Job</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="font-medium text-ink">{db.vessels[job.vesselId]?.name}</span> <StatusBadge status={job.status} />
                </p>
                <p className="text-xs text-ink-muted">
                  {db.customers[job.customerId]?.name} · {job.cargo.description}
                </p>
              </div>
            )}
            <div className="rounded-md border border-line p-3">
              <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Contract specification</p>
              <p className="mt-0.5 text-xs text-ink">
                {Object.entries(s.spec)
                  .map(([k, l]) => `${k} ${l.min !== undefined ? `≥ ${l.min}` : ''}${l.min !== undefined && l.max !== undefined ? ' / ' : ''}${l.max !== undefined ? `≤ ${l.max}` : ''}`)
                  .join(' · ') || '—'}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {!canLab && <SwitchRoleHint perm="lab" />}
          {canLab && s.status === 'in_transit' && (
            <button className="btn-primary btn-sm" onClick={() => ok(() => labReceive(actor, s.id), 'Sample received', `${s.sampleNo} · seal ${s.sealNo} checked intact`)}>
              <PackageCheck className="h-4 w-4" /> Receive sample (seal intact)
            </button>
          )}
          {canLab && s.status === 'received' && (
            <button className="btn-secondary btn-sm" onClick={() => ok(() => labSetStatus(actor, s.id, 'preparation'), 'Sample preparation started')}>
              <Play className="h-4 w-4" /> Start preparation
            </button>
          )}
          {canLab && s.status === 'preparation' && (
            <button className="btn-secondary btn-sm" onClick={() => ok(() => labSetStatus(actor, s.id, 'testing'), 'Testing started')}>
              <Play className="h-4 w-4" /> Start testing
            </button>
          )}
          {canLab && s.status === 'results_entered' && (
            <button className="btn-primary btn-sm" onClick={() => ok(() => labVerify(actor, s.id), 'Results verified')}>
              <CheckCircle2 className="h-4 w-4" /> Verify results
            </button>
          )}
          {canLab && s.status === 'verified' && (
            <button className="btn-primary btn-sm" onClick={() => ok(() => labIssueCoa(actor, s.id), 'Certificate of Analysis issued', job?.status === 'lab_testing' ? 'Job moved to QA/QC review.' : undefined)}>
              <Stamp className="h-4 w-4" /> Issue COA
            </button>
          )}
          {s.status === 'coa_issued' && (
            <>
              <Badge tone="teal">COA {s.coaNo}</Badge>
              <span className="text-2xs text-ink-muted">{s.coaIssuedAt && fmtDateTime(s.coaIssuedAt)}</span>
              {coaRep && (
                <button className="btn-secondary btn-sm" onClick={() => downloadDoc('coa', s.jobId)}>
                  <Download className="h-4 w-4" /> COA PDF
                </button>
              )}
            </>
          )}
        </div>
      </Card>

      <Card title="Analysis results" subtitle={s.type === 'coal' ? 'ASTM-style parameter set (demo). FC by difference; GCV (gar) = GCV (adb) × (100 − TM) / (100 − IM).' : 'Dry-basis assay (demo parameter set).'}>
        {s.status === 'in_transit' ? (
          <p className="text-xs text-ink-muted">Receive the sample before entering results.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th>Basis</th>
                    <th className="w-44">Result</th>
                    <th>Specification</th>
                  </tr>
                </thead>
                <tbody>
                  {params.map((p) => {
                    const calc = p.key === 'FC' || p.key === 'GCV (gar)';
                    const lim = s.spec[p.key];
                    const c = checks.find((x) => x.key === p.key);
                    return (
                      <tr key={p.key}>
                        <td className="text-xs">
                          <span className="font-medium text-ink">{p.label}</span> <span className="text-ink-muted">({p.key})</span>
                        </td>
                        <td className="text-xs text-ink-muted">{p.basis}</td>
                        <td>
                          {calc || !editable || !canLab ? (
                            <span className="num text-[13px] font-semibold text-ink">
                              {Number.isFinite(derived[p.key]) ? `${fmtNum(derived[p.key], p.unit === 'kcal/kg' ? 0 : 2)} ${p.unit}` : '—'}
                              {calc && <span className="ml-1 text-2xs font-normal text-ink-muted">calculated</span>}
                            </span>
                          ) : (
                            <NumInput value={vals[p.key]} onChange={(n) => setVals({ ...vals, [p.key]: n })} unit={p.unit} min={0} max={p.unit === '%' ? 100 : undefined} ariaLabel={p.label} invalid={c && !c.ok} />
                          )}
                        </td>
                        <td className="text-xs">
                          {lim ? (
                            <span className={clsx(c && !c.ok ? 'font-semibold text-red-700' : c ? 'text-teal-700' : 'text-ink-muted')}>
                              {lim.min !== undefined && `≥ ${lim.min}`} {lim.max !== undefined && `≤ ${lim.max}`} {c ? (c.ok ? '· within' : '· off-spec') : ''}
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {fails.length > 0 && (
              <Callout tone="warning" className="mt-3" title="Off-specification parameters">
                {fails.map((f) => f.text).join(' · ')} – the COA reports actual results; the commercial decision stays with the parties.
              </Callout>
            )}
            {canLab && editable && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button className="btn-primary btn-sm" onClick={() => ok(() => labEnterResults(actor, s.id, vals), res ? 'Results updated' : 'Results saved', 'Status: results entered – verification required.')}>
                  Save results
                </button>
                {res && (
                  <span className="text-2xs text-ink-muted">
                    Last entered by {db.users[res.enteredBy]?.name} {fmtRelative(res.enteredAt)}
                  </span>
                )}
              </div>
            )}
            {res?.verifiedAt && (
              <p className="mt-2 text-2xs text-ink-muted">
                Verified by {db.users[res.verifiedBy ?? '']?.name} · {fmtDateTime(res.verifiedAt)}
              </p>
            )}
          </>
        )}
      </Card>

      {job && (
        <Card title="Quantity + quality · one Job ID" subtitle="Draft-survey quantity from DEV combined with SIMLAB quality for the certificate and LS/LHV">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-md bg-canvas p-3">
              <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Quantity</p>
              <p className="num mt-0.5 font-heading text-lg font-semibold text-navy">{qty ? `${fmtNum(qty, 0)} MT` : '—'}</p>
              <p className="text-2xs text-ink-muted">{qtySource ?? 'Not available yet'}</p>
            </div>
            {(s.type === 'mineral' ? (['Ni', 'MC'] as const) : (['GCV (gar)', 'TM'] as const)).map((k) => (
              <div key={k} className="rounded-md bg-canvas p-3">
                <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">{k}</p>
                <p className="num mt-0.5 font-heading text-lg font-semibold text-navy">{Number.isFinite(derived[k]) ? `${fmtNum(derived[k], k.startsWith('GCV') ? 0 : 2)}${k.startsWith('GCV') ? ' kcal/kg' : '%'}` : '—'}</p>
                <p className="text-2xs text-ink-muted">{res?.verifiedAt ? 'Verified' : res ? 'Entered – not yet verified' : 'Pending analysis'}</p>
              </div>
            ))}
          </div>
          {sum?.warnings.length ? <p className="mt-2 text-2xs text-amber-700">{sum.warnings.join(' · ')}</p> : null}
        </Card>
      )}
    </div>
  );
}
