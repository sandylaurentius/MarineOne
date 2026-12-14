import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Activity, BatteryMedium, Camera, CheckCircle2, Clock, FileText, MapPin, RefreshCw, Siren, Smartphone, UserCheck, Wifi, WifiOff } from 'lucide-react';
import type { ExportDoc, Job } from '@/data/types';
import { useDb, useNow } from '@/ui/hooks';
import { Avatar, Badge, Callout, EmptyState, PageHeader, ProgressBar, ServiceTags, SimTag, Stat, StatusBadge, Tabs } from '@/ui/kit';
import { ok } from '@/ui/toast';
import { acknowledgeSos, resolveSos } from '@/api/field';
import { fmtCoord, fmtDateTime, fmtDuration, fmtRelative } from '@/lib/format';
import { DAY } from '@/lib/clock';
import { useCan, useCCActor, SwitchRoleHint } from './common';
import { isExportDocComplete, roiMissing, roiReceivedCount } from '@/api/roi';
import { RoiModal, ROI_STEPS, roiShortStatus } from './RoiSignatures';

type Tab = 'field' | 'sos' | 'export' | 'devices';
const FIELD: Job['status'][] = ['assigned', 'accepted', 'in_progress', 'revision'];
const EXPORT_STEPS = ['pending', 'draft', 'submitted', 'issued'] as const;

export default function Operations() {
  const db = useDb();
  const now = useNow(15_000);
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get('tab') as Tab) || 'field';
  const setTab = (t: Tab) => setSp(t === 'field' ? {} : { tab: t });

  const fieldJobs = useMemo(
    () =>
      Object.values(db.jobs)
        .filter((j) => FIELD.includes(j.status) || ((j.status === 'qa_review' || j.status === 'lab_testing') && j.fieldSubmittedAt && now - Date.parse(j.fieldSubmittedAt) < DAY))
        .sort((a, b) => FIELD.indexOf(b.status) - FIELD.indexOf(a.status) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
    [db.jobs, now],
  );
  const sos = Object.values(db.sosAlerts).sort((a, b) => (a.status === 'active' ? -1 : 0) - (b.status === 'active' ? -1 : 0) || b.at.localeCompare(a.at));
  const activeSos = sos.filter((s) => s.status === 'active');
  const exportDocs = Object.values(db.exportDocs);
  const devFeed = Object.values(db.activity)
    .filter((a) => a.app === 'DEV')
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 18);
  const evidenceToday = Object.values(db.evidence).filter((e) => !e.deleted && e.uploadedAt && now - Date.parse(e.uploadedAt) < DAY).length;

  return (
    <div>
      <PageHeader eyebrow="A6 · Survey Operations" title="Survey Operations" subtitle="Field progress streamed from the DEV app – check-in, checklist, evidence and submissions update here as they sync." />
      {activeSos.length > 0 && tab !== 'sos' && (
        <Callout tone="danger" icon={<Siren />} className="mb-4" title={`${activeSos.length} active SOS alert${activeSos.length > 1 ? 's' : ''}`} action={<button className="btn-danger btn-sm" onClick={() => setTab('sos')}>Respond now</button>}>
          {activeSos.map((s) => `${db.users[s.surveyorId]?.name} – ${s.incidentType} (${fmtRelative(s.at)})`).join(' · ')}
        </Callout>
      )}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Awaiting acceptance" value={fieldJobs.filter((j) => j.status === 'assigned').length} icon={<Clock />} />
        <Stat label="Ready to start" value={fieldJobs.filter((j) => j.status === 'accepted').length} icon={<UserCheck />} tone="ocean" />
        <Stat label="Inspection in progress" value={fieldJobs.filter((j) => j.status === 'in_progress').length} icon={<Activity />} tone="amber" />
        <Stat label="Revision requested" value={fieldJobs.filter((j) => j.status === 'revision').length} icon={<RefreshCw />} tone="red" />
        <Stat label="Evidence uploaded 24 h" value={evidenceToday} icon={<Camera />} tone="teal" />
      </div>
      <Tabs<Tab>
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'field', label: 'Field jobs', count: fieldJobs.length },
          { key: 'sos', label: 'SOS alerts', count: activeSos.length || undefined },
          { key: 'export', label: 'Export documents (LS / LHV / ROI)', count: exportDocs.filter((d) => !isExportDocComplete(d)).length || undefined },
          { key: 'devices', label: 'DEV devices', count: Object.keys(db.heartbeats).length },
        ]}
      />
      {tab === 'field' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-3">
            {fieldJobs.length === 0 ? <EmptyState title="No jobs in the field" body="Assigned jobs appear here as soon as Dispatch sends them to DEV." /> : fieldJobs.map((j) => <FieldJobCard key={j.id} job={j} now={now} />)}
          </div>
          <section className="card h-fit">
            <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h2 className="card-title">Live DEV feed</h2>
              <span className="inline-flex items-center gap-1.5 text-2xs text-ink-muted">
                <span className="relative inline-flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-pulseRing rounded-full bg-emerald-500" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                Updates on every sync
              </span>
            </header>
            <ul className="max-h-[640px] divide-y divide-line overflow-y-auto">
              {devFeed.length === 0 && <li className="p-4 text-xs text-ink-muted">No field activity yet.</li>}
              {devFeed.map((a) => (
                <li key={a.id} className="px-4 py-2">
                  <p className="text-[13px] text-ink">{a.action}</p>
                  <p className="text-2xs text-ink-muted">
                    {a.actorName}
                    {a.jobId && (
                      <>
                        {' · '}
                        <Link to={`/cc/operations/${a.jobId}`} className="num font-semibold text-ocean hover:underline">
                          {a.jobId}
                        </Link>
                      </>
                    )}
                    {' · '}
                    {fmtRelative(a.at)}
                  </p>
                  {a.details && <p className="mt-0.5 text-2xs text-ink-soft">{a.details}</p>}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      {tab === 'sos' && <SosDesk />}
      {tab === 'export' && <ExportDocs />}
      {tab === 'devices' && <Devices now={now} />}
    </div>
  );
}

function FieldJobCard({ job, now }: { job: Job; now: number }) {
  const db = useDb();
  const nav = useNavigate();
  const sv = job.surveyorId ? db.users[job.surveyorId] : undefined;
  const ins = db.inspections[job.id];
  const evid = Object.values(db.evidence).filter((e) => e.jobId === job.id && !e.deleted);
  const loc = db.locations[job.locationId];
  const last = Object.values(db.activity)
    .filter((a) => a.jobId === job.id)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  const hb = job.surveyorId ? db.heartbeats[job.surveyorId] : undefined;
  const progress = job.status === 'qa_review' || job.status === 'lab_testing' ? 100 : ins?.progress ?? 0;
  return (
    <button className="card block w-full p-4 text-left transition hover:border-ocean-200 hover:shadow-pop" onClick={() => nav(`/cc/operations/${job.id}`)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="num text-sm font-semibold text-ocean">{job.id}</span>
            <StatusBadge status={job.status} />
            <ServiceTags codes={job.serviceCodes} />
            {job.demoTag && <Badge tone="violet">Demo</Badge>}
          </p>
          <p className="mt-0.5 truncate text-xs text-ink-soft">
            {db.vessels[job.vesselId]?.name} · {loc?.name} · {db.customers[job.customerId]?.name}
          </p>
        </div>
        {sv && (
          <div className="flex items-center gap-2">
            <Avatar name={sv.name} size={28} tone="ocean" />
            <div className="text-xs">
              <p className="font-medium text-ink">{sv.name}</p>
              <p className="inline-flex items-center gap-1 text-2xs text-ink-muted">
                {hb?.online ? <Wifi className="h-3 w-3 text-emerald-600" /> : <WifiOff className="h-3 w-3" />}
                {hb ? `${hb.pending} pending · seen ${fmtRelative(hb.at)}` : 'Device not seen yet'}
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <div className="mb-1 flex justify-between text-2xs text-ink-muted">
            <span>Field progress</span>
            <span className="num font-semibold text-ink">{progress}%</span>
          </div>
          <ProgressBar value={progress} tone={job.status === 'revision' ? 'red' : progress === 100 ? 'teal' : 'ocean'} />
        </div>
        <div className="text-2xs text-ink-muted">
          <p className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3" />
            {ins?.checkIn ? (
              <>
                Checked in {Math.round(ins.checkIn.distanceM)} m from site
                {ins.checkIn.source === 'simulated' && <SimTag>Sim GPS</SimTag>}
              </>
            ) : (
              'Not checked in'
            )}
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1">
            <Camera className="h-3 w-3" /> {`${evid.length} evidence item${evid.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <div className="text-2xs text-ink-muted">
          {job.startedAt ? (
            <p>
              Started {fmtDateTime(job.startedAt)}
              <br />
              {job.fieldSubmittedAt ? `Submitted after ${fmtDuration(Date.parse(job.fieldSubmittedAt) - Date.parse(job.startedAt), { short: true })}` : `On site ${fmtDuration(now - Date.parse(job.startedAt), { short: true })}`}
            </p>
          ) : job.assignedAt ? (
            <p>Assigned {fmtRelative(job.assignedAt)}</p>
          ) : null}
          {ins?.syncedAt && <p>Last sync {fmtRelative(ins.syncedAt)}</p>}
        </div>
      </div>
      {last && (
        <p className="mt-3 truncate border-t border-line pt-2 text-2xs text-ink-muted">
          <b className="font-medium text-ink-soft">{last.action}</b> · {last.actorName} · {fmtRelative(last.at)}
        </p>
      )}
    </button>
  );
}

function SosDesk() {
  const db = useDb();
  const actor = useCCActor();
  const canOps = useCan('operations');
  const list = Object.values(db.sosAlerts).sort((a, b) => ['active', 'acknowledged', 'resolved'].indexOf(a.status) - ['active', 'acknowledged', 'resolved'].indexOf(b.status) || b.at.localeCompare(a.at));
  return (
    <div className="space-y-3">
      <Callout tone="sim" icon={<Siren />} title="Demonstration mode">
        SOS alerts come from the DEV app. No SMS, call or external emergency message is sent; acknowledgement is shown to the surveyor in DEV.
      </Callout>
      {!canOps && <SwitchRoleHint perm="operations" />}
      {list.length === 0 && <EmptyState title="No SOS alerts" body="Raise a drill from DEV → Emergency SOS to see the response flow." />}
      {list.map((s) => {
        const u = db.users[s.surveyorId];
        return (
          <div key={s.id} className={clsx('card p-4', s.status === 'active' && 'border-red-300 ring-1 ring-red-200')}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className={clsx('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full', s.status === 'active' ? 'bg-red-600 text-white' : s.status === 'acknowledged' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500')}>
                  <Siren className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-heading text-[15px] font-semibold text-navy">
                    {s.incidentType} – {u?.name ?? s.surveyorId}
                  </p>
                  <p className="text-xs text-ink-soft">
                    {fmtDateTime(s.at)} ({fmtRelative(s.at)}) · {s.deliveredVia === 'queued_offline' ? 'raised offline, delivered on reconnect' : 'delivered live'}
                    {s.jobId && (
                      <>
                        {' · '}
                        <Link to={`/cc/operations/${s.jobId}`} className="num font-semibold text-ocean hover:underline">
                          {s.jobId}
                        </Link>
                      </>
                    )}
                  </p>
                  {s.description && <p className="mt-1 text-[13px] text-ink">{s.description}</p>}
                  <p className="mt-1 text-2xs text-ink-muted">
                    Position {fmtCoord(s.lat, s.lng)} · {s.gpsSource === 'simulated' ? 'SIMULATED position' : 'device GPS'} · Emergency contact on file: {s.emergencyContact}
                  </p>
                  {s.acknowledgedAt && (
                    <p className="mt-1 text-2xs text-ink-muted">
                      Acknowledged by {db.users[s.acknowledgedBy ?? '']?.name ?? '—'} {fmtRelative(s.acknowledgedAt)}
                      {s.resolvedAt ? ` · resolved ${fmtRelative(s.resolvedAt)}` : ''}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Badge tone={s.status === 'active' ? 'red' : s.status === 'acknowledged' ? 'amber' : 'gray'}>{s.status}</Badge>
                <Link to={`/cc/map`} className="btn-ghost btn-sm">
                  <MapPin className="h-3.5 w-3.5" /> Map
                </Link>
                {canOps && s.status === 'active' && (
                  <button className="btn-danger btn-sm" onClick={() => ok(() => acknowledgeSos(actor, s.id), 'SOS acknowledged', 'The surveyor sees the acknowledgement in DEV.')}>
                    Acknowledge
                  </button>
                )}
                {canOps && s.status !== 'resolved' && (
                  <button className="btn-secondary btn-sm" onClick={() => ok(() => resolveSos(actor, s.id), 'SOS resolved')}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ExportDocs() {
  const db = useDb();
  const [sp, setSp] = useSearchParams();
  const roiId = sp.get('roi');
  const docs = Object.values(db.exportDocs).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const byJob = new Map<string, typeof docs>();
  for (const d of docs) byJob.set(d.jobId, [...(byJob.get(d.jobId) ?? []), d]);
  const openRoi = (id: string) => setSp({ tab: 'export', roi: id });
  const steps = (d: ExportDoc, list: readonly string[], done: boolean) => (
    <div className="mt-1 flex items-center gap-1">
      {list.map((st, i) => (
        <span key={st} className={clsx('h-1.5 w-6 rounded-full', i <= list.indexOf(d.status) ? (done ? 'bg-teal-500' : 'bg-ocean') : 'bg-slate-200')} title={st} />
      ))}
    </div>
  );
  return (
    <div className="space-y-3">
      <Callout tone="info" icon={<FileText />}>
        LHV (verification report) is issued with the SIMLAB Certificate of Analysis; the LS (surveyor report) is drafted when quality is known and submitted on QA/QC approval. INATRADE submission is <b>simulated</b>. The ROI (Report of Inspection) is <b>not signed electronically (no TTE)</b>: it is printed when field data is submitted, signed in wet ink by every party, and closed here once each signature is recorded and the scan is uploaded.
      </Callout>
      <div className="card overflow-x-auto">
        {byJob.size === 0 ? (
          <EmptyState title="No export documents" body="Coal export jobs create LS/LHV/ROI records when field work is submitted." />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Job</th>
                <th>Commodity · vessel</th>
                <th>LHV</th>
                <th>LS</th>
                <th>ROI · wet-signed</th>
                <th>Quantity</th>
              </tr>
            </thead>
            <tbody>
              {[...byJob.entries()].map(([jobId, ds]) => {
                const j = db.jobs[jobId];
                const lhv = ds.find((d) => d.type === 'LHV');
                const ls = ds.find((d) => d.type === 'LS');
                const roi = ds.find((d) => d.type === 'ROI');
                const cell = (d?: ExportDoc) =>
                  d ? (
                    <div>
                      <p className="num text-2xs text-ink-muted">{d.docNo}</p>
                      <div className="flex items-center gap-1">
                        {steps(d, EXPORT_STEPS, isExportDocComplete(d))}
                        <span className="ml-1 mt-1 text-2xs font-semibold capitalize text-ink">{d.status}</span>
                      </div>
                      {d.inatradeRef && <p className="text-2xs text-ink-muted">{d.inatradeRef}</p>}
                    </div>
                  ) : (
                    '—'
                  );
                const roiCell = (d?: ExportDoc) => {
                  if (!d) return '—';
                  const n = (d.signatories ?? []).length;
                  const action = d.status === 'draft' ? 'Print for signing' : d.status === 'printed' ? 'Record signatures' : d.status === 'signed' ? 'View' : null;
                  return (
                    <div>
                      <p className="num text-2xs text-ink-muted">{d.docNo}</p>
                      <div className="flex items-center gap-1">
                        {steps(d, ROI_STEPS, d.status === 'signed')}
                        <span className="ml-1 mt-1 text-2xs font-semibold text-ink">{roiShortStatus(d)}</span>
                      </div>
                      {d.status === 'printed' && (
                        <p className="text-2xs text-ink-muted">
                          {roiReceivedCount(d)}/{n} signatures{d.signedCopy ? ' · scan uploaded' : ''}
                          {roiMissing(d).length === 0 ? ' · ready to confirm' : ''}
                        </p>
                      )}
                      {d.status === 'signed' && <p className="text-2xs text-ink-muted">{n} parties · scan on file</p>}
                      {action && (
                        <button className="text-2xs font-semibold text-ocean hover:underline" onClick={() => openRoi(d.id)}>
                          {action}
                        </button>
                      )}
                    </div>
                  );
                };
                return (
                  <tr key={jobId}>
                    <td>
                      <Link to={`/cc/orders/${jobId}`} className="num font-semibold text-ocean hover:underline">
                        {jobId}
                      </Link>
                      {j && <StatusBadge status={j.status} className="ml-2" />}
                    </td>
                    <td className="text-xs">
                      {j?.cargo.description ?? '—'}
                      <span className="block text-2xs text-ink-muted">{j ? db.vessels[j.vesselId]?.name : ''}</span>
                    </td>
                    <td>{cell(lhv)}</td>
                    <td>{cell(ls)}</td>
                    <td>{roiCell(roi)}</td>
                    <td className="num text-xs">{ls?.quantityMt ? `${ls.quantityMt.toLocaleString('en-US')} MT` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {roiId && <RoiModal docId={roiId} onClose={() => setSp({ tab: 'export' })} />}
    </div>
  );
}

function Devices({ now }: { now: number }) {
  const db = useDb();
  const surveyors = Object.values(db.users).filter((u) => u.role === 'surveyor');
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {surveyors.map((u) => {
        const hb = db.heartbeats[u.id];
        const fresh = hb && now - Date.parse(hb.at) < 10 * 60_000;
        return (
          <div key={u.id} className="card p-4">
            <div className="flex items-center gap-3">
              <Avatar name={u.name} size={34} tone="ocean" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink">{u.name}</p>
                <p className="truncate text-2xs text-ink-muted">
                  {db.branches[u.branchId ?? '']?.name} · {u.availability?.replace('_', ' ')}
                </p>
              </div>
              <Badge tone={fresh && hb?.online ? 'green' : 'gray'}>{fresh && hb?.online ? 'Online' : hb ? 'Last seen' : 'No device'}</Badge>
            </div>
            {hb ? (
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded bg-canvas p-2">
                  <dt className="text-2xs text-ink-muted">Sync queue</dt>
                  <dd className="num font-semibold text-ink">{hb.pending} pending</dd>
                </div>
                <div className="rounded bg-canvas p-2">
                  <dt className="text-2xs text-ink-muted">Last sync</dt>
                  <dd className="font-semibold text-ink">{hb.lastSyncAt ? fmtRelative(hb.lastSyncAt) : '—'}</dd>
                </div>
                <div className="rounded bg-canvas p-2">
                  <dt className="inline-flex items-center gap-1 text-2xs text-ink-muted">
                    <Smartphone className="h-3 w-3" /> App
                  </dt>
                  <dd className="font-semibold text-ink">{hb.appVersion}</dd>
                </div>
                <div className="rounded bg-canvas p-2">
                  <dt className="inline-flex items-center gap-1 text-2xs text-ink-muted">
                    <BatteryMedium className="h-3 w-3" /> Battery (sim.)
                  </dt>
                  <dd className="num font-semibold text-ink">{hb.battery !== undefined ? `${hb.battery}%` : '—'}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-xs text-ink-muted">The DEV app has not connected for this surveyor yet.</p>
            )}
            {hb && <p className="mt-2 text-2xs text-ink-muted">Heartbeat {fmtRelative(hb.at)}</p>}
          </div>
        );
      })}
    </div>
  );
}
