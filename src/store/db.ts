/**
 * The shared "server" database for demo mode.
 * All three apps (Command Center, SIM portal, DEV field app) read and write
 * the same collections. Every write goes through commit(), which
 *  1. applies the change in memory (UI updates immediately),
 *  2. persists the changed records to IndexedDB,
 *  3. broadcasts the change to other open tabs / device-preview frames.
 */
import { create } from 'zustand';
import type { CollectionName, Collections, DbMeta, ServerDB } from '@/data/types';
import { loadServerDb, persistBatch, replaceServerDb, recordKey, type PersistBatch } from './persistence';
import { setClockOffset } from '@/lib/clock';
import { withLang } from '@/i18n/lang';

export const SCHEMA_VERSION = 10;

interface StoreState {
  db: ServerDB | null;
  status: 'loading' | 'ready' | 'error';
  error?: string;
  rev: number;
  lastPersistError?: string;
}

export const useStore = create<StoreState>(() => ({ db: null, status: 'loading', rev: 0 }));

export function getDB(): ServerDB {
  const db = useStore.getState().db;
  if (!db) throw new Error('Database not ready');
  return db;
}

type Rec<C extends CollectionName> = Collections[C][string];

export class Tx {
  private base: ServerDB;
  private changed: Partial<Record<CollectionName, Record<string, unknown>>> = {};
  private upserts = new Map<string, { c: CollectionName; v: { id: string } }>();
  private deletes = new Map<string, { c: CollectionName; id: string }>();
  private metaDraft: DbMeta | null = null;

  constructor(base: ServerDB) {
    this.base = base;
  }

  private coll<C extends CollectionName>(c: C): Record<string, Rec<C>> {
    return (this.changed[c] ?? this.base[c]) as Record<string, Rec<C>>;
  }
  private writable<C extends CollectionName>(c: C): Record<string, Rec<C>> {
    if (!this.changed[c]) this.changed[c] = { ...(this.base[c] as Record<string, unknown>) };
    return this.changed[c] as Record<string, Rec<C>>;
  }

  get<C extends CollectionName>(c: C, id: string | undefined): Rec<C> | undefined {
    if (!id) return undefined;
    return this.coll(c)[id];
  }
  must<C extends CollectionName>(c: C, id: string): Rec<C> {
    const r = this.get(c, id);
    if (!r) throw new Error(`${c} ${id} not found`);
    return r;
  }
  all<C extends CollectionName>(c: C): Rec<C>[] {
    return Object.values(this.coll(c));
  }
  put<C extends CollectionName>(c: C, v: Rec<C>): Rec<C> {
    const w = this.writable(c);
    const id = (v as { id: string }).id;
    w[id] = v;
    const k = recordKey(c, id);
    this.deletes.delete(k);
    this.upserts.set(k, { c, v: v as { id: string } });
    return v;
  }
  patch<C extends CollectionName>(c: C, id: string, partial: Partial<Rec<C>>): Rec<C> {
    const cur = this.must(c, id);
    const next = { ...(cur as object), ...(partial as object) } as Rec<C>;
    return this.put(c, next);
  }
  del<C extends CollectionName>(c: C, id: string) {
    const w = this.writable(c);
    delete w[id];
    const k = recordKey(c, id);
    this.upserts.delete(k);
    this.deletes.set(k, { c, id });
  }
  get meta(): DbMeta {
    return this.metaDraft ?? this.base.meta;
  }
  setMeta(partial: Partial<DbMeta>) {
    this.metaDraft = { ...this.meta, ...partial };
  }
  nextSeq(kind: keyof DbMeta['seq']): number {
    const seq = { ...this.meta.seq, [kind]: this.meta.seq[kind] + 1 };
    this.setMeta({ seq });
    return seq[kind];
  }
  isEmpty() {
    return this.upserts.size === 0 && this.deletes.size === 0 && !this.metaDraft;
  }
  result(): { next: ServerDB; batch: PersistBatch } {
    const next = { ...this.base, ...(this.changed as Partial<ServerDB>) } as ServerDB;
    if (this.metaDraft) next.meta = this.metaDraft;
    return {
      next,
      batch: {
        upserts: [...this.upserts.values()],
        deletes: [...this.deletes.values()],
        meta: this.metaDraft ?? undefined,
      },
    };
  }
}

/* ---------- cross-tab sync ---------- */

type Msg =
  | { type: 'commit'; from: string; batch: PersistBatch }
  | { type: 'reset'; from: string };

const TAB_ID = Math.random().toString(36).slice(2);
let channel: BroadcastChannel | null = null;
function getChannel() {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('marine-one-db');
    channel.onmessage = (ev: MessageEvent<Msg>) => {
      const msg = ev.data;
      if (!msg || msg.from === TAB_ID) return;
      if (msg.type === 'commit') applyRemote(msg.batch);
      if (msg.type === 'reset') void reloadFromStorage();
    };
  }
  return channel;
}

function applyRemote(batch: PersistBatch) {
  const db = useStore.getState().db;
  if (!db) return;
  const changed: Partial<Record<CollectionName, Record<string, unknown>>> = {};
  for (const u of batch.upserts) {
    if (!changed[u.c]) changed[u.c] = { ...(db[u.c] as Record<string, unknown>) };
    changed[u.c]![u.v.id] = u.v;
  }
  for (const d of batch.deletes) {
    if (!changed[d.c]) changed[d.c] = { ...(db[d.c] as Record<string, unknown>) };
    delete changed[d.c]![d.id];
  }
  const next = { ...db, ...(changed as Partial<ServerDB>) } as ServerDB;
  if (batch.meta) next.meta = batch.meta;
  useStore.setState((s) => ({ db: next, rev: s.rev + 1 }));
}

const resetListeners = new Set<() => void>();
export function onDemoReset(fn: () => void) {
  resetListeners.add(fn);
  return () => resetListeners.delete(fn);
}

async function reloadFromStorage() {
  const db = await loadServerDb();
  if (db) {
    setClockOffset(db.meta.clockOffsetMs);
    useStore.setState((s) => ({ db, status: 'ready', rev: s.rev + 1 }));
    resetListeners.forEach((fn) => fn());
  }
}

/* ---------- persistence queue (ordered) ---------- */

let persistChain: Promise<void> = Promise.resolve();
function queuePersist(batch: PersistBatch) {
  persistChain = persistChain
    .then(() => persistBatch(batch))
    .catch((err) => {
      console.error('[Marine One] persist failed', err);
      useStore.setState({ lastPersistError: String(err) });
    });
}
export function flushPersistence() {
  return persistChain;
}

/** Apply a set of changes atomically. Returns whatever the mutator returns. */
export function commit<T>(fn: (tx: Tx) => T): T {
  const db = getDB();
  const tx = new Tx(db);
  // Text stored in records (notifications, activity, messages) is written in English; the UI translates it on display.
  const out = withLang('en', () => fn(tx));
  if (tx.isEmpty()) return out;
  const { next, batch } = tx.result();
  useStore.setState((s) => ({ db: next, rev: s.rev + 1 }));
  queuePersist(batch);
  getChannel()?.postMessage({ type: 'commit', from: TAB_ID, batch } satisfies Msg);
  return out;
}

/* ---------- init & reset ---------- */

async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (locks?.request) return locks.request(name, () => fn()) as Promise<T>;
  return fn();
}

export async function initStore(seedFactory: (mode: DbMeta['demoMode']) => ServerDB) {
  getChannel();
  try {
    const db = await withLock('marine-one-init', async () => {
      let loaded = await loadServerDb();
      if (!loaded || loaded.meta.schemaVersion !== SCHEMA_VERSION) {
        loaded = seedFactory('presubmitted');
        await replaceServerDb(loaded);
      }
      return loaded;
    });
    setClockOffset(db.meta.clockOffsetMs);
    useStore.setState((s) => ({ db, status: 'ready', rev: s.rev + 1 }));
  } catch (err) {
    console.error(err);
    useStore.setState({ status: 'error', error: err instanceof Error ? err.message : String(err) });
  }
}

export async function resetDemo(seedFactory: (mode: DbMeta['demoMode']) => ServerDB, mode: DbMeta['demoMode']) {
  await persistChain;
  const db = seedFactory(mode);
  await withLock('marine-one-init', () => replaceServerDb(db));
  setClockOffset(db.meta.clockOffsetMs);
  useStore.setState((s) => ({ db, status: 'ready', rev: s.rev + 1 }));
  resetListeners.forEach((fn) => fn());
  getChannel()?.postMessage({ type: 'reset', from: TAB_ID } satisfies Msg);
}
