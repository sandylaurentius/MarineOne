import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import clsx from 'clsx';
import { CheckSquare, Crosshair, Lock, MapPin, PlayCircle, ShieldCheck, Square } from 'lucide-react';
import type { CheckIn } from '@/data/types';
import { checklistItemsFor, CHECKIN_RADIUS_M, type ChecklistItem } from '@/data/checklist';
import { CALIBRATED_TYPES } from '@/data/seed/reference';
import { enqueue, setLocalStatus, updateDraft, isOnline, useDevice } from '@/store/device';
import { nowIso, nowMs } from '@/lib/clock';
import { fmtCoord, fmtDate, fmtDateTime } from '@/lib/format';
import { Badge, Callout, Spinner, Toggle } from '@/ui/kit';
import { toast } from '@/ui/toast';
import { getFix, useWorkOrder } from './common';
import { JobBar, JobScreen, MissingJob, NotStarted, jobSteps, useLocalEval, useServices } from './bits';

export default function Safety() {
  const { id } = useParams();
  const view = useWorkOrder(id);
  const ev = useLocalEval(view);
  const services = useServices();
  const nav = useNavigate();
  const online = useDevice((s) => isOnline(s.state));
  const [locating, setLocating] = useState(false);
  const [simMode, setSimMode] = useState(false);
  const [fixNote, setFixNote] = useState<string | undefined>();
  if (!view) return <MissingJob id={id} />;
  const j = view.snap.job;
  const top = <JobBar view={view} current="safety" items={ev?.items} />;
  if (view.status === 'assigned')
    return (
      <JobScreen top={top}>
        <NotStarted view={view} />
      </JobScreen>
    );

  const items = checklistItemsFor(j);
  const groups = Array.from(new Set(items.map((i) => i.group)));
  const draft = view.draft;
  const checked = draft?.checklist.items ?? {};
  const checkIn = draft?.checkIn;
  const readOnly = view.status !== 'accepted';
  const calibrated = view.snap.equipment.filter((e) => CALIBRATED_TYPES.includes(e.type));
  const expired = calibrated.filter((e) => Date.parse(e.calibrationDue) < nowMs());
  const calOk = expired.length === 0;
  const missing = items.filter((i) => !checked[i.key]);
  const canStart = !readOnly && missing.length === 0 && !!checkIn && calOk;

  const setItem = (it: ChecklistItem, v: boolean) => {
    if (readOnly) return;
    if (it.auto === 'calibration' && v && !calOk) {
      toast.error('Calibration expired', expired.map((e) => `${e.tag} ${e.name} – due ${fmtDate(e.calibrationDue)}`));
      return;
    }
    updateDraft(j.id, (d) => ({ ...d, checklist: { ...d.checklist, items: { ...d.checklist.items, [it.key]: v } } }));
  };
  const confirmGroup = (g: string) => {
    if (readOnly) return;
    const keys = items.filter((i) => i.group === g && !(i.auto === 'calibration' && !calOk)).map((i) => i.key);
    updateDraft(j.id, (d) => ({ ...d, checklist: { ...d.checklist, items: { ...d.checklist.items, ...Object.fromEntries(keys.map((k) => [k, true])) } } }));
  };

  const doCheckIn = async () => {
    setLocating(true);
    try {
      const fix = await getFix({ lat: view.snap.locationLat, lng: view.snap.locationLng }, simMode ? 'simulated' : 'auto');
      const ci: CheckIn = { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, source: fix.source, at: nowIso(), distanceM: fix.distanceM };
      updateDraft(j.id, (d) => ({ ...d, checkIn: ci }));
      setFixNote(fix.note);
      if (fix.source === 'simulated') toast.warning('Checked in with SIMULATED position', fix.note);
      else toast.success('Checked in with device GPS', `${Math.round(fix.distanceM)} m from the job site`);
    } finally {
      setLocating(false);
    }
  };

  const start = () => {
    if (!canStart) return;
    const at = nowIso();
    const checklist = { ...draft!.checklist, completedAt: at };
    updateDraft(j.id, (d) => ({ ...d, checklist }));
    enqueue('job.start', j.id, { checklist, checkIn, at });
    setLocalStatus(j.id, 'in_progress');
    toast.success('Survey started', online ? 'Status “Inspection in Progress” sent to Command Center and customer.' : 'Offline – start time recorded; it syncs automatically.');
    const steps = jobSteps({ ...view, status: 'in_progress' }, services, ev?.items);
    nav(steps[1]?.to ?? `/dev/jobs/${j.id}`);
  };

  return (
    <JobScreen
      top={top}
      bar={
        !readOnly && (
          <div className="border-t border-line bg-white/95 px-3 py-2.5 backdrop-blur sm:px-4">
            <div className="mx-auto flex max-w-[880px] items-center gap-3">
              <p className="min-w-0 flex-1 text-xs text-ink-muted">
                {canStart ? (
                  <span className="font-semibold text-teal-700">All mandatory checks complete</span>
                ) : (
                  <>
                    <span className="font-semibold text-amber-700">Survey locked</span> · {missing.length} item(s) open{!checkIn ? ' · check-in required' : ''}
                    {!calOk ? ' · calibration expired' : ''}
                  </>
                )}
              </p>
              <button className="btn-primary btn-lg" disabled={!canStart} onClick={start}>
                {canStart ? <PlayCircle className="h-4 w-4" /> : <Lock className="h-4 w-4" />} Start survey
              </button>
            </div>
          </div>
        )
      }
    >
      <div className="flex items-start gap-3">
        <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-ocean" />
        <div>
          <h1 className="page-title">Safety & equipment checklist</h1>
          <p className="text-[13px] text-ink-muted">Mandatory before every survey. The survey cannot start until all items are confirmed and you have checked in at the site.</p>
        </div>
      </div>
      {readOnly && (
        <Callout tone="success" title="Checklist completed">
          Completed {draft?.checklist.completedAt ? fmtDateTime(draft.checklist.completedAt) : ''} – survey started{j.startedAt ? ` ${fmtDateTime(j.startedAt)}` : ''}.
        </Callout>
      )}

      {groups.map((g) => {
        const gi = items.filter((i) => i.group === g);
        const done = gi.filter((i) => checked[i.key]).length;
        return (
          <section key={g} className="card">
            <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <h2 className="card-title">
                {g} <span className="num ml-1 text-2xs font-medium text-ink-muted">{done}/{gi.length}</span>
              </h2>
              {!readOnly && done < gi.length && (
                <button className="text-xs font-semibold text-ocean" onClick={() => confirmGroup(g)}>
                  Confirm all in group
                </button>
              )}
            </header>
            <ul className="divide-y divide-line">
              {gi.map((it) => {
                const on = !!checked[it.key];
                const blocked = it.auto === 'calibration' && !calOk;
                return (
                  <li key={it.key}>
                    <button type="button" disabled={readOnly} onClick={() => setItem(it, !on)} className={clsx('flex w-full items-start gap-3 px-4 py-3 text-left', !readOnly && 'active:bg-canvas', blocked && 'bg-red-50/60')}>
                      {on ? <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" /> : <Square className={clsx('mt-0.5 h-5 w-5 shrink-0', blocked ? 'text-red-400' : 'text-ink-muted')} />}
                      <span className="min-w-0 flex-1">
                        <span className={clsx('block text-[13.5px]', on ? 'text-ink' : 'font-medium text-ink')}>{it.label}</span>
                        {it.hint && <span className="mt-0.5 block text-2xs font-semibold uppercase tracking-wide text-amber-700">{it.hint}</span>}
                        {it.auto === 'calibration' && (
                          <span className={clsx('mt-1 block text-xs', calOk ? 'text-ink-muted' : 'font-medium text-red-700')}>
                            {calibrated.length === 0
                              ? 'No calibrated instruments assigned to this job.'
                              : calOk
                                ? `Verified against equipment register: ${calibrated.map((e) => `${e.tag} (due ${fmtDate(e.calibrationDue)})`).join(', ')}`
                                : `Expired: ${expired.map((e) => `${e.tag} due ${fmtDate(e.calibrationDue)}`).join(', ')} – ask the coordinator to replace the instrument.`}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <section className="card p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-ocean" />
            <div>
              <h2 className="card-title">Location check-in</h2>
              <p className="text-xs text-ink-muted">
                {view.snap.locationName} · must be within {CHECKIN_RADIUS_M / 1000} km of the site
              </p>
            </div>
          </div>
          {checkIn && <Badge tone={checkIn.source === 'simulated' ? 'amber' : 'green'}>{checkIn.source === 'simulated' ? 'SIMULATED GPS' : 'Device GPS'}</Badge>}
        </div>
        {checkIn ? (
          <div className="mt-3 rounded-md border border-line bg-canvas p-3 text-[13px]">
            <p className="num font-medium text-ink">{fmtCoord(checkIn.lat, checkIn.lng)}</p>
            <p className="text-xs text-ink-muted">
              {Math.round(checkIn.distanceM)} m from site{checkIn.accuracy ? ` · accuracy ±${checkIn.accuracy} m` : ''} · {fmtDateTime(checkIn.at)}
            </p>
            {checkIn.source === 'simulated' && <p className="mt-1 text-xs font-medium text-amber-800">{fixNote ?? 'Device GPS unavailable or away from site – demo uses a clearly labelled simulated position at the site.'}</p>}
          </div>
        ) : (
          <p className="mt-3 text-[13px] text-ink-muted">Not checked in yet.</p>
        )}
        {!readOnly && (
          <div className="mt-3 space-y-3">
            <Toggle checked={simMode} onChange={setSimMode} label="Use simulated position" description="For demonstrations away from the port. Without it, device GPS is tried first and the app falls back to a labelled simulated position." />
            <button className="btn-navy w-full" onClick={doCheckIn} disabled={locating}>
              {locating ? <Spinner /> : <Crosshair className="h-4 w-4" />} {checkIn ? 'Check in again' : 'Check in at job site'}
            </button>
          </div>
        )}
      </section>

      <section className="card p-4">
        <label className="block">
          <span className="label">Safety observations (optional)</span>
          <textarea className="textarea" disabled={readOnly} value={draft?.checklist.notes ?? ''} onChange={(e) => updateDraft(j.id, (d) => ({ ...d, checklist: { ...d.checklist, notes: e.target.value } }))} placeholder="e.g. Reefer stack nearby – kept clear of straddle-carrier lane" />
        </label>
      </section>
    </JobScreen>
  );
}
