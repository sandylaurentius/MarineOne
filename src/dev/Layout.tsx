import { useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Calculator, Camera, ClipboardList, History, Home, MoreHorizontal, RefreshCw, Siren, Wifi, WifiOff, X, Signal } from 'lucide-react';
import { useStore } from '@/store/db';
import { useSessionUser, APP_OF_ROLE } from '@/store/session';
import { ensurePersistentStorage, flushQueue, isOnline, loadDeviceFor, refreshWorkOrders, useDevice, heartbeat } from '@/store/device';
import { NotificationBell } from '@/ui/Notifications';
import { RoleSwitcher } from '@/ui/RoleSwitcher';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { useMediaQuery } from '@/ui/hooks';
import { Spinner } from '@/ui/kit';
import { DevUserContext } from './common';
import { LangToggle } from '@/i18n/LangToggle';

const NAV = [
  { to: '/dev', label: 'Home', icon: Home, end: true },
  { to: '/dev/jobs', label: 'Work orders', icon: ClipboardList },
  { to: '/dev/capture', label: 'Capture', icon: Camera, fab: true },
  { to: '/dev/sync', label: 'Sync', icon: RefreshCw },
  { to: '/dev/more', label: 'More', icon: MoreHorizontal },
];

export default function DevLayout() {
  const user = useSessionUser('dev');
  const loc = useLocation();
  const nav = useNavigate();
  const state = useDevice((s) => s.state);
  const navOnline = useDevice((s) => s.navOnline);
  const syncing = useDevice((s) => s.syncing);
  const saveError = useDevice((s) => s.saveError);
  const tablet = useMediaQuery('(min-width: 900px)');
  const [moreOpen, setMoreOpen] = useState(false);
  const surveyorId = user?.role === 'surveyor' ? user.id : undefined;

  useEffect(() => {
    if (!surveyorId) return;
    void loadDeviceFor(surveyorId);
    // ask the browser to keep the offline data when the device runs low on space (once per session)
    void ensurePersistentStorage();
  }, [surveyorId]);

  // Re-download work orders whenever this surveyor's jobs change on the server
  const sig = useStore((s) => {
    if (!s.db || !surveyorId) return '';
    let out = '';
    for (const j of Object.values(s.db.jobs)) if (j.surveyorId === surveyorId || state?.workOrders[j.id]) out += `${j.id}:${j.status}:${j.updatedAt}:${j.surveyorId ?? ''};`;
    return out;
  });
  const online = state ? isOnline(state) : navOnline;
  useEffect(() => {
    if (state && state.surveyorId === surveyorId && online) {
      refreshWorkOrders();
      void flushQueue();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, online, state?.surveyorId]);

  useEffect(() => {
    if (!surveyorId) return;
    heartbeat();
    const id = window.setInterval(() => {
      heartbeat();
      void flushQueue();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [surveyorId]);

  useEffect(() => {
    setMoreOpen(false);
    document.getElementById('dev-main')?.scrollTo({ top: 0 });
  }, [loc.pathname]);

  if (!user || APP_OF_ROLE[user.role] !== 'dev') return <Navigate to={`/login?app=dev&next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (!state || state.surveyorId !== user.id)
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-ink-muted">
        <Spinner className="text-ocean" /> Loading device data…
      </div>
    );

  const pending = state.queue.length;
  const failed = state.queue.filter((q) => q.status === 'failed').length;
  const conn = !navOnline ? 'offline' : state.simulatedOffline ? 'sim-offline' : state.poorConnectivity ? 'poor' : 'online';
  const connLabel = conn === 'online' ? 'Online' : conn === 'poor' ? 'Weak signal' : conn === 'sim-offline' ? 'Offline (sim.)' : 'Offline';

  const header = (
    <header className="z-40 shrink-0 bg-navy text-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="flex h-14 items-center gap-1.5 px-2.5 sm:gap-2 sm:px-3">
        <div className="min-w-0 flex-1 leading-none">
          {/* On a very narrow screen the wordmark truncates; it never runs under the buttons, and the DEV badge stays whole. */}
          <div className="flex min-w-0 items-center font-heading text-[13px] font-bold tracking-[0.06em] sm:text-[14px] sm:tracking-[0.08em]">
            <span className="min-w-0 truncate">
              MARINE <span className="text-teal-300">ONE</span>
            </span>
            <span className="ml-1 shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider">DEV</span>
          </div>
          {/* Full tagline where it fits; phones show the brand only rather than a truncated sentence. */}
          <div className="mt-1 hidden truncate text-[11px] text-white/60 sm:block">Capture in the Field. Verify with Confidence. Deliver Faster.</div>
        </div>
        {/* Phones show only the icon (the offline banner below says it in words) with the pending count on its corner. */}
        <button onClick={() => nav('/dev/sync')} title={connLabel} className={clsx('relative flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-[11px] font-semibold min-[520px]:px-2.5', conn === 'online' ? 'bg-teal-500/20 text-teal-200' : conn === 'poor' ? 'bg-amber-400/20 text-amber-200' : 'bg-red-500/25 text-red-100')} aria-label="Connectivity and sync">
          {conn === 'online' ? <Wifi className="h-3.5 w-3.5" /> : conn === 'poor' ? <Signal className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span className="hidden min-[520px]:inline">{connLabel}</span>
          {pending > 0 && (
            <span className={clsx('absolute -right-1 -top-1.5 min-w-[18px] rounded-full px-1 text-center text-[10px] leading-[18px] min-[520px]:static min-[520px]:min-w-0 min-[520px]:px-1.5 min-[520px]:leading-4', failed ? 'bg-red-500 text-white' : 'bg-amber-400 text-navy-900 min-[520px]:bg-white/20 min-[520px]:text-current')}>
              {syncing ? <RefreshCw className="inline h-3 w-3 animate-spin" /> : pending}
            </span>
          )}
        </button>
        <button onClick={() => nav('/dev/sos')} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-red-600 px-2 text-[11px] font-bold tracking-wide text-white shadow hover:bg-red-700 sm:px-2.5" aria-label="Emergency SOS">
          <Siren className="h-4 w-4" /> SOS
        </button>
        <LangToggle dark className="hidden sm:inline-flex" />
        <NotificationBell user={user} app="dev" dark />
        <RoleSwitcher user={user} app="dev" dark chevronClassName="hidden sm:block" />
      </div>
      {conn !== 'online' && conn !== 'poor' && !saveError && <div className="bg-amber-400 px-3 py-1 text-center text-[11px] font-semibold text-amber-950">Offline – work is saved on this device and syncs automatically ({pending} pending)</div>}
      {saveError && (
        <div role="alert" className="bg-red-600 px-3 py-1 text-center text-[11px] font-semibold text-white">
          {`Not saved on this device (${saveError}). Keep the app open until everything is synced.`}
        </div>
      )}
    </header>
  );

  return (
    <DevUserContext.Provider value={user}>
      <div className="flex h-[100dvh] flex-col overflow-hidden bg-canvas">
        {header}
        <div className="flex min-h-0 flex-1">
          {tablet && (
            <nav className="flex w-[88px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-line bg-white py-3">
              {[...NAV.filter((n) => n.to !== '/dev/more'), { to: '/dev/history', label: 'History', icon: History }, { to: '/dev/calculator', label: 'Calculator', icon: Calculator }].map((n) => {
                const Icon = n.icon;
                return (
                  <NavLink key={n.to} to={n.to} end={'end' in n ? (n as { end?: boolean }).end : undefined} className={({ isActive }) => clsx('flex w-[72px] flex-col items-center gap-1 rounded-lg py-2 text-[11px] font-medium', isActive ? 'bg-ocean-50 text-ocean-700' : 'text-ink-soft hover:bg-canvas')}>
                    <Icon className="h-5 w-5" />
                    {n.label}
                  </NavLink>
                );
              })}
            </nav>
          )}
          <main id="dev-main" className="relative min-w-0 flex-1 overflow-y-auto overscroll-contain">
            <ErrorBoundary resetKey={loc.pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
        {!tablet && (
          <nav className="safe-bottom relative z-40 shrink-0 border-t border-line bg-white">
            <div className="mx-auto flex h-[64px] max-w-[560px] items-stretch justify-around">
              {NAV.map((n) => {
                const Icon = n.icon;
                if (n.to === '/dev/more')
                  return (
                    <button key={n.to} className={clsx('flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium', moreOpen ? 'text-ocean-700' : 'text-ink-soft')} onClick={() => setMoreOpen((o) => !o)}>
                      <Icon className="h-5 w-5" />
                      {n.label}
                    </button>
                  );
                if (n.fab)
                  return (
                    <NavLink key={n.to} to={n.to} className="flex flex-1 flex-col items-center justify-center">
                      <span className="-mt-6 inline-flex h-14 w-14 items-center justify-center rounded-full bg-ocean text-white shadow-pop ring-4 ring-white">
                        <Icon className="h-6 w-6" />
                      </span>
                      <span className="mt-0.5 text-[10.5px] font-medium text-ink-soft">{n.label}</span>
                    </NavLink>
                  );
                return (
                  <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => clsx('relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium', isActive ? 'text-ocean-700' : 'text-ink-soft')}>
                    <Icon className="h-5 w-5" />
                    {n.label}
                    {n.to === '/dev/sync' && pending > 0 && <span className={clsx('absolute right-[22%] top-2 h-2 w-2 rounded-full', failed ? 'bg-red-500' : 'bg-amber-500')} />}
                  </NavLink>
                );
              })}
            </div>
          </nav>
        )}
        {moreOpen && !tablet && (
          <div className="fixed inset-0 z-[45] bg-navy-900/30" onClick={() => setMoreOpen(false)}>
            <div className="absolute inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] rounded-t-2xl bg-white p-4 shadow-pop" onClick={(e) => e.stopPropagation()}>
              <div className="mb-2 flex items-center justify-between">
                <p className="font-heading text-sm font-semibold text-navy">More</p>
                <button className="icon-btn" onClick={() => setMoreOpen(false)} aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { to: '/dev/calculator', label: 'Draft calculator', icon: Calculator },
                  { to: '/dev/history', label: 'Vessel history', icon: History },
                  { to: '/dev/sos', label: 'Emergency SOS', icon: Siren },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button key={m.to} onClick={() => nav(m.to)} className="flex flex-col items-center gap-1.5 rounded-lg border border-line px-2 py-3 text-xs font-medium text-ink">
                      <Icon className={clsx('h-5 w-5', m.to === '/dev/sos' ? 'text-red-600' : 'text-ocean')} />
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </DevUserContext.Provider>
  );
}
