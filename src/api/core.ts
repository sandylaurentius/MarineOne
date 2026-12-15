/**
 * Virtual backend core: actor context, audit log, notifications and the
 * simulated integration layer (eProject, SIMLAB, e-Certificate, ERP,
 * AIS feed, DEV sync). Integrations are SIMULATED: nothing leaves the browser.
 */
import type { ActivityLog, IntegrationMessage, IntegrationSystem, Notification, RoleKey, User } from '@/data/types';
import type { Tx } from '@/store/db';
import { nowIso, nowMs } from '@/lib/clock';
import { uid } from '@/lib/ids';
import { ROLES } from '@/data/seed/reference';

export interface Actor {
  id: string;
  name: string;
  role: RoleKey | 'system' | 'integration';
  app: ActivityLog['app'];
}

export const SYSTEM_ACTOR: Actor = { id: 'system', name: 'Marine One', role: 'system', app: 'SYSTEM' };
export const INTEGRATION_ACTOR: Actor = { id: 'integration', name: 'Integration layer', role: 'integration', app: 'INTEGRATION' };
/** Updates that SIMLAB pushes back (progress, results, COA) are logged under this actor. */
export const SIMLAB_ACTOR: Actor = { id: 'simlab', name: 'SIMLAB (simulated)', role: 'integration', app: 'INTEGRATION' };

/** Placeholder numbers while a system is unreachable; the integration retry replaces them. */
export const PENDING_ERP_SYNC = 'PENDING-ERP-SYNC';
export const PENDING_SIMLAB_SYNC = 'PENDING-SIMLAB-SYNC';

export function actorOf(user: User, app: ActivityLog['app']): Actor {
  return { id: user.id, name: user.name, role: user.role, app };
}

export class ApiError extends Error {
  details?: string[];
  constructor(message: string, details?: string[]) {
    super(message);
    this.name = 'ApiError';
    this.details = details;
  }
}

export function assert(cond: unknown, message: string, details?: string[]): asserts cond {
  if (!cond) throw new ApiError(message, details);
}

export function logAct(tx: Tx, actor: Actor, action: string, entityType: string, entityId: string, jobId?: string, details?: string, at = nowIso()) {
  const a: ActivityLog = {
    id: uid('ACT'),
    at,
    actorId: actor.id === 'system' || actor.id === 'integration' ? undefined : actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    app: actor.app,
    action,
    entityType,
    entityId,
    jobId,
    details,
  };
  tx.put('activity', a);
  return a;
}

export function notifyTx(tx: Tx, n: Omit<Notification, 'id' | 'at' | 'readBy'>, at = nowIso()) {
  const rec: Notification = { id: uid('NTF'), at, readBy: [], ...n };
  tx.put('notifications', rec);
  return rec;
}

/** Record a simulated integration call. Returns false when the target system is in simulated outage (message queued). */
export function integrate(tx: Tx, system: IntegrationSystem, direction: IntegrationMessage['direction'], endpoint: string, event: string, jobId: string | undefined, payload: Record<string, unknown>): boolean {
  const down = tx.meta.integrationOutage.includes(system);
  const msg: IntegrationMessage = {
    id: uid('INT'),
    at: nowIso(),
    system,
    direction,
    endpoint,
    event,
    jobId,
    status: down ? 'queued' : 'success',
    latencyMs: down ? 0 : Math.round(90 + Math.random() * 600),
    payload: JSON.stringify({ ...payload, simulated: true }),
  };
  tx.put('integrations', msg);
  return !down;
}

export const hoursSince = (iso?: string) => (iso ? (nowMs() - Date.parse(iso)) / 3_600_000 : NaN);

/** Role-based permission check (roles & permissions from the role matrix). */
export function can(role: Actor['role'] | undefined, perm: string): boolean {
  if (!role) return false;
  if (role === 'system' || role === 'integration') return true;
  const r = ROLES.find((x) => x.id === role);
  if (!r) return false;
  if (r.permissions.includes(perm)) return true;
  const base = perm.split(':')[0];
  return perm.includes(':') && r.permissions.includes(base);
}

export const PERM_ROLE_HINT: Record<string, string> = {
  orders: 'Operations Coordinator',
  dispatch: 'Operations Coordinator',
  operations: 'Operations Coordinator',
  complaints: 'Operations Coordinator',
  equipment: 'Operations Coordinator',
  close: 'Operations Coordinator or QA/QC Reviewer',
  qa: 'QA/QC Reviewer',
  lab: 'Laboratory Officer',
  billing: 'Finance Officer',
  sim: 'Customer',
  field: 'Marine Surveyor',
};

export function requirePerm(actor: Actor, perm: string) {
  if (!can(actor.role, perm)) {
    const roleName = ROLES.find((r) => r.id === actor.role)?.name ?? actor.role;
    throw new ApiError(`Not permitted for ${roleName}`, [`This action requires the ${PERM_ROLE_HINT[perm.split(':')[0]] ?? perm} role. Use the role switcher to continue the demo.`]);
  }
}
