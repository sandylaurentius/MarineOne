import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ChevronDown, ExternalLink, Languages, LogOut, Repeat } from 'lucide-react';
import type { AppKey, User } from '@/data/types';
import { APP_OF_ROLE, HOME_OF_ROLE, login, logout } from '@/store/session';
import { useStore } from '@/store/db';
import { Avatar } from './kit';
import { LangToggle } from '@/i18n/LangToggle';

export const DEMO_PERSONAS = ['u-exec-01', 'u-ops-01', 'u-qa-01', 'u-lab-01', 'u-fin-01', 'u-sv-budi', 'u-sv-agus', 'u-cus-nsl', 'u-cus-bbe'];

const APP_NAME: Record<AppKey, string> = { cc: 'Command Center', sim: 'SIM Customer Portal', dev: 'DEV Field App' };

export function roleName(u: User | undefined, roles = useStore.getState().db?.roles) {
  if (!u) return '';
  return roles?.[u.role]?.name ?? u.role;
}

/** Sign in as a demo persona and go to its home page. */
export function useSwitchTo() {
  const nav = useNavigate();
  return (u: User, path?: string) => {
    const app = APP_OF_ROLE[u.role];
    login(app, u.id);
    nav(path ?? HOME_OF_ROLE[u.role]);
  };
}

/** nameClassName: when the name and role appear beside the avatar (default: from md). */
export function RoleSwitcher({ user, app, dark, nameClassName = 'hidden md:block', chevronClassName }: { user: User; app: AppKey; dark?: boolean; nameClassName?: string; chevronClassName?: string }) {
  const db = useStore((s) => s.db);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const nav = useNavigate();
  const switchTo = useSwitchTo();
  useEffect(() => {
    if (!open) return;
    const fn = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener('mousedown', fn);
    return () => window.removeEventListener('mousedown', fn);
  }, [open]);
  if (!db) return null;
  const personas = DEMO_PERSONAS.map((id) => db.users[id]).filter(Boolean);

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className={clsx('flex items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors', dark ? 'hover:bg-white/10' : 'hover:bg-navy-50')} aria-haspopup="menu" aria-expanded={open}>
        <Avatar name={user.name} size={30} tone={app === 'sim' ? 'ocean' : app === 'dev' ? 'teal' : 'navy'} />
        <span className={clsx('min-w-0 leading-tight', nameClassName)}>
          <span className={clsx('block max-w-[160px] truncate text-[13px] font-semibold', dark ? 'text-white' : 'text-ink')}>{user.name}</span>
          <span className={clsx('block max-w-[160px] truncate text-2xs', dark ? 'text-white/60' : 'text-ink-muted')} title={user.customerId ? db.customers[user.customerId]?.name : undefined}>
            {user.customerId ? db.customers[user.customerId]?.name ?? roleName(user, db.roles) : roleName(user, db.roles)}
          </span>
        </span>
        <ChevronDown className={clsx('h-4 w-4', dark ? 'text-white/60' : 'text-ink-muted', chevronClassName)} />
      </button>
      {open && (
        <div className="absolute right-0 z-[60] mt-2 w-[300px] overflow-hidden rounded-lg border border-line bg-white shadow-pop" role="menu">
          <div className="border-b border-line px-3.5 py-2.5">
            <p className="text-[13px] font-semibold text-ink">{user.name}</p>
            <p className="text-xs text-ink-muted">{user.title}</p>
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-2">
            <span className="inline-flex items-center gap-1 text-2xs font-semibold uppercase tracking-wide text-ink-muted">
              <Languages className="h-3 w-3" /> Language
            </span>
            <LangToggle />
          </div>
          <div className="px-3.5 pb-1 pt-2.5 text-2xs font-semibold uppercase tracking-wide text-ink-muted">
            <Repeat className="mr-1 inline h-3 w-3" /> Switch demo role
          </div>
          <div className="scroll-thin max-h-[340px] overflow-y-auto pb-1">
            {personas.map((p) => {
              const pApp = APP_OF_ROLE[p.role];
              return (
                <div key={p.id} className={clsx('group flex items-center gap-2 px-2', p.id === user.id && 'bg-ocean-50/60')}>
                  <button
                    role="menuitem"
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left hover:bg-canvas"
                    onClick={() => {
                      setOpen(false);
                      switchTo(p);
                    }}
                  >
                    <Avatar name={p.name} size={26} tone={pApp === 'sim' ? 'ocean' : pApp === 'dev' ? 'teal' : 'navy'} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium text-ink">{roleName(p, db.roles)}</span>
                      <span className="block truncate text-2xs text-ink-muted">
                        {p.name} · {APP_NAME[pApp]}
                      </span>
                    </span>
                  </button>
                  <a className="icon-btn h-7 w-7 opacity-0 group-hover:opacity-100" title="Open in a new tab" href={`#/login?as=${p.id}`} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              );
            })}
          </div>
          <div className="flex border-t border-line">
            <button className="btn btn-ghost flex-1 rounded-none py-2.5" onClick={() => nav('/')}>
              Entry page
            </button>
            <button
              className="btn btn-ghost flex-1 rounded-none py-2.5 text-red-600 hover:text-red-700"
              onClick={() => {
                logout(app);
                nav('/');
              }}
            >
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
