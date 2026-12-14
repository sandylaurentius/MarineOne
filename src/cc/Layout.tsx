import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import {
  Activity,
  BarChart3,
  ClipboardList,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  MessageSquareWarning,
  PanelLeft,
  Plug,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Ship,
  Users,
  X,
} from 'lucide-react';
import { useStore } from '@/store/db';
import { useSessionUser } from '@/store/session';
import { APP_OF_ROLE } from '@/store/session';
import { BrandLockup } from '@/ui/Logo';
import { NotificationBell } from '@/ui/Notifications';
import { RoleSwitcher } from '@/ui/RoleSwitcher';
import { useMediaQuery, useNow } from '@/ui/hooks';
import { fmtWeekdayDate, fmtTime } from '@/lib/format';
import { CCUserContext } from './common';
import { Navigate } from 'react-router-dom';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { LangToggle } from '@/i18n/LangToggle';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Gauge;
  code?: string;
  count?: (db: NonNullable<ReturnType<typeof useStore.getState>['db']>) => number;
  alert?: boolean;
}

const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Overview',
    items: [
      { to: '/cc/dashboard', label: 'Executive Dashboard', icon: LayoutDashboard, code: 'A1' },
      { to: '/cc/map', label: 'National Operations Map', icon: MapIcon, code: 'A2' },
    ],
  },
  {
    group: 'Operations',
    items: [
      { to: '/cc/orders', label: 'Order Hub', icon: ClipboardList, code: 'A3', count: (db) => Object.values(db.jobs).filter((j) => j.status === 'new').length },
      { to: '/cc/vessels', label: 'Vessel Intelligence', icon: Ship, code: 'A4' },
      { to: '/cc/dispatch', label: 'Dispatch', icon: Users, code: 'A5', count: (db) => Object.values(db.jobs).filter((j) => j.status === 'confirmed').length },
      { to: '/cc/operations', label: 'Survey Operations', icon: Activity, code: 'A6', count: (db) => Object.values(db.sosAlerts).filter((s) => s.status === 'active').length, alert: true },
    ],
  },
  {
    group: 'Quality',
    items: [
      { to: '/cc/lab', label: 'Laboratory · SIMLAB', icon: FlaskConical, code: 'A7', count: (db) => Object.values(db.labSamples).filter((s) => s.status !== 'coa_issued').length },
      { to: '/cc/qa', label: 'QA/QC Review', icon: ShieldCheck, code: 'A8', count: (db) => Object.values(db.jobs).filter((j) => j.status === 'qa_review').length },
    ],
  },
  {
    group: 'Commercial',
    items: [
      { to: '/cc/billing', label: 'Billing · ERP Pranata', icon: Receipt, code: 'A9', count: (db) => Object.values(db.jobs).filter((j) => j.status === 'certified').length },
      { to: '/cc/complaints', label: 'Customer Complaints', icon: MessageSquareWarning, count: (db) => Object.values(db.complaints).filter((c) => c.status === 'open' || c.status === 'in_progress').length },
    ],
  },
  {
    group: 'Performance',
    items: [
      { to: '/cc/excellence', label: 'Operational Excellence', icon: BarChart3, code: 'A10' },
      { to: '/cc/integrations', label: 'Integration Monitor', icon: Plug },
      { to: '/cc/settings', label: 'Settings & Master Data', icon: Settings },
    ],
  },
];

export default function CCLayout() {
  const user = useSessionUser('cc');
  const loc = useLocation();
  const db = useStore((s) => s.db)!;
  const isDesktop = useMediaQuery('(min-width: 1280px)');
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => setMobileOpen(false), [loc.pathname]);

  if (!user || APP_OF_ROLE[user.role] !== 'cc') return <Navigate to={`/login?app=cc&next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  const narrow = !isDesktop && !isMobile ? true : collapsed;
  const outage = db.meta.integrationOutage;

  const sidebar = (mobile: boolean) => (
    <nav className={clsx('flex h-full flex-col bg-navy text-white', mobile ? 'w-[260px]' : narrow ? 'w-[64px]' : 'w-[236px]')}>
      <div className={clsx('flex h-14 shrink-0 items-center border-b border-white/10', narrow && !mobile ? 'justify-center px-2' : 'justify-between px-4')}>
        {narrow && !mobile ? <span className="font-heading text-sm font-bold tracking-widest">M1</span> : <BrandLockup white compact app="Command Center" />}
        {mobile && (
          <button className="icon-btn text-white/70 hover:bg-white/10 hover:text-white" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto py-3">
        {NAV.map((g) => (
          <div key={g.group} className="mb-3">
            {(!narrow || mobile) && <div className="px-4 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40">{g.group}</div>}
            {g.items.map((it) => {
              const Icon = it.icon;
              const n = it.count?.(db) ?? 0;
              return (
                <NavLink
                  key={it.to}
                  to={it.to}
                  title={it.label}
                  className={({ isActive }) =>
                    clsx('relative mx-2 flex items-center gap-2.5 rounded-md text-[13px] font-medium transition-colors', narrow && !mobile ? 'justify-center px-0 py-2.5' : 'px-2.5 py-2', isActive ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white')
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute left-0 top-1.5 h-[calc(100%-12px)] w-[3px] rounded-r bg-teal-400" />}
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      {(!narrow || mobile) && <span className="flex-1 truncate">{it.label}</span>}
                      {n > 0 && (!narrow || mobile) && <span className={clsx('rounded-full px-1.5 text-[10px] font-bold leading-[18px]', it.alert ? 'bg-red-500 text-white' : 'bg-white/15 text-white')}>{n}</span>}
                      {n > 0 && narrow && !mobile && <span className={clsx('absolute right-2 top-1.5 h-2 w-2 rounded-full', it.alert ? 'bg-red-500' : 'bg-teal-400')} />}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>
      {(!narrow || mobile) && (
        <div className="border-t border-white/10 px-4 py-3 text-[11px] leading-snug text-white/50">
          Demo environment · simulated integrations
          {outage.length > 0 && <div className="mt-1 font-semibold text-amber-300">Outage simulated: {outage.join(', ')}</div>}
        </div>
      )}
    </nav>
  );

  return (
    <CCUserContext.Provider value={user}>
      {/* min-h-full (not h-full): the wrapper must grow with the page so the sticky sidebar stays pinned while scrolling. */}
      <div className="flex min-h-full">
        {!isMobile && <aside className="sticky top-0 h-screen shrink-0">{sidebar(false)}</aside>}
        {isMobile && mobileOpen && (
          <div className="fixed inset-0 z-[75] flex bg-navy-900/40" onMouseDown={(e) => e.target === e.currentTarget && setMobileOpen(false)}>
            {sidebar(true)}
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-white/95 px-3 backdrop-blur md:px-4">
            {isMobile ? (
              <button className="icon-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </button>
            ) : (
              isDesktop && (
                <button className="icon-btn" onClick={() => setCollapsed((c) => !c)} aria-label="Toggle sidebar">
                  <PanelLeft className="h-[18px] w-[18px]" />
                </button>
              )
            )}
            <GlobalSearch />
            <div className="ml-auto flex items-center gap-1.5">
              <DemoClock />
              <LangToggle className="hidden sm:inline-flex" />
              <NotificationBell user={user} app="cc" />
              <RoleSwitcher user={user} app="cc" />
            </div>
          </header>
          <main className="min-w-0 flex-1 px-3 py-4 md:px-5 md:py-5">
            <ErrorBoundary resetKey={loc.pathname}>
              <Outlet />
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </CCUserContext.Provider>
  );
}

function DemoClock() {
  const t = useNow(10_000);
  return (
    <div className="hidden text-right leading-tight lg:block" title="Demo clock: anchored to Monday 13 December 2027, real time of day (WIB)">
      <div className="num text-[13px] font-semibold text-navy">{fmtTime(t)} WIB</div>
      <div className="text-2xs text-ink-muted">{fmtWeekdayDate(t)}</div>
    </div>
  );
}

function GlobalSearch() {
  const db = useStore((s) => s.db)!;
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fn = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', fn);
    return () => window.removeEventListener('mousedown', fn);
  }, []);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s+/g, ' ');
    if (s.length < 2) return [];
    const out: { label: string; sub: string; to: string }[] = [];
    const compact = s.replace(/[\s-]/g, '');
    for (const j of Object.values(db.jobs)) {
      const v = db.vessels[j.vesselId];
      const hit = j.id.toLowerCase().includes(s) || j.id.replace(/-/g, '').toLowerCase().includes(compact) || v?.name.toLowerCase().includes(s) || (j.containers ?? []).some((c) => c.number.replace(/[\s-]/g, '').toLowerCase().includes(compact)) || j.customerRef?.toLowerCase().includes(s) || db.customers[j.customerId]?.name.toLowerCase().includes(s);
      if (hit) out.push({ label: j.id, sub: `${db.services[j.serviceCodes[0]]?.shortName} · ${v?.name ?? ''} · ${db.customers[j.customerId]?.name ?? ''}`, to: `/cc/orders/${j.id}` });
      if (out.length > 7) break;
    }
    for (const v of Object.values(db.vessels)) {
      if (out.length > 9) break;
      if (v.name.toLowerCase().includes(s) || v.imo.includes(s)) out.push({ label: v.name, sub: `Vessel · IMO ${v.imo} (simulated)`, to: `/cc/vessels/${v.id}` });
    }
    for (const inv of Object.values(db.invoices)) {
      if (out.length > 10) break;
      if (inv.invoiceNo.toLowerCase().includes(s)) out.push({ label: inv.invoiceNo, sub: `Invoice · ${inv.jobId}`, to: `/cc/billing/${inv.id}` });
    }
    return out.sort((a, b) => b.label.localeCompare(a.label)).slice(0, 10);
  }, [q, db]);
  return (
    <div className="relative w-full max-w-md" ref={ref}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      <input
        className="input h-9 bg-canvas pl-8"
        placeholder="Search Job ID, vessel, container, invoice…"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && results[0]) {
            nav(results[0].to);
            setOpen(false);
            setQ('');
          }
          if (e.key === 'Escape') setOpen(false);
        }}
        aria-label="Global search"
      />
      {open && q.trim().length >= 2 && (
        <div className="absolute left-0 right-0 z-[60] mt-1 overflow-hidden rounded-lg border border-line bg-white shadow-pop">
          {results.length === 0 && <p className="px-3 py-3 text-xs text-ink-muted">No matching job, vessel or invoice</p>}
          {results.map((r) => (
            <button
              key={r.to}
              className="flex w-full flex-col px-3 py-2 text-left hover:bg-canvas"
              onClick={() => {
                nav(r.to);
                setOpen(false);
                setQ('');
              }}
            >
              <span className="num text-[13px] font-semibold text-navy">{r.label}</span>
              <span className="truncate text-2xs text-ink-muted">{r.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
