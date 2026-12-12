import { CheckCircle2, CircleAlert, MapPin, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import clsx from 'clsx';
import type { Job, ServerDB } from '@/data/types';
import { checklistItemsFor } from '@/data/checklist';
import { FORM_SCHEMAS } from '@/data/forms';
import { summarizeSurvey } from '@/lib/draftSurvey';
import { fmtDateTime, fmtNum, fmtRelative } from '@/lib/format';
import { nowMs } from '@/lib/clock';
import type { CheckItem } from '@/api/validation';
import { ContainerDiagram, COMPONENT_LABEL, SeverityLegend, SEVERITY_COLOR } from './ContainerDiagram';
import { EvidenceGallery } from './Evidence';
import { Badge, Card, EmptyState, KV, ProgressBar, SimTag } from './kit';

export function deviceStatus(db: ServerDB, surveyorId?: string) {
  const hb = surveyorId ? db.heartbeats[surveyorId] : undefined;
  if (!hb) return { online: false, label: 'No device data', hb };
  const fresh = nowMs() - Date.parse(hb.at) < 5 * 60_000;
  return { online: hb.online && fresh, label: hb.online && fresh ? `Online · synced ${fmtRelative(hb.lastSyncAt ?? hb.at)}` : `Offline since ${fmtRelative(hb.at)}${hb.pending ? ` · ${hb.pending} item(s) waiting on device` : ''}`, hb };
}

export function ValidationList({ items, compact }: { items: CheckItem[]; compact?: boolean }) {
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1 text-2xs font-semibold uppercase tracking-wide text-ink-muted">{g}</p>
          <ul className="space-y-1">
            {items
              .filter((i) => i.group === g)
              .map((i) => (
                <li key={i.key} className={clsx('flex items-start gap-2 rounded-md px-2 py-1.5', i.ok ? 'bg-teal-50/50' : 'bg-red-50')}>
                  {i.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />}
                  <span className="min-w-0">
                    <span className={clsx('block text-[13px]', i.ok ? 'text-ink' : 'font-medium text-red-800')}>{i.label}</span>
                    {i.detail && !compact && <span className={clsx('block text-2xs', i.ok ? 'text-ink-muted' : 'text-red-700')}>{i.detail}</span>}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Field data captured by DEV for one job (live – updates when the device syncs). */
export function FieldDataPanel({ db, job }: { db: ServerDB; job: Job }) {
  const insp = db.inspections[job.id];
  const evidence = Object.values(db.evidence)
    .filter((e) => e.jobId === job.id && !e.deleted)
    .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  const vessel = db.vessels[job.vesselId];
  const sv = job.surveyorId ? db.users[job.surveyorId] : undefined;
  const dev = deviceStatus(db, job.surveyorId);
  const measurements = Object.values(db.measurements).filter((m) => m.jobId === job.id);

  if (!insp && !evidence.length)
    return (
      <Card>
        <EmptyState icon={<ShieldCheck />} title="No field data yet" body={job.surveyorId ? `${sv?.name ?? 'The surveyor'} has not started the survey. Data appears here as soon as the DEV app synchronises.` : 'Assign a surveyor in Dispatch to start field work.'} />
      </Card>
    );

  const cl = checklistItemsFor(job);
  const clDone = cl.filter((i) => insp?.checklist?.items[i.key]).length;
  const eir = insp?.eir;
  const ds = insp?.draftSurvey;
  const sum = ds ? summarizeSurvey(vessel, ds.stages, ds.operation, ds.blQuantity) : undefined;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="card p-3.5">
          <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Surveyor device</p>
          <p className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
            {dev.online ? <Wifi className="h-4 w-4 text-teal-600" /> : <WifiOff className="h-4 w-4 text-amber-600" />} {sv?.name ?? '—'}
          </p>
          <p className="text-xs text-ink-muted">{dev.label}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Safety checklist</p>
          <p className="mt-1 text-[13px] font-semibold text-ink">
            {clDone}/{cl.length} confirmed {insp?.checklist?.completedAt && <span className="font-normal text-ink-muted">· {fmtDateTime(insp.checklist.completedAt)}</span>}
          </p>
          <ProgressBar value={(clDone / cl.length) * 100} tone={clDone === cl.length ? 'teal' : 'amber'} className="mt-2" />
        </div>
        <div className="card p-3.5">
          <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Site check-in</p>
          {insp?.checkIn ? (
            <>
              <p className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <MapPin className="h-4 w-4 text-ocean" /> {fmtNum(insp.checkIn.distanceM)} m from site {insp.checkIn.source === 'simulated' && <SimTag>Simulated GPS</SimTag>}
              </p>
              <p className="num text-xs text-ink-muted">
                {insp.checkIn.lat.toFixed(5)}, {insp.checkIn.lng.toFixed(5)} · {fmtDateTime(insp.checkIn.at)}
              </p>
            </>
          ) : (
            <p className="mt-1 text-xs text-ink-muted">Not checked in</p>
          )}
        </div>
      </div>

      {eir && (
        <Card title={`Digital EIR · ${eir.containerNo || 'container no. pending'}`} subtitle={`${eir.eirNo} · ${eir.overallCondition}`} actions={<SeverityLegend />}>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <ContainerDiagram damages={eir.damages} readOnly />
            <div className="min-w-0">
              <KV
                items={[
                  ['Container', eir.containerNo || '—'],
                  ['Size / type / ISO', `${eir.size} ft · ${eir.type} · ${eir.isoCode || '—'}`],
                  ['Seal', eir.seal || '—'],
                  ['Movement', eir.movement],
                  ['Cleanliness', eir.cleanliness],
                  ['Location', eir.location || '—'],
                ]}
              />
              <div className="mt-3 space-y-1.5">
                {eir.damages.map((d, i) => (
                  <div key={d.id} className="flex items-start gap-2 rounded-md border border-line px-2.5 py-1.5 text-xs">
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white" style={{ background: SEVERITY_COLOR[d.severity] }}>
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold text-ink">
                        {d.type} · {d.severity}
                      </span>{' '}
                      <span className="text-ink-muted">– {d.locationLabel || COMPONENT_LABEL[d.component]}</span>
                      <span className="block text-ink-muted">
                        {[d.length && `${d.length} cm`, d.width && `${d.width} cm`, d.depth && `depth ${d.depth} cm`].filter(Boolean).join(' × ') || 'no dimensions'} · {d.repair} · {d.condition}
                      </span>
                    </span>
                    <Badge tone={d.photoIds.some((p) => evidence.some((e) => e.id === p)) ? 'teal' : 'red'}>{d.photoIds.filter((p) => evidence.some((e) => e.id === p)).length} photo</Badge>
                  </div>
                ))}
                {eir.damages.length === 0 && <p className="text-xs text-ink-muted">No damage recorded.</p>}
              </div>
            </div>
          </div>
        </Card>
      )}

      {ds && sum && (
        <Card title="Draft survey" subtitle="Calculated with SIMULATED hydrostatic data" actions={<SimTag>Simulated hydrostatics</SimTag>}>
          <div className="scroll-thin overflow-x-auto">
            <table className="table min-w-[640px]">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>Time</th>
                  <th className="text-right">Mean of means</th>
                  <th className="text-right">Displacement (ρ)</th>
                  <th className="text-right">Deductibles</th>
                  <th className="text-right">Net displacement</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {ds.stages.map((s) => {
                  const r = sum[s.stage];
                  return (
                    <tr key={s.stage}>
                      <td className="font-medium capitalize">{s.stage}</td>
                      <td className="whitespace-nowrap text-xs text-ink-muted">{fmtDateTime(s.at)}</td>
                      <td className="num text-right">{r?.ok ? `${fmtNum(r.mmm, 3)} m` : '—'}</td>
                      <td className="num text-right">{r?.ok ? `${fmtNum(r.displacementDensity, 1)} t` : '—'}</td>
                      <td className="num text-right">{r?.ok ? `${fmtNum(r.totalDeductibles, 1)} t` : '—'}</td>
                      <td className="num text-right font-semibold">{r?.ok ? `${fmtNum(r.netDisplacement, 1)} t` : '—'}</td>
                      <td>{r?.ok ? <Badge tone="teal">OK</Badge> : <Badge tone="red">{r?.errors[0] ?? 'Invalid'}</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div>
              <p className="text-2xs uppercase text-ink-muted">Cargo by draft</p>
              <p className="num font-heading text-lg font-semibold text-navy">{sum.cargo !== undefined ? `${fmtNum(sum.cargo, 1)} MT` : sum.intermediateCargo !== undefined ? `${fmtNum(sum.intermediateCargo, 1)} MT*` : '—'}</p>
              {sum.cargo === undefined && sum.intermediateCargo !== undefined && <p className="text-2xs text-ink-muted">*intermediate, loading ongoing</p>}
            </div>
            <div>
              <p className="text-2xs uppercase text-ink-muted">B/L quantity</p>
              <p className="num font-heading text-lg font-semibold text-navy">{ds.blQuantity ? `${fmtNum(ds.blQuantity)} MT` : '—'}</p>
            </div>
            <div>
              <p className="text-2xs uppercase text-ink-muted">Difference</p>
              <p className={clsx('num font-heading text-lg font-semibold', sum.blDifferencePct !== undefined && Math.abs(sum.blDifferencePct) > 0.5 ? 'text-red-600' : 'text-navy')}>{sum.blDifferencePct !== undefined ? `${sum.blDifferencePct.toFixed(2)}%` : '—'}</p>
            </div>
            <div>
              <p className="text-2xs uppercase text-ink-muted">Ship constant</p>
              <p className="num font-heading text-lg font-semibold text-navy">{sum.initial?.ok ? `${fmtNum(sum.initial.constant, 0)} t` : '—'}</p>
            </div>
          </div>
          {sum.warnings.length > 0 && <p className="mt-2 text-xs text-amber-700">{sum.warnings.join(' · ')}</p>}
        </Card>
      )}

      {job.serviceCodes.map((code) => {
        const s = db.services[code];
        const schema = s ? FORM_SCHEMAS[s.module] : undefined;
        const data = insp?.forms?.[code];
        if (!schema || !s) return null;
        return (
          <Card key={code} title={`${s.name} – field form`}>
            {data ? (
              <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                {schema.map((f) => (
                  <div key={f.key} className="flex justify-between gap-3 border-b border-line/60 py-1 text-[13px]">
                    <span className="text-ink-muted">{f.label}</span>
                    <span className={clsx('text-right font-medium', (data[f.key] === undefined || data[f.key] === '') && f.required && 'text-red-600')}>
                      {data[f.key] === undefined || data[f.key] === '' ? (f.required ? 'missing' : '—') : typeof data[f.key] === 'boolean' ? (data[f.key] ? 'Yes' : 'No') : f.type === 'datetime' ? fmtDateTime(String(data[f.key])) : `${data[f.key]}${f.unit ? ` ${f.unit}` : ''}`}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Form not started.</p>
            )}
          </Card>
        );
      })}

      {measurements.length > 0 && (
        <Card title="Measurements">
          <div className="grid gap-2 sm:grid-cols-3">
            {measurements.map((m) => (
              <div key={m.id} className="rounded-md border border-line px-3 py-2">
                <p className="text-2xs uppercase text-ink-muted">{m.group}</p>
                <p className="text-xs text-ink-soft">{m.parameter}</p>
                <p className="num font-heading text-base font-semibold text-navy">
                  {fmtNum(m.value, m.value % 1 ? 2 : 0)} {m.unit}
                </p>
                <p className="text-2xs text-ink-muted">Source: {m.source}</p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card title={`Evidence (${evidence.length})`} subtitle="Geo-tagged and time-stamped by DEV; hash recorded at capture">
        <EvidenceGallery items={evidence} />
      </Card>

      {insp && (
        <Card title="Findings">
          <p className="whitespace-pre-wrap text-[13px] text-ink">{insp.findings || <span className="text-ink-muted">Not written yet.</span>}</p>
          {insp.declaration?.accepted && <p className="mt-2 text-2xs text-ink-muted">Declaration accepted by {insp.declaration.name} · {fmtDateTime(insp.declaration.at)}</p>}
          <p className="mt-1 text-2xs text-ink-muted">Last sync from device: {fmtDateTime(insp.syncedAt)} · progress {insp.progress}%</p>
        </Card>
      )}
    </div>
  );
}
