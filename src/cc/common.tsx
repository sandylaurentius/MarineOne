import { createContext, useContext } from 'react';
import { Lock } from 'lucide-react';
import type { User } from '@/data/types';
import { actorOf, can, PERM_ROLE_HINT, type Actor } from '@/api/core';
import { login } from '@/store/session';
import { useStore } from '@/store/db';

export const CCUserContext = createContext<User | null>(null);

export function useCCUser(): User {
  const u = useContext(CCUserContext);
  if (!u) throw new Error('No Command Center session');
  return u;
}

export function useCCActor(): Actor {
  return actorOf(useCCUser(), 'CC');
}

export function useCan(perm: string): boolean {
  return can(useCCUser().role, perm);
}

const PERSONA_FOR_PERM: Record<string, string> = {
  orders: 'u-ops-01',
  dispatch: 'u-ops-01',
  operations: 'u-ops-01',
  complaints: 'u-ops-01',
  equipment: 'u-ops-01',
  close: 'u-ops-01',
  qa: 'u-qa-01',
  lab: 'u-lab-01',
  billing: 'u-fin-01',
};

/** Inline hint shown instead of an action the current role may not perform, with one-click role switch. */
export function SwitchRoleHint({ perm, compact }: { perm: string; compact?: boolean }) {
  const db = useStore((s) => s.db);
  const pid = PERSONA_FOR_PERM[perm.split(':')[0]];
  const persona = pid ? db?.users[pid] : undefined;
  return (
    <span className={compact ? 'inline-flex items-center gap-1.5 text-xs text-ink-muted' : 'inline-flex flex-wrap items-center gap-2 rounded-md border border-dashed border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-muted'}>
      <Lock className="h-3.5 w-3.5" /> Requires {PERM_ROLE_HINT[perm.split(':')[0]] ?? perm}
      {persona && (
        <button
          className="font-semibold text-ocean hover:underline"
          onClick={() => login('cc', persona.id)}
        >
          Switch to {persona.name}
        </button>
      )}
    </span>
  );
}
