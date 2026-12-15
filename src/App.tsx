import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useStore } from '@/store/db';
import { isMemoryMode } from '@/store/persistence';
import { Toaster } from '@/ui/toast';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { SucofindoLogo } from '@/ui/Logo';
import { Spinner } from '@/ui/kit';
import Entry from '@/pages/Entry';
import Login from '@/pages/Login';

const CCRoutes = lazy(() => import('@/cc/routes'));
const SimRoutes = lazy(() => import('@/sim/routes'));
const DevRoutes = lazy(() => import('@/dev/routes'));
const Verify = lazy(() => import('@/pages/Verify'));
const DemoGuide = lazy(() => import('@/pages/DemoGuide'));

function Splash({ label = 'Loading Marine One…' }: { label?: string }) {
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-4">
      <SucofindoLogo height={44} />
      <div className="flex items-center gap-2 text-[13px] text-ink-muted">
        <Spinner className="text-ocean" /> {label}
      </div>
    </div>
  );
}

function Boot({ children }: { children: React.ReactNode }) {
  const status = useStore((s) => s.status);
  const error = useStore((s) => s.error);
  const { pathname } = useLocation();
  if (status === 'loading') return <Splash label="Preparing demo database (stored locally in this browser)…" />;
  if (status === 'error')
    return (
      <div className="mx-auto mt-24 max-w-md rounded-lg border border-red-200 bg-white p-6 text-center shadow-card">
        <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-red-500" />
        <h1 className="font-heading text-base font-semibold text-navy">The demo database could not start</h1>
        <p className="mt-1 text-xs text-ink-muted">{error}</p>
        <button
          className="btn btn-primary mt-4"
          onClick={() => {
            indexedDB.deleteDatabase('marine-one-demo');
            location.reload();
          }}
        >
          Clear local demo data and reload
        </button>
      </div>
    );
  // Known only once the database has loaded (opening IndexedDB is asynchronous), so it is checked here, not in App.
  // DEV is a full-height phone layout with its own warning for this (dev/Layout), so the banner is left out there.
  const noStorage = isMemoryMode() && !(pathname === '/dev' || pathname.startsWith('/dev/'));
  return (
    <>
      {noStorage && <div className="bg-amber-100 px-3 py-1 text-center text-xs text-amber-900">Browser storage is unavailable – demo data will not persist after closing this tab.</div>}
      {children}
    </>
  );
}

function RoutedBoundary({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  return <ErrorBoundary resetKey={loc.pathname}>{children}</ErrorBoundary>;
}

export default function App() {
  return (
    <HashRouter>
      <Boot>
        <RoutedBoundary>
          <Suspense fallback={<Splash />}>
            <Routes>
              <Route path="/" element={<Entry />} />
              <Route path="/login" element={<Login />} />
              <Route path="/verify" element={<Verify />} />
              <Route path="/verify/:code" element={<Verify />} />
              <Route path="/demo" element={<DemoGuide />} />
              <Route path="/cc/*" element={<CCRoutes />} />
              <Route path="/sim/*" element={<SimRoutes />} />
              <Route path="/dev/*" element={<DevRoutes />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </RoutedBoundary>
        <Toaster />
      </Boot>
    </HashRouter>
  );
}
