import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { CheckCircle2, Clock, MapPin, ShieldAlert, Siren } from 'lucide-react';
import { enqueue, isOnline, useDevice } from '@/store/device';
import { useStore } from '@/store/db';
import { nowIso } from '@/lib/clock';
import { fmtCoord, fmtDateTime, fmtRelative } from '@/lib/format';
import { Badge, Callout, Spinner, Toggle } from '@/ui/kit';
import { toast } from '@/ui/toast';
import { getFix, useDevUser, useDeviceState, warnNotSavedOnDevice, workOrderView, type Fix } from './common';

const INCIDENTS = ['Medical emergency', 'Fall / injury', 'Person overboard', 'Fire / gas leak', 'Security threat', 'Launch boat / transfer incident', 'Drill / test'];
const HOLD_MS = 2000;

export default function Sos() {
  const user = useDevUser();
  const s = useDeviceState()!;
  const online = useDevice((x) => isOnline(x.state));
  const active = useMemo(() => Object.keys(s.workOrders).map((id) => workOrderView(s, id)!).filter((v) => v && ['accepted', 'in_progress', 'revision'].includes(v.status)), [s]);
  const [jobId, setJobId] = useState<string>(active.find((v) => v.status === 'in_progress')?.snap.job.id ?? active[0]?.snap.job.id ?? '');
  const [incident, setIncident] = useState(INCIDENTS[0]);
  const [desc, setDesc] = useState('');
  const [simGps, setSimGps] = useState(false);
  const [fix, setFix] = useState<Fix>();
  const [locating, setLocating] = useState(false);
  const [hold, setHold] = useState(0);
  const [sentAt, setSentAt] = useState<string>();
  const timer = useRef<number>();
  const started = useRef<number>(0);
  const view = active.find((v) => v.snap.job.id === jobId);
  const site = view ? { lat: view.snap.locationLat, lng: view.snap.locationLng } : user.homeBase ?? { lat: -6.104, lng: 106.885 };
  const alerts = useStore((st) => Object.values(st.db?.sosAlerts ?? {}).filter((a) => a.surveyorId === user.id).sort((a, b) => b.at.localeCompare(a.at)));
  const queued = s.queue.filter((q) => q.type === 'sos.raise');

  useEffect(() => {
    let alive = true;
    setLocating(true);
    void getFix(site, simGps ? 'simulated' : 'auto', 4000).then((f) => {
      if (alive) {
        setFix(f);
        setLocating(false);
      }
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simGps, jobId]);

  const fire = () => {
    const at = nowIso();
    const f = fix ?? { lat: site.lat, lng: site.lng, source: 'simulated' as const };
    const saved = enqueue('sos.raise', jobId || undefined, { jobId: jobId || undefined, lat: f.lat, lng: f.lng, gpsSource: f.source, incidentType: incident, description: desc.trim() || '(no description)', at }, 'EMERGENCY SOS', 1);
    setSentAt(at);
    void saved.then((ok) =>
      ok
        ? toast.error('SOS raised (demo)', online ? 'Delivered to Command Center Survey Operations. No external message was sent.' : 'Offline – SOS is first in the queue and is sent the moment a connection is available.')
        : warnNotSavedOnDevice('SOS raised (demo) – not saved on this device'),
    );
  };

  const begin = () => {
    started.current = Date.now();
    const tick = () => {
      const p = Math.min(1, (Date.now() - started.current) / HOLD_MS);
      setHold(p);
      if (p >= 1) {
        timer.current = undefined;
        setHold(0);
        fire();
        return;
      }
      timer.current = window.requestAnimationFrame(tick);
    };
    timer.current = window.requestAnimationFrame(tick);
  };
  const cancel = () => {
    if (timer.current) window.cancelAnimationFrame(timer.current);
    timer.current = undefined;
    setHold(0);
  };
  useEffect(() => cancel, []);

  return (
    <div className="mx-auto max-w-[640px] space-y-4 p-3 sm:p-4">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-7 w-7 shrink-0 text-red-600" />
        <div>
          <h1 className="page-title">Emergency SOS</h1>
          <p className="text-[13px] text-ink-muted">Sends your position, job and incident type to the Command Center duty coordinator.</p>
        </div>
      </div>

      <Callout tone="sim" title="Demonstration mode">
        No SMS, phone call, radio or external message is sent. The alert is delivered only inside Marine One (Command Center → Survey Operations → SOS) for acknowledgement.
      </Callout>

      <section className="card space-y-3 p-4">
        <div>
          <span className="label">Incident type</span>
          <div className="flex flex-wrap gap-1.5">
            {INCIDENTS.map((i) => (
              <button key={i} className={clsx('chip', incident === i && 'chip-active')} onClick={() => setIncident(i)}>
                {i}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="label">Related job</span>
          <select className="select" value={jobId} onChange={(e) => setJobId(e.target.value)}>
            <option value="">Not related to a job</option>
            {active.map((v) => (
              <option key={v.snap.job.id} value={v.snap.job.id}>
                {v.snap.job.id} · {v.snap.locationName}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">What happened? (optional)</span>
          <textarea className="textarea" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Short description – can be sent without it" />
        </label>
        <div className="rounded-md border border-line bg-canvas p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              <MapPin className="h-3.5 w-3.5" /> Position sent with the alert
            </span>
            {locating ? <Spinner /> : fix && <Badge tone={fix.source === 'simulated' ? 'amber' : 'green'}>{fix.source === 'simulated' ? 'SIMULATED GPS' : 'Device GPS'}</Badge>}
          </div>
          {fix && <p className="num mt-1 text-ink-soft">{fmtCoord(fix.lat, fix.lng)}{fix.note ? <span className="block font-sans text-amber-800">{fix.note}</span> : null}</p>}
          <div className="mt-2">
            <Toggle checked={simGps} onChange={setSimGps} label="Use simulated position" />
          </div>
        </div>
      </section>

      <section className="flex flex-col items-center gap-3 py-2">
        <button
          type="button"
          onPointerDown={begin}
          onPointerUp={cancel}
          onPointerLeave={cancel}
          onPointerCancel={cancel}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !timer.current) begin();
          }}
          onKeyUp={cancel}
          onContextMenu={(e) => e.preventDefault()}
          className="relative flex h-44 w-44 touch-none select-none flex-col items-center justify-center rounded-full bg-red-600 text-white shadow-pop outline-none ring-8 ring-red-100 transition active:scale-[0.98] focus-visible:ring-red-300"
          aria-label="Press and hold for 2 seconds to send SOS"
        >
          <svg className="absolute inset-0 -rotate-90" viewBox="0 0 100 100" aria-hidden>
            <circle cx="50" cy="50" r="47" fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="4" />
            <circle cx="50" cy="50" r="47" fill="none" stroke="#fff" strokeWidth="4" strokeDasharray={`${hold * 295} 295`} strokeLinecap="round" />
          </svg>
          <Siren className="h-10 w-10" />
          <span className="mt-1 font-heading text-2xl font-bold tracking-wider">SOS</span>
          <span className="text-[11px] text-white/85">{hold > 0 ? 'Keep holding…' : 'Press & hold 2 s'}</span>
        </button>
        {sentAt && (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-red-700">
            <CheckCircle2 className="h-4 w-4" /> SOS {online ? 'sent' : 'queued'} {fmtRelative(sentAt)} – stay where you are if safe.
          </p>
        )}
      </section>

      {(queued.length > 0 || alerts.length > 0) && (
        <section className="card">
          <header className="border-b border-line px-4 py-2.5">
            <h2 className="card-title">My alerts</h2>
          </header>
          <ul className="divide-y divide-line">
            {queued.map((q) => (
              <li key={q.id} className="flex items-center gap-2 px-4 py-2.5 text-[13px]">
                <Clock className="h-4 w-4 text-amber-600" />
                <span className="flex-1">Waiting for connection · queued {fmtRelative(q.createdAt)}</span>
                <Badge tone="amber">Queued</Badge>
              </li>
            ))}
            {alerts.slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-center gap-2 px-4 py-2.5 text-[13px]">
                <Siren className={clsx('h-4 w-4', a.status === 'active' ? 'text-red-600' : 'text-ink-muted')} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-ink">{a.incidentType}</span>
                  <span className="block text-2xs text-ink-muted">
                    {fmtDateTime(a.at)}
                    {a.jobId ? ` · ${a.jobId}` : ''}
                    {a.acknowledgedAt ? ` · acknowledged ${fmtRelative(a.acknowledgedAt)}` : ''}
                  </span>
                </span>
                <Badge tone={a.status === 'active' ? 'red' : a.status === 'acknowledged' ? 'amber' : 'green'}>{a.status === 'active' ? 'Awaiting acknowledgement' : a.status === 'acknowledged' ? 'Acknowledged' : 'Resolved'}</Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-center text-2xs text-ink-muted">Emergency contact on file: {user.emergencyContact ?? 'Branch coordinator'} (demo data)</p>
    </div>
  );
}
