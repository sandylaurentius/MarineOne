import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, ChevronDown, ShieldCheck } from 'lucide-react';
import type { AppKey, RoleKey, User } from '@/data/types';
import { useStore } from '@/store/db';
import { APP_OF_ROLE, HOME_OF_ROLE, login } from '@/store/session';
import { BrandLockup } from '@/ui/Logo';
import { Avatar } from '@/ui/kit';
import { LangToggle } from '@/i18n/LangToggle';

const APP_TITLE: Record<AppKey, string> = { cc: 'Command Center', sim: 'SIM Customer Portal', dev: 'DEV Field App' };
const APP_ROLES: Record<AppKey, RoleKey[]> = { cc: ['executive', 'ops', 'qaqc', 'lab', 'finance'], sim: ['customer'], dev: ['surveyor'] };
const PRIMARY = new Set(['u-exec-01', 'u-ops-01', 'u-qa-01', 'u-lab-01', 'u-fin-01', 'u-sv-budi', 'u-sv-agus', 'u-cus-nsl', 'u-cus-bbe']);

export default function Login() {
  const db = useStore((s) => s.db)!;
  const [params] = useSearchParams();
  const nav = useNavigate();
  const as = params.get('as');
  const next = params.get('next');
  const app = (params.get('app') as AppKey) || 'cc';
  const [showAll, setShowAll] = useState(false);

  const signIn = (u: User) => {
    const a = APP_OF_ROLE[u.role];
    login(a, u.id);
    nav(next && next.startsWith(`/${a}`) ? next : HOME_OF_ROLE[u.role], { replace: true });
  };

  useEffect(() => {
    if (as && db.users[as]) signIn(db.users[as]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [as]);

  const roles = APP_ROLES[app] ?? APP_ROLES.cc;
  const users = Object.values(db.users).filter((u) => roles.includes(u.role));
  const primary = users.filter((u) => PRIMARY.has(u.id)).sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role));
  const others = users.filter((u) => !PRIMARY.has(u.id));

  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      <aside className="flex flex-col justify-between bg-navy px-8 py-8 text-white lg:w-[420px]">
        <div>
          <BrandLockup white app={APP_TITLE[app]} />
          <h1 className="mt-10 font-heading text-2xl font-bold leading-snug text-white">{app === 'dev' ? 'Capture in the Field. Verify with Confidence. Deliver Faster.' : 'One Platform. One Job ID. Seamless Marine Services.'}</h1>
          <p className="mt-3 text-sm leading-relaxed text-white/70">
            {app === 'cc' && 'Sign in with a demo role. Each role sees the modules and actions it is permitted to use; switch roles at any time from the user menu.'}
            {app === 'sim' && 'Customers see only their own orders and documents released after QA/QC approval.'}
            {app === 'dev' && 'Field surveyors receive digital work orders, complete the safety checklist and capture verified evidence – online or offline.'}
          </p>
        </div>
        <div className="mt-8 flex items-start gap-2 rounded-md bg-white/5 p-3 text-xs text-white/70">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
          Demo sign-in without passwords. Production deployment would use SUCOFINDO single sign-on (not part of this prototype).
        </div>
      </aside>
      <main className="flex-1 px-5 py-8 lg:px-12">
        <div className="mx-auto max-w-xl">
          <div className="mb-6 flex items-center justify-between gap-3">
            <Link to="/" className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted hover:text-navy">
              <ArrowLeft className="h-3.5 w-3.5" /> Entry page
            </Link>
            <LangToggle />
          </div>
          <div className="mb-4 flex gap-1.5">
            {(Object.keys(APP_TITLE) as AppKey[]).map((a) => (
              <button key={a} className={clsx('chip', a === app && 'chip-active')} onClick={() => nav(`/login?app=${a}`, { replace: true })}>
                {APP_TITLE[a]}
              </button>
            ))}
          </div>
          <h2 className="font-heading text-xl font-semibold text-navy">Sign in to {APP_TITLE[app]}</h2>
          <p className="mb-4 mt-1 text-[13px] text-ink-muted">Choose a demo user.</p>
          <div className="space-y-2">
            {primary.map((u) => (
              <UserRow key={u.id} u={u} roleName={db.roles[u.role]?.name} onClick={() => signIn(u)} highlight />
            ))}
          </div>
          {others.length > 0 && (
            <div className="mt-4">
              <button className="btn btn-ghost btn-sm" onClick={() => setShowAll((s) => !s)}>
                <ChevronDown className={clsx('h-3.5 w-3.5 transition-transform', showAll && 'rotate-180')} /> {showAll ? 'Hide' : 'Show'} other demo users ({others.length})
              </button>
              {showAll && (
                <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {others.map((u) => (
                    <UserRow key={u.id} u={u} roleName={db.roles[u.role]?.name} onClick={() => signIn(u)} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function UserRow({ u, roleName, onClick, highlight }: { u: User; roleName?: string; onClick: () => void; highlight?: boolean }) {
  const app = APP_OF_ROLE[u.role];
  return (
    <button onClick={onClick} className={clsx('card flex w-full items-center gap-3 text-left transition hover:border-ocean-200 hover:shadow-pop', highlight ? 'p-3.5' : 'p-2.5')}>
      <Avatar name={u.name} size={highlight ? 38 : 30} tone={app === 'sim' ? 'ocean' : app === 'dev' ? 'teal' : 'navy'} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-ink">{highlight ? roleName : u.name}</span>
        <span className="block truncate text-xs text-ink-muted">{highlight ? `${u.name} · ${u.persona ?? u.title}` : u.title}</span>
      </span>
      <ArrowRight className="h-4 w-4 text-ink-muted" />
    </button>
  );
}
