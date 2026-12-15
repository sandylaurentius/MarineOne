import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowDownLeft, ArrowUpRight, CloudOff, Download, FlaskConical, Play, ShieldCheck, Stamp, TestTube2, Truck } from 'lucide-react';
import type { LabSample } from '@/data/types';
import { useDb, useMediaQuery } from '@/ui/hooks';
import { Badge, Callout, Card, EmptyState, KV, PageHeader, SearchInput, SimTag, Stat, StatusBadge } from '@/ui/kit';
import { ok } from '@/ui/toast';
import { COAL_PARAMS, LAB_FLOW, LAB_STATUS_LABEL, MINERAL_PARAMS, nextLabStatus, simlabAdvance, specCheck } from '@/api/lab';
import { PENDING_ERP_SYNC, PENDING_SIMLAB_SYNC } from '@/api/core';
import { erpTexts } from '@/data/erpMaster';
import { summarizeSurvey } from '@/lib/draftSurvey';
import { fmtDateShort, fmtDateTime, fmtNum, fmtRelative, fmtTime } from '@/lib/format';
import { downloadDoc } from '@/pdf';
import { useCan, useCCActor, SwitchRoleHint } from './common';

const GROUPS: { key: string; label: string; statuses: LabSample['status'][] }[] = [
  { key: 'open', label: 'Open', statuses: ['in_transit', 'received', 'preparation', 'testing', 'verification'] },
  { key: 'transit', label: 'In transit', statuses: ['in_transit'] },
  { key: 'testing', label: 'In analysis', statuses: ['received', 'preparation', 'testing'] },
  { key: 'verify', label: 'Verification', statuses: ['verification'] },
  { key: 'done', label: 'COA received', statuses: ['coa_issued'] },
];

export default function Lab() {
  const db = useDb();
  const [sp, setSp] = useSearchParams();
  const wide = useMediaQuery('(min-width: 1100px)');
  const [q, setQ] = useState('');
  const group = sp.get('status') ?? 'open';
  const samples = Object.values(db.labSamples).sort((a, b) => LAB_FLOW.indexOf(a.status) - LAB_FLOW.indexOf(b.status) || b.updatedAt.localeCompare(a.updatedAt));
  const g = GROUPS.find((x) => x.key === group) ?? GROUPS[0];
  const rows = samples.filter((s) => g.statuses.includes(s.status)).filter((s) => !q || [s.sampleNo, s.jobId, s.description, s.simlabRef, s.simlabRequestNo ?? ''].some((t) => t.toLowerCase().includes(q.toLowerCase())));
  const jobParam = sp.get('job');
  // A link to a job never falls back to another sample: its sample may not have arrived from DEV yet.
  const jobSample = jobParam ? samples.find((s) => s.jobId === jobParam) : undefined;
  const selId = sp.get('sample') ?? (jobParam ? jobSample?.id : wide ? rows[0]?.id : undefined);
  const sel = selId ? db.labSamples[selId] : undefined;
  const outage = db.meta.integrationOutage.includes('SIMLAB');
  const queued = samples.filter((s) => s.apiStatus === 'queued').length;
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
        subtitle="Order Hub opens the analysis request and DEV registers the samples in SIMLAB by API. Analysis, verification and the Certificate of Analysis are done in SIMLAB; progress and the COA come back here under the same Job ID."
        actions={<SimTag title="SIMLAB is simulated: requests and progress updates are recorded locally, not exchanged with the real SIMLAB.">SIMLAB simulated</SimTag>}
      />
      {(outage || queued > 0) && (
        <Callout tone="warning" icon={<CloudOff />} className="mb-4" title={outage ? 'SIMLAB is unreachable (simulated outage)' : `${queued} sample registration(s) queued`}>
          {outage ? 'New requests and sample registrations are queued and sent automatically when SIMLAB is restored in Integrations. Progress updates pause until then.' : 'They are sent automatically when SIMLAB is reachable.'}
        </Callout>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Registered · in transit" value={samples.filter((s) => s.status === 'in_transit').length} icon={<Truck />} />
        <Stat label="In analysis" value={samples.filter((s) => ['received', 'preparation', 'testing'].includes(s.status)).length} sub="in SIMLAB" icon={<TestTube2 />} tone="ocean" />
        <Stat label="Verification" value={samples.filter((s) => s.status === 'verification').length} sub="in SIMLAB" icon={<ShieldCheck />} tone="amber" />
        <Stat label="COA received" value={samples.filter((s) => s.status === 'coa_issued').length} icon={<Stamp />} tone="teal" />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
          {GROUPS.map((x) => (
            <button key={x.key} className={clsx('chip shrink-0', group === x.key && 'chip-active')} onClick={() => setSp(x.key === 'open' ? {} : { status: x.key })}>
              {x.label} <span className="num text-2xs opacity-70">{samples.filter((s) => x.statuses.includes(s.status)).length}</span>
            </button>
          ))}
        </div>
        <SearchInput value={q} onChange={setQ} placeholder="Sample no., Job ID, SIMLAB ref." className="w-full sm:ml-auto sm:w-64" />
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
        {sel ? (
          <SampleDetail key={sel.id} s={sel} onBack={!wide ? () => setSp({}) : undefined} />
        ) : jobParam && !sp.get('sample') ? (
          <Card>
            <EmptyState icon={<FlaskConical />} title={`No SIMLAB sample for ${jobParam} yet`} body="The sample is registered in SIMLAB when the surveyor submits the field report from DEV." action={<button className="btn btn-secondary btn-sm" onClick={() => setSp({})}>Show all samples</button>} />
          </Card>
        ) : (
          wide && (
            <Card>
              <EmptyState title="Select a sample" />
            </Card>
          )
        )}
      </div>
    </div>
  );
}

function SampleBadge({ s }: { s: LabSample }) {
  if (s.apiStatus === 'queued') return <Badge tone="amber">Queued for SIMLAB</Badge>;
  const tone = s.status === 'coa_issued' ? 'teal' : s.status === 'verification' ? 'amber' : s.status === 'in_transit' ? 'gray' : 'ocean';
  return <Badge tone={tone}>{LAB_STATUS_LABEL[s.status]}</Badge>;
}

const realNo = (no?: string) => (no && no !== PENDING_ERP_SYNC && no !== PENDING_SIMLAB_SYNC ? no : undefined);

function SampleDetail({ s, onBack }: { s: LabSample; onBack?: () => void }) {
  const db = useDb();
  const actor = useCCActor();
  const canLab = useCan('lab');
  const job = db.jobs[s.jobId];
  const res = Object.values(db.labResults).find((r) => r.sampleId === s.id);
  const params = s.type === 'mineral' ? MINERAL_PARAMS : COAL_PARAMS;
  const values = res?.values ?? {};
  const checks = res ? specCheck(s, values) : [];
  const fails = checks.filter((c) => !c.ok);
  const next = nextLabStatus(s);
  const erp = job?.erp ? erpTexts(job.erp) : undefined;
  // Side by side only where the detail pane is wide enough (the sample list takes 380px from 1100px up).
  const twoCol = useMediaQuery('(min-width: 1024px) and (max-width: 1099px), (min-width: 1440px)');
  const messages = Object.values(db.integrations)
    .filter((m) => m.system === 'SIMLAB' && m.jobId === s.jobId)
    .sort((a, b) => b.at.localeCompare(a.at));

  // Quantity from the draft survey (same Job ID)
  const insp = job ? db.inspections[job.id] : undefined;
  const vessel = job ? db.vessels[job.vesselId] : undefined;
  const ds = insp?.draftSurvey;
  const sum = ds && vessel?.hydro ? summarizeSurvey(vessel as Parameters<typeof summarizeSurvey>[0], ds.stages, ds.operation, ds.blQuantity) : undefined;
  const qty = sum?.cargo ?? job?.cargo.quantity;
  const qtySource = sum?.cargo !== undefined ? 'Draft survey (DEV)' : job?.cargo.quantity ? 'Declared / B/L quantity' : undefined;
  const coaRep = job ? db.reports[`RPT-${job.id}-COA`] : undefined;

  const step = LAB_FLOW.indexOf(s.status);
  const eventAt = (st: LabSample['status']) => s.events.find((e) => e.status === st)?.at;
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
        subtitle={`SIMLAB ${s.simlabRef} · ${s.lab}`}
        actions={
          job && (
            <Link to={`/cc/orders/${job.id}`} className="num text-xs font-semibold text-ocean hover:underline">
              {job.id}
            </Link>
          )
        }
      >
        <p className="mb-1.5 text-2xs font-semibold uppercase tracking-wide text-ink-muted">Progress reported by SIMLAB</p>
        <ol className="mb-4 grid grid-cols-3 gap-x-1 gap-y-2 sm:grid-cols-6">
          {LAB_FLOW.map((f, i) => {
            const at = eventAt(f);
            return (
              <li key={f} className="min-w-0">
                <div className={clsx('h-1.5 rounded-full', i <= step ? (i === step ? 'bg-ocean' : 'bg-teal-500') : 'bg-slate-200')} />
                <p className={clsx('mt-1 truncate text-[10px]', i === step ? 'font-semibold text-ink' : 'text-ink-muted')} title={LAB_STATUS_LABEL[f]}>
                  {LAB_STATUS_LABEL[f]}
                </p>
                <p className="num truncate text-[10px] text-ink-muted">{at ? `${fmtDateShort(at)} ${fmtTime(at)}` : '—'}</p>
              </li>
            );
          })}
        </ol>
        <div className={clsx('grid gap-4', twoCol && 'grid-cols-2')}>
          <KV
            className="self-start"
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
              <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">SIMLAB request · same ERP codes as the ERP order</p>
              <dl className="mt-1 grid grid-cols-1 gap-x-3 text-xs sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-y-0.5 [&>dd]:mb-1.5 sm:[&>dd]:mb-0">
                <dt className="text-ink-muted">SIMLAB request</dt>
                <dd className="num font-medium text-ink">{realNo(job?.simlabRequestNo ?? s.simlabRequestNo) ?? 'Queued – sent when SIMLAB is reachable'}</dd>
                <dt className="text-ink-muted">ERP sales order</dt>
                <dd className="num font-medium text-ink">{realNo(job?.erpOrderNo) ?? (job?.erpOrderNo ? 'Queued – sent when ERP is reachable' : '—')}</dd>
                {erp && (
                  <>
                    <dt className="text-ink-muted">Bidang Jasa</dt>
                    <dd className="text-ink">{erp.bidangJasa}</dd>
                    <dt className="text-ink-muted">ERP Order Type</dt>
                    <dd className="text-ink">{erp.orderType}</dd>
                    <dt className="text-ink-muted">Kelompok Komoditi ERP</dt>
                    <dd className="text-ink">{erp.kelompokKomoditi}</dd>
                    <dt className="text-ink-muted">Objek Komoditi ERP</dt>
                    <dd className="text-ink">{erp.objekKomoditi}</dd>
                  </>
                )}
              </dl>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          {s.status === 'coa_issued' ? (
            <>
              <Badge tone="teal">COA {s.coaNo}</Badge>
              <span className="text-2xs text-ink-muted">{s.coaIssuedAt ? `issued by SIMLAB ${fmtDateTime(s.coaIssuedAt)}` : 'issued by SIMLAB'}</span>
              {coaRep && (
                <button className="btn-secondary btn-sm" onClick={() => downloadDoc('coa', s.jobId)}>
                  <Download className="h-4 w-4" /> COA PDF
                </button>
              )}
              {job?.status === 'qa_review' && (
                <Link to={`/cc/qa/${job.id}`} className="btn-secondary btn-sm">
                  <ShieldCheck className="h-4 w-4" /> QA/QC review
                </Link>
              )}
            </>
          ) : canLab && next ? (
            <div className="w-full rounded-md border border-dashed border-amber-300 bg-amber-50/60 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <SimTag>Demo control</SimTag>
                <button className="btn-primary btn-sm" onClick={() => ok(() => simlabAdvance(actor, s.id), next === 'coa_issued' ? 'COA received from SIMLAB' : `SIMLAB update: ${LAB_STATUS_LABEL[next]}`, next === 'coa_issued' && job?.status === 'lab_testing' ? 'Job moved to QA/QC review.' : undefined)}>
                  <Play className="h-4 w-4" /> Simulate SIMLAB update: {LAB_STATUS_LABEL[next]}
                </button>
              </div>
              <p className="mt-1.5 text-2xs text-amber-900">Stands in for the laboratory working in its own SIMLAB application. In production this update arrives by webhook; nothing is entered or verified in Marine One.</p>
            </div>
          ) : (
            <>
              <span className="text-xs text-ink-muted">Waiting for the next update from SIMLAB.</span>
              {!canLab && <SwitchRoleHint perm="lab" />}
            </>
          )}
        </div>
      </Card>

      <Card title="Results from SIMLAB" subtitle="Read-only copy of what SIMLAB returns with the COA">
        {!res ? (
          <p className="text-xs text-ink-muted">SIMLAB sends the results together with the Certificate of Analysis. They are not entered in Marine One.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th>Basis</th>
                    <th>Result</th>
                    <th>Specification</th>
                  </tr>
                </thead>
                <tbody>
                  {params.map((p) => {
                    const lim = s.spec[p.key];
                    const c = checks.find((x) => x.key === p.key);
                    return (
                      <tr key={p.key}>
                        <td className="text-xs">
                          <span className="font-medium text-ink">{p.label}</span> <span className="text-ink-muted">({p.key})</span>
                        </td>
                        <td className="text-xs text-ink-muted">{p.basis}</td>
                        <td className="num text-[13px] font-semibold text-ink">{Number.isFinite(values[p.key]) ? `${fmtNum(values[p.key], p.unit === 'kcal/kg' ? 0 : 2)} ${p.unit}` : '—'}</td>
                        <td className="text-xs">
                          {lim ? (
                            <span className={clsx(c && !c.ok ? 'font-semibold text-red-700' : c ? 'text-teal-700' : 'text-ink-muted')}>
                              {lim.min !== undefined && `≥ ${lim.min}`} {lim.max !== undefined && `≤ ${lim.max}`} {c ? (c.ok ? '· within spec' : '· off-spec') : ''}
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
            <p className="mt-2 text-2xs text-ink-muted">
              {`Analyst ${res.analyst} · verified by ${res.verifiedBy} (in SIMLAB) · received ${fmtDateTime(res.receivedAt)}. Simulated values for the demo.`}
            </p>
          </>
        )}
      </Card>

      <Card title="SIMLAB API messages" subtitle="Requests Marine One sends and the updates SIMLAB returns for this Job ID" pad={false} actions={<SimTag />}>
        {messages.length === 0 ? (
          <p className="px-4 py-4 text-xs text-ink-muted">No SIMLAB messages in the last 7 days for this job.</p>
        ) : (
          <ul className="divide-y divide-line">
            {messages.map((m) => (
              <li key={m.id} className="flex items-start gap-3 px-4 py-2">
                <span className={clsx('mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full', m.direction === 'outbound' ? 'bg-ocean-50 text-ocean' : 'bg-teal-50 text-teal-700')} title={m.direction === 'outbound' ? 'Marine One → SIMLAB' : 'SIMLAB → Marine One'}>
                  {m.direction === 'outbound' ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownLeft className="h-3.5 w-3.5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span className="font-mono text-2xs text-ink">{m.endpoint}</span>
                    <span className="font-medium text-ink">{m.event}</span>
                    <Badge tone={m.status === 'success' || m.status === 'retried' ? 'teal' : m.status === 'queued' ? 'amber' : 'red'}>{m.status}</Badge>
                  </p>
                  <p className="num text-2xs text-ink-muted">{fmtDateTime(m.at, true)}</p>
                </div>
              </li>
            ))}
          </ul>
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
                <p className="num mt-0.5 font-heading text-lg font-semibold text-navy">{Number.isFinite(values[k]) ? `${fmtNum(values[k], k.startsWith('GCV') ? 0 : 2)}${k.startsWith('GCV') ? ' kcal/kg' : '%'}` : '—'}</p>
                <p className="text-2xs text-ink-muted">{res ? 'From the SIMLAB COA' : 'Pending SIMLAB COA'}</p>
              </div>
            ))}
          </div>
          {sum?.warnings.length ? <p className="mt-2 text-2xs text-amber-700">{sum.warnings.join(' · ')}</p> : null}
        </Card>
      )}
    </div>
  );
}
