import { useNavigate, Link } from 'react-router-dom';
import clsx from 'clsx';
import { AlertTriangle, BellRing, Calculator, Camera, ChevronRight, CloudOff, CloudUpload, Container, History, PlayCircle, Siren, Smartphone } from 'lucide-react';
import { isOnline, useDevice } from '@/store/device';
import { useStore } from '@/store/db';
import { nowMs, wibParts } from '@/lib/clock';
import { fmtRelative, fmtWeekdayDate } from '@/lib/format';
import { useNow } from '@/ui/hooks';
import { toast } from '@/ui/toast';
import { Badge } from '@/ui/kit';
import { useDevUser, useDeviceState, type WorkOrderView } from './common';
import { ACTIVE, WorkOrderCard, evalView, useWorkOrderViews } from './Jobs';
import { nextStepFor, servicesOf, useServices } from './bits';

export default function DevHome() {
  const user = useDevUser();
  const nav = useNavigate();
  const state = useDeviceState()!;
  const online = useDevice((s) => isOnline(s.state));
  const saveError = useDevice((s) => s.saveError);
  const views = useWorkOrderViews();
  const services = useServices();
  const branch = useStore((s) => (user.branchId ? s.db?.branches[user.branchId] : undefined));
  const now = useNow(60_000);
  const hour = wibParts(now).hours;
  const greet = hour >= 4 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 18 ? 'Good afternoon' : 'Good evening';
  const active = views.filter((v) => ACTIVE.includes(v.status));
  const newOnes = views.filter((v) => v.status === 'assigned');
  const revisions = views.filter((v) => v.status === 'revision');
  const failed = state.queue.filter((q) => q.status === 'failed');
  const submittedToday = views.filter((v) => v.snap.job.fieldSubmittedAt && nowMs() - Date.parse(v.snap.job.fieldSubmittedAt) < 24 * 3600_000).length;

  const goTo = (v: WorkOrderView | undefined, fallbackMsg: string) => {
    if (!v) {
      toast.info(fallbackMsg);
      return nav('/dev/jobs');
    }
    if (v.status === 'assigned') return nav(`/dev/jobs/${v.snap.job.id}`);
    if (v.status === 'accepted') return nav(`/dev/jobs/${v.snap.job.id}/safety`);
    const step = nextStepFor(v, services, evalView(v, services).items);
    nav(step?.to ?? `/dev/jobs/${v.snap.job.id}`);
  };

  const startSurvey = () => {
    const pick = revisions[0] ?? active.find((v) => v.status === 'in_progress') ?? active.find((v) => v.status === 'accepted') ?? newOnes[0];
    goTo(pick, 'No active work order – new assignments appear automatically.');
  };
  const openEir = () => {
    const ctr = active.filter((v) => servicesOf(services, v.snap.job.serviceCodes).some((s) => s.module === 'eir'));
    const pick = ctr.find((v) => v.status === 'in_progress' || v.status === 'revision') ?? ctr.find((v) => v.status === 'accepted') ?? ctr[0];
    if (!pick) {
      toast.info('No container survey assigned', 'The Digital EIR opens from a container survey work order.');
      return nav('/dev/jobs');
    }
    if (pick.status === 'assigned') return nav(`/dev/jobs/${pick.snap.job.id}`);
    if (pick.status === 'accepted') {
      toast.warning('Safety checklist first', 'Complete the mandatory checklist and check-in to start the EIR.');
      return nav(`/dev/jobs/${pick.snap.job.id}/safety`);
    }
    nav(`/dev/jobs/${pick.snap.job.id}/eir`);
  };

  const actions = [
    { label: 'Start Survey', sub: active.length ? `${active.length} active` : 'No active job', icon: PlayCircle, onClick: startSurvey, tone: 'bg-ocean text-white', iconTone: 'text-white' },
    { label: 'Digital EIR', sub: 'Container condition', icon: Container, onClick: openEir },
    { label: 'Draft Survey Calculator', sub: 'Simulated hydrostatics', icon: Calculator, onClick: () => nav('/dev/calculator') },
    { label: 'Vessel History', sub: 'Constants & past surveys', icon: History, onClick: () => nav('/dev/history') },
    { label: 'Capture Evidence', sub: 'Photo · GPS · hash', icon: Camera, onClick: () => nav('/dev/capture') },
    { label: 'Emergency SOS', sub: 'Demo – no real alert', icon: Siren, onClick: () => nav('/dev/sos'), tone: 'bg-red-50 border-red-200', iconTone: 'text-red-600' },
  ];

  return (
    <div className="mx-auto max-w-[880px] space-y-4 p-3 sm:p-4">
      <section className="card overflow-hidden">
        {/* Phone: greeting on its own row, stats below. Wider screens: side by side. */}
        <div className="flex flex-col gap-3 bg-navy px-4 py-3.5 text-white min-[480px]:flex-row min-[480px]:items-center min-[480px]:justify-between">
          <div className="min-w-0">
            <p className="text-xs text-white/70">{fmtWeekdayDate(now)}</p>
            <h1 className="truncate font-heading text-lg font-semibold text-white">
              {greet}, {user.name.split(' ')[0]}
            </h1>
            <p className="truncate text-xs text-white/70">
              {user.title}
              {branch && !user.title?.includes(branch.name) ? ` · ${branch.name}` : ''} · {user.shift ?? 'Day shift'}
            </p>
          </div>
          <div className="grid shrink-0 grid-cols-3 gap-2 text-center min-[480px]:w-auto">
            <Mini label="Active" value={active.length} />
            <Mini label="To sync" value={state.queue.length} warn={state.queue.length > 0} />
            <Mini label="Sent 24h" value={submittedToday} />
          </div>
        </div>
        {!online && !saveError && (
          <Link to="/dev/sync" className="flex items-center gap-2 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
            <CloudOff className="h-4 w-4" /> Working offline – everything is stored on this device and synchronises automatically.
            <ChevronRight className="ml-auto h-4 w-4" />
          </Link>
        )}
      </section>

      {(newOnes.length > 0 || revisions.length > 0 || failed.length > 0) && (
        <section className="space-y-2">
          {newOnes.map((v) => (
            <Link key={v.snap.job.id} to={`/dev/jobs/${v.snap.job.id}`} className="flex items-center gap-3 rounded-lg border border-ocean-200 bg-ocean-50 px-3 py-2.5 text-ocean-900">
              <BellRing className="h-5 w-5 shrink-0 text-ocean" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">New work order {v.snap.job.id}</p>
                <p className="truncate text-xs">
                  {v.snap.vessel?.name} · {v.snap.locationName} · assigned {fmtRelative(v.snap.job.assignedAt)}
                </p>
              </div>
              <span className="btn-primary btn-sm">Review</span>
            </Link>
          ))}
          {revisions.map((v) => (
            <Link key={v.snap.job.id} to={`/dev/jobs/${v.snap.job.id}`} className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-900">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">Revision requested – {v.snap.job.id}</p>
                <p className="truncate text-xs">{[...v.snap.job.qaComments].reverse().find((c) => c.kind === 'revision')?.text ?? 'See QA/QC comments'}</p>
              </div>
              <ChevronRight className="h-4 w-4" />
            </Link>
          ))}
          {failed.length > 0 && (
            <Link to="/dev/sync" className="flex items-center gap-3 rounded-lg border border-red-200 bg-white px-3 py-2.5 text-red-800">
              <CloudUpload className="h-5 w-5 shrink-0" />
              <p className="flex-1 text-sm font-semibold">{failed.length} sync item(s) rejected – review in Sync center</p>
              <ChevronRight className="h-4 w-4" />
            </Link>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-2 font-heading text-[13px] font-semibold uppercase tracking-wide text-navy">Quick actions</h2>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {actions.map((a) => {
            const Icon = a.icon;
            return (
              <button key={a.label} onClick={a.onClick} className={clsx('card flex min-h-[92px] flex-col items-start justify-between gap-2 p-3 text-left transition active:scale-[0.99]', a.tone ?? 'hover:border-ocean-200')}>
                <Icon className={clsx('h-6 w-6', a.iconTone ?? 'text-ocean')} />
                <span>
                  <span className={clsx('block text-[13.5px] font-semibold leading-tight', a.tone?.includes('text-white') ? 'text-white' : 'text-navy')}>{a.label}</span>
                  <span className={clsx('block text-2xs', a.tone?.includes('text-white') ? 'text-white/75' : 'text-ink-muted')}>{a.sub}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-heading text-[13px] font-semibold uppercase tracking-wide text-navy">My work orders</h2>
          <Link to="/dev/jobs" className="text-xs font-semibold text-ocean">
            View all
          </Link>
        </div>
        {active.length === 0 ? (
          <div className="card p-4 text-sm text-ink-muted">No active work orders. Assignments from Command Center Dispatch appear here immediately.</div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {active.slice(0, 6).map((v) => (
              <WorkOrderCard key={v.snap.job.id} view={v} />
            ))}
          </div>
        )}
      </section>

      <section className="card flex items-center gap-3 p-3 text-xs text-ink-soft">
        <Smartphone className="h-5 w-5 shrink-0 text-ink-muted" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">
            Device {state.deviceId} · DEV 2.0.0-demo <Badge tone="amber">Demo</Badge>
          </p>
          <p>{state.lastSyncAt ? `Last sync ${fmtRelative(state.lastSyncAt)}` : 'Not synced yet'} · work orders downloaded {state.lastDownloadAt ? fmtRelative(state.lastDownloadAt) : '—'}</p>
        </div>
        <Link to="/dev/sync" className="btn-ghost btn-sm">
          Sync center
        </Link>
      </section>
    </div>
  );
}

function Mini({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="min-w-[56px] rounded-md bg-white/10 px-2 py-1.5">
      <div className={clsx('num font-heading text-lg font-semibold leading-none', warn ? 'text-amber-300' : 'text-white')}>{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-wide text-white/65">{label}</div>
    </div>
  );
}
