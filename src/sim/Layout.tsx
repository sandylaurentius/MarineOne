import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { FilePlus2, FileText, LayoutDashboard, ListChecks, MessageSquareWarning } from 'lucide-react';
import { useSessionUser, APP_OF_ROLE } from '@/store/session';
import { useStore } from '@/store/db';
import { BrandLockup } from '@/ui/Logo';
import { NotificationBell } from '@/ui/Notifications';
import { RoleSwitcher } from '@/ui/RoleSwitcher';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { useMediaQuery } from '@/ui/hooks';
import { SimUserContext } from './common';
import { LangToggle } from '@/i18n/LangToggle';

const NAV = [
  { to: '/sim', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
  { to: '/sim/request', label: 'Request service', short: 'Request', icon: FilePlus2 },
  { to: '/sim/jobs', label: 'Track my jobs', short: 'Jobs', icon: ListChecks },
  { to: '/sim/documents', label: 'Documents & invoices', short: 'Documents', icon: FileText },
  { to: '/sim/complaints', label: 'Complaints', short: 'Support', icon: MessageSquareWarning },
];

export default function SimLayout() {
  const user = useSessionUser('sim');
  const loc = useLocation();
  // Below lg the portal uses the bottom tab bar: the top navigation does not fit beside the brand and user menu.
  const mobile = useMediaQuery('(max-width: 1023px)');
  const customer = useStore((s) => (user?.customerId ? s.db?.customers[user.customerId] : undefined));
  if (!user || APP_OF_ROLE[user.role] !== 'sim') return <Navigate to={`/login?app=sim&next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (!customer) return <div className="p-6 text-sm text-ink-muted">Customer account not found for {user.name}.</div>;

  return (
    <SimUserContext.Provider value={user}>
      <div className="flex min-h-full flex-col bg-canvas">
        <header className="sticky top-0 z-40 border-b border-line bg-white">
          <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-4 px-4">
            <BrandLockup app="SIM · Customer Portal" compact={mobile} />
            {!mobile && (
              <nav className="ml-4 flex h-full items-stretch gap-1">
                {NAV.map((n) => (
                  <NavLink key={n.to} to={n.to} end={n.end} title={n.label} className={({ isActive }) => clsx('inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-2 text-[13px] font-medium transition-colors xl:px-3', isActive ? 'border-ocean text-navy' : 'border-transparent text-ink-soft hover:text-navy')}>
                    <n.icon className="h-4 w-4" />
                    {n.short}
                  </NavLink>
                ))}
              </nav>
            )}
            <div className="ml-auto flex items-center gap-2">
              <LangToggle className="hidden sm:inline-flex" />
              <NotificationBell user={user} app="sim" />
              <RoleSwitcher user={user} app="sim" nameClassName="hidden md:block lg:hidden xl:block" />
            </div>
          </div>
        </header>
        <main className={clsx('mx-auto w-full max-w-[1280px] flex-1 px-4 py-5', mobile && 'pb-24')}>
          <ErrorBoundary resetKey={loc.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
        {!mobile && (
          <footer className="border-t border-line bg-white px-4 py-3 text-center text-2xs text-ink-muted">
            Marine One SIM portal – demonstration environment. All data is simulated; documents carry a DEMO watermark and are not valid certificates.
          </footer>
        )}
        {mobile && (
          <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white">
            <div className="flex h-[60px] items-stretch justify-around">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => clsx('flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium', isActive ? 'text-ocean-700' : 'text-ink-soft')}>
                  <n.icon className="h-5 w-5" />
                  {n.short}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </div>
    </SimUserContext.Provider>
  );
}
