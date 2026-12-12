/**
 * Demo authentication. Each app (Command Center, SIM portal, DEV) keeps its own
 * session so the three can be open side by side as different users.
 * Device-preview frames add ?frame=<name> to keep a separate DEV session.
 */
import { create } from 'zustand';
import type { AppKey, User } from '@/data/types';
import { useStore } from './db';

const frame = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('frame') : null;
export const FRAME = frame;
const keyFor = (app: AppKey) => `mo.session.${app}${frame ? `@${frame}` : ''}`;

type Sessions = Record<AppKey, string | null>;

function read(): Sessions {
  const get = (a: AppKey) => {
    try {
      return localStorage.getItem(keyFor(a));
    } catch {
      return null;
    }
  };
  return { cc: get('cc'), sim: get('sim'), dev: get('dev') };
}

export const useSessions = create<Sessions>(() => read());

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key && e.key.startsWith('mo.session.')) useSessions.setState(read());
  });
}

export function login(app: AppKey, userId: string) {
  try {
    localStorage.setItem(keyFor(app), userId);
  } catch {
    /* private mode */
  }
  useSessions.setState({ [app]: userId } as Partial<Sessions>);
}

export function logout(app: AppKey) {
  try {
    localStorage.removeItem(keyFor(app));
  } catch {
    /* ignore */
  }
  useSessions.setState({ [app]: null } as Partial<Sessions>);
}

export function useSessionUser(app: AppKey): User | undefined {
  const id = useSessions((s) => s[app]);
  return useStore((s) => (id && s.db ? s.db.users[id] : undefined));
}

export function getSessionUser(app: AppKey): User | undefined {
  const id = useSessions.getState()[app];
  const db = useStore.getState().db;
  return id && db ? db.users[id] : undefined;
}

/** Which app a role signs in to. */
export const APP_OF_ROLE: Record<User['role'], AppKey> = {
  executive: 'cc',
  ops: 'cc',
  qaqc: 'cc',
  lab: 'cc',
  finance: 'cc',
  surveyor: 'dev',
  customer: 'sim',
};

/** Landing page for each role inside its app. */
export const HOME_OF_ROLE: Record<User['role'], string> = {
  executive: '/cc/dashboard',
  ops: '/cc/orders',
  qaqc: '/cc/qa',
  lab: '/cc/lab',
  finance: '/cc/billing',
  surveyor: '/dev',
  customer: '/sim',
};
