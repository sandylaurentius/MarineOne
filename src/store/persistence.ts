/**
 * Local persistence for demo mode.
 * IndexedDB holds every record (one row per record, key "collection|id"),
 * binary evidence blobs, and the per-surveyor DEV device state.
 * If IndexedDB is unavailable the app falls back to memory (data then lasts
 * only for the session, and the UI says so).
 */
import { openDB, type IDBPDatabase } from 'idb';
import type { CollectionName, DbMeta, DeviceState, ServerDB } from '@/data/types';
import { COLLECTIONS } from '@/data/types';

const DB_NAME = 'marine-one-demo';
const DB_VERSION = 1;

interface RecordRow {
  c: CollectionName;
  v: { id: string };
}

let dbPromise: Promise<IDBPDatabase> | null = null;
let memoryMode = false;
const mem = {
  records: new Map<string, RecordRow>(),
  kv: new Map<string, unknown>(),
  blobs: new Map<string, Blob>(),
  devices: new Map<string, DeviceState>(),
};

export function isMemoryMode() {
  return memoryMode;
}

function getDb(): Promise<IDBPDatabase> | null {
  if (memoryMode) return null;
  if (!dbPromise) {
    if (typeof indexedDB === 'undefined') {
      memoryMode = true;
      return null;
    }
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('records')) db.createObjectStore('records');
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
        if (!db.objectStoreNames.contains('devices')) db.createObjectStore('devices');
      },
    }).catch((err) => {
      console.warn('[Marine One] IndexedDB unavailable, using memory mode', err);
      memoryMode = true;
      throw err;
    });
  }
  return dbPromise;
}

async function withDb<T>(fn: (db: IDBPDatabase) => Promise<T>, fallback: () => T): Promise<T> {
  const p = getDb();
  if (!p) return fallback();
  try {
    const db = await p;
    return await fn(db);
  } catch (err) {
    if (memoryMode) return fallback();
    throw err;
  }
}

export const recordKey = (c: string, id: string) => `${c}|${id}`;

export function emptyCollections(): Omit<ServerDB, 'meta'> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const c of COLLECTIONS) out[c] = {};
  return out as unknown as Omit<ServerDB, 'meta'>;
}

export async function loadServerDb(): Promise<ServerDB | null> {
  return withDb(
    async (db) => {
      const meta = (await db.get('kv', 'meta')) as DbMeta | undefined;
      if (!meta) return null;
      const out = emptyCollections() as unknown as Record<string, Record<string, unknown>>;
      const rows = (await db.getAll('records')) as RecordRow[];
      for (const row of rows) {
        if (!out[row.c]) continue;
        out[row.c][row.v.id] = row.v;
      }
      return { ...(out as unknown as Omit<ServerDB, 'meta'>), meta };
    },
    () => {
      const meta = mem.kv.get('meta') as DbMeta | undefined;
      if (!meta) return null;
      const out = emptyCollections() as unknown as Record<string, Record<string, unknown>>;
      for (const row of mem.records.values()) out[row.c][row.v.id] = row.v;
      return { ...(out as unknown as Omit<ServerDB, 'meta'>), meta };
    },
  );
}

export interface PersistBatch {
  upserts: { c: CollectionName; v: { id: string } }[];
  deletes: { c: CollectionName; id: string }[];
  meta?: DbMeta;
}

export async function persistBatch(batch: PersistBatch): Promise<void> {
  return withDb(
    async (db) => {
      const tx = db.transaction(['records', 'kv'], 'readwrite');
      const rs = tx.objectStore('records');
      for (const u of batch.upserts) rs.put({ c: u.c, v: u.v } satisfies RecordRow, recordKey(u.c, u.v.id));
      for (const d of batch.deletes) rs.delete(recordKey(d.c, d.id));
      if (batch.meta) tx.objectStore('kv').put(batch.meta, 'meta');
      await tx.done;
    },
    () => {
      for (const u of batch.upserts) mem.records.set(recordKey(u.c, u.v.id), { c: u.c, v: u.v });
      for (const d of batch.deletes) mem.records.delete(recordKey(d.c, d.id));
      if (batch.meta) mem.kv.set('meta', batch.meta);
    },
  );
}

export async function replaceServerDb(db: ServerDB): Promise<void> {
  return withDb(
    async (idb) => {
      const tx = idb.transaction(['records', 'kv', 'blobs', 'devices'], 'readwrite');
      const rs = tx.objectStore('records');
      await rs.clear();
      await tx.objectStore('blobs').clear();
      await tx.objectStore('devices').clear();
      for (const c of COLLECTIONS) {
        const coll = db[c] as Record<string, { id: string }>;
        for (const id in coll) rs.put({ c, v: coll[id] } satisfies RecordRow, recordKey(c, id));
      }
      tx.objectStore('kv').put(db.meta, 'meta');
      await tx.done;
    },
    () => {
      mem.records.clear();
      mem.blobs.clear();
      mem.devices.clear();
      for (const c of COLLECTIONS) {
        const coll = db[c] as Record<string, { id: string }>;
        for (const id in coll) mem.records.set(recordKey(c, id), { c, v: coll[id] });
      }
      mem.kv.set('meta', db.meta);
    },
  );
}

/* ---------- blobs (evidence photos) ---------- */

export async function putBlob(key: string, blob: Blob): Promise<void> {
  return withDb(
    async (db) => {
      await db.put('blobs', blob, key);
    },
    () => {
      mem.blobs.set(key, blob);
    },
  );
}
export async function getBlob(key: string): Promise<Blob | undefined> {
  return withDb(
    async (db) => (await db.get('blobs', key)) as Blob | undefined,
    () => mem.blobs.get(key),
  );
}
export async function deleteBlob(key: string): Promise<void> {
  return withDb(
    async (db) => {
      await db.delete('blobs', key);
    },
    () => {
      mem.blobs.delete(key);
    },
  );
}

/* ---------- DEV device state ---------- */

export async function loadDevice(surveyorId: string): Promise<DeviceState | undefined> {
  return withDb(
    async (db) => (await db.get('devices', surveyorId)) as DeviceState | undefined,
    () => mem.devices.get(surveyorId),
  );
}
export async function saveDevice(state: DeviceState): Promise<void> {
  return withDb(
    async (db) => {
      await db.put('devices', state, state.surveyorId);
    },
    () => {
      mem.devices.set(state.surveyorId, state);
    },
  );
}
/* ---------- keeping the data when the device runs low on space ---------- */

/**
 * granted: the browser keeps this site's data until the user clears it.
 * denied: the browser may delete it when the device runs low on space (best-effort storage).
 * unsupported: the browser has no persistent-storage API.
 */
export type PersistStatus = 'checking' | 'granted' | 'denied' | 'unsupported';
export interface StorageUse {
  usage: number;
  quota: number;
}

/**
 * Ask the browser to keep this site's storage (navigator.storage.persist). Browsers decide differently:
 * Chromium answers by itself from how the site is used (for example installed to the home screen), Firefox asks
 * the user. Nothing here can force a yes.
 */
export async function requestPersistentStorage(): Promise<PersistStatus> {
  const sm = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (!sm || typeof sm.persist !== 'function') return 'unsupported';
  try {
    if (typeof sm.persisted === 'function' && (await sm.persisted())) return 'granted';
    return (await sm.persist()) ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

/** The browser's estimate of the space this site uses and may use, if it gives one. */
export async function storageEstimate(): Promise<StorageUse | undefined> {
  const sm = typeof navigator === 'undefined' ? undefined : navigator.storage;
  if (!sm || typeof sm.estimate !== 'function') return undefined;
  try {
    const e = await sm.estimate();
    return typeof e.usage === 'number' && typeof e.quota === 'number' && e.quota > 0 ? { usage: e.usage, quota: e.quota } : undefined;
  } catch {
    return undefined;
  }
}

export async function clearDevices(): Promise<void> {
  return withDb(
    async (db) => {
      await db.clear('devices');
    },
    () => {
      mem.devices.clear();
    },
  );
}
