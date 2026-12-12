import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, BadgeCheck, CheckCircle2, ExternalLink, MapPin, Smartphone, Timer, Wrench, XCircle } from 'lucide-react';
import type { Job } from '@/data/types';
import { useDb, useNow } from '@/ui/hooks';
import { Badge, Card, EmptyState, PageHeader, ServiceTags, SlaChip, StatusBadge, Tabs, Avatar, Segmented } from '@/ui/kit';
import { act, ok, toast } from '@/ui/toast';
import { assignSurveyor, dispatchOptions, dispatchSlaLeft, equipmentOptions, expiredCerts, surveyorWorkload, DISPATCH_SLA_MIN } from '@/api/jobs';
import { setSurveyorAvailability } from '@/api/system';
import { fmtDate, fmtDateTime, fmtDuration, fmtNum } from '@/lib/format';
import { DAY, nowMs } from '@/lib/clock';
import { svcNames } from '@/ui/jobBits';
import { deviceStatus } from '@/ui/FieldData';
import { useCan, useCCActor, SwitchRoleHint } from './common';

export default function Dispatch() {
  const db = useDb();
  const [params, setParams] = useSearchParams();
  const now = useNow(15_000);
  const [tab, setTab] = useState<'queue' | 'roster'>('queue');
  const queue = useMemo(
    () =>
      Object.values(db.jobs)
        .filter((j) => j.status === 'confirmed' || j.status === 'assigned')
        .sort((a, b) => (a.status === b.status ? (dispatchSlaLeft(a, now) ?? 999) - (dispatchSlaLeft(b, now) ?? 999) : a.status === 'confirmed' ? -1 : 1)),
    [db.jobs, now],
  );
  const selectedId = params.get('job') ?? queue[0]?.id;
  const job = selectedId ? db.jobs[selectedId] : undefined;
  const dispatched = Object.values(db.assignments).filter((a) => a.dispatchMinutes !== undefined && Date.parse(a.assignedAt) > now - 30 * DAY);
  const within = dispatched.filter((a) => (a.dispatchMinutes ?? 0) <= DISPATCH_SLA_MIN).length;

  return (
    <div>
      <PageHeader
        eyebrow="A5 · Dispatch"
        title="Dispatch"
        subtitle={`Assign by competency, valid certification, calibrated equipment and workload. Target: surveyor assigned ≤ ${DISPATCH_SLA_MIN / 60} h after confirmation.`}
        actions={
          <div className="flex items-center gap-3 rounded-md border border-line bg-white px-3 py-1.5 text-xs">
            <Timer className="h-4 w-4 text-ocean" />
            <span>
              Last 30 days: <b className="num text-navy">{dispatched.length ? Math.round((within / dispatched.length) * 100) : 0}%</b> within SLA ({within}/{dispatched.length})
            </span>
          </div>
        }
      />
      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'queue', label: 'Dispatch queue', count: queue.filter((j) => j.status === 'confirmed').length },
          { key: 'roster', label: 'Surveyor roster' },
        ]}
      />
      {tab === 'roster' ? (
        <Roster />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="space-y-2">
            {queue.length === 0 && (
              <Card>
                <EmptyState icon={<CheckCircle2 />} title="Queue is empty" body="All confirmed orders have a surveyor." compact />
              </Card>
            )}
            {queue.map((j) => {
              const sla = j.status === 'confirmed' ? dispatchSlaLeft(j, now) : undefined;
              return (
                <button key={j.id} onClick={() => setParams({ job: j.id })} className={clsx('card w-full p-3 text-left transition', j.id === selectedId ? 'border-ocean ring-2 ring-ocean/15' : 'hover:border-navy-200')}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="num text-[13px] font-semibold text-ocean">{j.id}</span>
                    <StatusBadge status={j.status} />
                  </div>
                  <p className="mt-1 truncate text-xs font-medium text-ink">{svcNames(db, j, true)}</p>
                  <p className="truncate text-2xs text-ink-muted">
                    {db.vessels[j.vesselId]?.name} · {db.locations[j.locationId]?.name}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {sla !== undefined && <SlaChip minutesLeft={sla} />}
                    {j.priority === 'urgent' && <Badge tone="red">Urgent</Badge>}
                    {j.status === 'assigned' && <span className="text-2xs text-ink-muted">Awaiting acceptance · {db.users[j.surveyorId ?? '']?.name}</span>}
                  </div>
                </button>
              );
            })}
          </div>
          {job ? <AssignPanel key={job.id} job={job} /> : <Card><EmptyState title="Select a job" /></Card>}
        </div>
      )}
    </div>
  );
}

function AssignPanel({ job }: { job: Job }) {
  const db = useDb();
  const actor = useCCActor();
  const canDispatch = useCan('dispatch');
  const now = useNow(15_000);
  const options = useMemo(() => dispatchOptions(db, job.id), [db, job.id]);
  const eqGroups = useMemo(() => equipmentOptions(db, job.id), [db, job.id]);
  const [surveyor, setSurveyor] = useState<string | undefined>(job.surveyorId ?? options.find((o) => o.eligible)?.user.id);
  const [equip, setEquip] = useState<Record<string, string>>({});
  const [showBlocked, setShowBlocked] = useState(true);

  useEffect(() => {
    // pre-select the first calibrated & available item per equipment type (or the job's current allocation)
    const pick: Record<string, string> = {};
    for (const g of eqGroups) {
      const current = g.options.find((o) => job.equipmentIds.includes(o.equipment.id));
      const best = current ?? g.options.find((o) => o.available && !o.expired);
      if (best) pick[g.type] = best.equipment.id;
    }
    setEquip(pick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.id]);

  const sla = job.status === 'confirmed' ? dispatchSlaLeft(job, now) : undefined;
  const chosen = options.find((o) => o.user.id === surveyor);
  const list = showBlocked ? options : options.filter((o) => o.eligible);

  const assign = () => {
    if (!surveyor) return;
    const ids = Object.values(equip);
    const res = act(() => assignSurveyor(actor, job.id, surveyor, ids));
    if (res) {
      const sv = db.users[surveyor];
      toast.success(`${job.id} assigned to ${sv?.name}`, [`Work order pushed to DEV (simulated device sync)`, res.dispatchMinutes !== undefined ? `Dispatch time ${res.dispatchMinutes} min ${res.dispatchMinutes <= DISPATCH_SLA_MIN ? '(within 2 h SLA)' : '(SLA exceeded)'}` : 'Re-assignment recorded']);
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title={`${job.id} · ${svcNames(db, job)}`}
        subtitle={`${db.customers[job.customerId]?.name} · ${db.vessels[job.vesselId]?.name} · ${db.locations[job.locationId]?.name}`}
        actions={
          <>
            {sla !== undefined && <SlaChip minutesLeft={sla} label="Dispatch SLA" />}
            <Link to={`/cc/orders/${job.id}`} className="btn btn-ghost btn-sm">
              Open job
            </Link>
          </>
        }
      >
        <div className="grid gap-3 text-xs sm:grid-cols-4">
          <div>
            <p className="text-2xs uppercase text-ink-muted">Required competency</p>
            <ServiceTags codes={job.serviceCodes} />
          </div>
          <div>
            <p className="text-2xs uppercase text-ink-muted">Requested start</p>
            <p className="font-medium">{job.scheduledStart ? fmtDateTime(job.scheduledStart) : '—'}</p>
          </div>
          <div>
            <p className="text-2xs uppercase text-ink-muted">Confirmed</p>
            <p className="font-medium">{job.confirmedAt ? fmtDateTime(job.confirmedAt) : '—'}</p>
          </div>
          <div>
            <p className="text-2xs uppercase text-ink-muted">Site</p>
            <p className="font-medium">{job.anchorage ? 'Anchorage (launch boat)' : 'Terminal / berth'}</p>
          </div>
        </div>
      </Card>

      <Card
        title="1. Select surveyor"
        subtitle="Ranked by distance, workload, experience and branch. Blocked candidates cannot be assigned."
        actions={<Segmented size="sm" value={showBlocked ? 'all' : 'eligible'} onChange={(v) => setShowBlocked(v === 'all')} options={[{ key: 'eligible', label: 'Eligible' }, { key: 'all', label: 'All' }]} />}
        pad={false}
      >
        <div className="scroll-thin max-h-[420px] overflow-y-auto">
          {list.map((o) => {
            const dev = deviceStatus(db, o.user.id);
            return (
              <label key={o.user.id} className={clsx('flex cursor-pointer items-start gap-3 border-b border-line/70 px-4 py-2.5', !o.eligible && 'cursor-not-allowed bg-slate-50/70', surveyor === o.user.id && 'bg-ocean-50/50')}>
                <input type="radio" name="sv" className="mt-2 accent-[#007DA5]" disabled={!o.eligible} checked={surveyor === o.user.id} onChange={() => setSurveyor(o.user.id)} />
                <Avatar name={o.user.name} size={32} tone="teal" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={clsx('text-[13px] font-semibold', o.eligible ? 'text-ink' : 'text-ink-muted')}>{o.user.name}</span>
                    <span className="text-2xs text-ink-muted">
                      {db.branches[o.user.branchId ?? '']?.code} · {o.user.yearsExperience} yrs · {o.user.shift}
                    </span>
                    {o.eligible ? <Badge tone="teal">Eligible</Badge> : <Badge tone="red">Blocked</Badge>}
                    <span className={clsx('inline-flex items-center gap-1 text-2xs', dev.online ? 'text-teal-700' : 'text-ink-muted')}>
                      <Smartphone className="h-3 w-3" /> {dev.online ? 'DEV online' : 'DEV offline'}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-2xs text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {o.distanceKm > 900 ? '—' : `${fmtNum(o.distanceKm, o.distanceKm < 10 ? 1 : 0)} km`}
                    </span>
                    <span>{o.workload} active job(s)</span>
                    <span>Competencies: {o.user.competencies?.join(', ')}</span>
                  </div>
                  {o.blocks.map((b) => (
                    <p key={b} className="mt-0.5 flex items-center gap-1 text-xs text-red-700">
                      <XCircle className="h-3.5 w-3.5" /> {b}
                    </p>
                  ))}
                  {o.warnings.map((w) => (
                    <p key={w} className="mt-0.5 flex items-center gap-1 text-xs text-amber-700">
                      <AlertTriangle className="h-3.5 w-3.5" /> {w}
                    </p>
                  ))}
                  {o.eligible && o.reasons.length > 0 && <p className="mt-0.5 text-2xs text-teal-700">{o.reasons.join(' · ')}</p>}
                </div>
                <div className="text-right">
                  <p className="num font-heading text-base font-semibold text-navy">{o.score}</p>
                  <p className="text-2xs text-ink-muted">score</p>
                </div>
              </label>
            );
          })}
        </div>
      </Card>

      <Card title="2. Allocate calibrated equipment" subtitle="Expired calibration blocks allocation; items in use on another job are unavailable.">
        {eqGroups.length === 0 && <p className="text-xs text-ink-muted">No measuring equipment required.</p>}
        <div className="grid gap-3 xl:grid-cols-2">
          {eqGroups.map((g) => (
            <div key={g.type}>
              <p className="label capitalize">{g.type.replace('_', ' ')}</p>
              <div className="space-y-1.5">
                {g.options.map((o) => {
                  const disabled = o.expired || !o.available;
                  const sel = equip[g.type] === o.equipment.id;
                  return (
                    <label key={o.equipment.id} className={clsx('flex cursor-pointer flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border px-2.5 py-2 text-xs', disabled ? 'cursor-not-allowed border-line bg-slate-50 opacity-80' : sel ? 'border-ocean bg-ocean-50/50' : 'border-line hover:border-navy-200')}>
                      <input type="radio" name={`eq-${g.type}`} className="accent-[#007DA5]" disabled={disabled} checked={sel} onChange={() => setEquip((s) => ({ ...s, [g.type]: o.equipment.id }))} />
                      <Wrench className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                      <span className="min-w-[12rem] flex-1">
                        <span className="font-mono font-semibold">{o.equipment.tag}</span> <span className="text-ink-soft">{o.equipment.name}</span>
                        <span className="block text-2xs text-ink-muted">{o.calibrated ? `Calibration due ${fmtDate(o.equipment.calibrationDue)}` : 'No calibration required'}</span>
                      </span>
                      {o.expired ? <Badge tone="red">Cal. expired</Badge> : !o.available ? <Badge tone="gray">In use · {o.equipment.assignedJobId}</Badge> : o.expiringSoon ? <Badge tone="amber">Due in {Math.ceil(o.daysToDue)} d</Badge> : o.calibrated ? <Badge tone="teal">Valid</Badge> : null}
                    </label>
                  );
                })}
                {g.options.length === 0 && <p className="text-xs text-red-600">No {g.type.replace('_', ' ')} registered at this branch.</p>}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="text-[13px]">
          {chosen ? (
            <>
              Assign <b>{chosen.user.name}</b> with {Object.keys(equip).length}/{eqGroups.length} equipment type(s).
              <span className="block text-xs text-ink-muted">The work order appears immediately in the surveyor's DEV app.</span>
            </>
          ) : (
            <span className="text-ink-muted">Select an eligible surveyor.</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {chosen && (
            <a className="btn btn-ghost btn-sm" href={`#/login?as=${chosen.user.id}`} target="_blank" rel="noreferrer" title="Open the DEV app as this surveyor in a new tab">
              <ExternalLink className="h-3.5 w-3.5" /> Open DEV as {chosen.user.name.split(' ')[0]}
            </a>
          )}
          {canDispatch ? (
            <button className="btn btn-primary btn-lg" disabled={!chosen?.eligible} onClick={assign}>
              <BadgeCheck className="h-4 w-4" /> {job.status === 'assigned' ? 'Re-assign surveyor' : 'Assign surveyor'}
            </button>
          ) : (
            <SwitchRoleHint perm="dispatch" />
          )}
        </div>
      </div>
    </div>
  );
}

function Roster() {
  const db = useDb();
  const actor = useCCActor();
  const canDispatch = useCan('dispatch');
  const surveyors = Object.values(db.users).filter((u) => u.role === 'surveyor');
  const now = nowMs();
  return (
    <Card pad={false}>
      <div className="scroll-thin overflow-x-auto">
        <table className="table min-w-[920px]">
          <thead>
            <tr>
              <th>Surveyor</th>
              <th>Branch · shift</th>
              <th>Competencies</th>
              <th>Certification</th>
              <th>Active jobs</th>
              <th>DEV device</th>
              <th>Availability</th>
            </tr>
          </thead>
          <tbody>
            {surveyors.map((u) => {
              const exp = expiredCerts(u, now);
              const next = (u.certifications ?? []).slice().sort((a, b) => a.expiresAt.localeCompare(b.expiresAt))[0];
              const active = surveyorWorkload(db, u.id);
              const dev = deviceStatus(db, u.id);
              return (
                <tr key={u.id}>
                  <td>
                    <div className="flex items-center gap-2">
                      <Avatar name={u.name} size={28} tone="teal" />
                      <div>
                        <p className="font-medium">{u.name}</p>
                        <p className="text-2xs text-ink-muted">{u.yearsExperience} yrs experience</p>
                      </div>
                    </div>
                  </td>
                  <td className="text-xs">
                    {db.branches[u.branchId ?? '']?.name}
                    <span className="block text-ink-muted">{u.shift}</span>
                  </td>
                  <td>
                    <ServiceTags codes={u.competencies ?? []} max={5} />
                  </td>
                  <td className="text-xs">
                    {exp.length ? (
                      <Badge tone="red">Expired: {exp[0].name}</Badge>
                    ) : next ? (
                      <span>
                        {next.name}
                        <span className={clsx('block', Date.parse(next.expiresAt) - now < 30 * DAY ? 'text-amber-700' : 'text-ink-muted')}>valid to {fmtDate(next.expiresAt)} ({fmtDuration(Date.parse(next.expiresAt) - now, { short: true })})</span>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="text-xs">
                    {active.length ? (
                      active.map((j) => (
                        <Link key={j.id} to={`/cc/orders/${j.id}`} className="num block text-ocean hover:underline">
                          {j.id}
                        </Link>
                      ))
                    ) : (
                      <span className="text-ink-muted">Available</span>
                    )}
                  </td>
                  <td className="text-xs">
                    <span className={dev.online ? 'text-teal-700' : 'text-ink-muted'}>{dev.label}</span>
                  </td>
                  <td>
                    <select className="select w-[130px] py-1.5 text-xs" disabled={!canDispatch} value={u.availability ?? 'on_duty'} onChange={(e) => ok(() => setSurveyorAvailability(actor, u.id, e.target.value as never), `${u.name}: availability updated`)} aria-label={`Availability of ${u.name}`}>
                      <option value="on_duty">On duty</option>
                      <option value="off_shift">Off shift</option>
                      <option value="leave">On leave</option>
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!canDispatch && (
        <div className="border-t border-line p-3">
          <SwitchRoleHint perm="dispatch" />
        </div>
      )}
    </Card>
  );
}
