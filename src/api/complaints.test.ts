import { beforeEach, describe, expect, it, vi } from 'vitest';

// Commits normally persist to IndexedDB and broadcast to other tabs; neither exists in Node.
vi.mock('@/store/persistence', async (orig) => ({ ...(await orig<typeof import('@/store/persistence')>()), persistBatch: async () => {} }));
vi.stubGlobal('BroadcastChannel', undefined);

import { generateSeed } from '@/data/seed';
import { getDB, useStore } from '@/store/db';
import type { Actor } from './core';
import { addComplaintMessage, closeComplaint, resolveComplaint } from './complaints';

const ops: Actor = { id: 'u-ops-01', name: 'Dimas Ardiansyah', role: 'ops', app: 'CC' };
const NOTE = 'Close-ups re-taken with a scale bar; EIR re-issued to the shipping line.';

/** Everything a customer can read about a ticket: the shared thread and their own notifications. */
function customerView(id: string) {
  const db = getDB();
  const c = db.complaints[id];
  return JSON.stringify({ thread: c.messages, notifications: Object.values(db.notifications).filter((n) => n.customerId === c.customerId) });
}

describe('resolving a complaint', () => {
  let id: string;
  let customer: Actor;
  beforeEach(() => {
    useStore.setState({ db: generateSeed('presubmitted'), status: 'ready', rev: 0 });
    const c = Object.values(getDB().complaints).find((x) => x.status === 'in_progress')!;
    id = c.id;
    const u = Object.values(getDB().users).find((x) => x.customerId === c.customerId)!;
    customer = { id: u.id, name: u.name, role: 'customer', app: 'SIM' };
  });

  it('keeps the resolution note internal and tells the customer only that it is resolved', () => {
    const notesBefore = Object.keys(getDB().notifications).length;
    resolveComplaint(ops, id, NOTE);
    const c = getDB().complaints[id];
    expect(c.status).toBe('resolved');
    expect(c.resolution).toBe(NOTE);
    expect(c.messages.at(-1)).toMatchObject({ side: 'system', text: 'Marked as resolved by SUCOFINDO' });
    expect(Object.keys(getDB().notifications).length).toBe(notesBefore + 1);
    expect(customerView(id)).toContain(`${c.ticketNo} resolved`);
    expect(customerView(id)).not.toContain('scale bar');
  });

  it('resolves without a note (the note is optional) and records no root cause', () => {
    resolveComplaint(ops, id, '   ');
    const c = getDB().complaints[id];
    expect(c.status).toBe('resolved');
    expect(c.resolution).toBeUndefined();
    expect('rootCause' in c).toBe(false);
    expect(customerView(id)).toContain(`${c.ticketNo} resolved`);
  });

  it('drops an earlier note when a re-opened ticket is resolved again without one', () => {
    resolveComplaint(ops, id, NOTE);
    addComplaintMessage(customer, id, 'The new photos are still too dark.');
    resolveComplaint(ops, id);
    expect(getDB().complaints[id]).toMatchObject({ status: 'resolved', resolution: undefined });
  });

  it('is re-opened by a customer reply and closed once accepted', () => {
    resolveComplaint(ops, id, NOTE);
    addComplaintMessage(customer, id, 'The new photos are still too dark.');
    expect(getDB().complaints[id].status).toBe('in_progress');
    resolveComplaint(ops, id, 'Photos re-shot with flash; sent by reply.');
    closeComplaint(customer, id);
    expect(getDB().complaints[id].status).toBe('closed');
    expect(customerView(id)).not.toContain('scale bar');
    expect(customerView(id)).not.toContain('re-shot with flash');
  });
});

describe('seeded complaints', () => {
  it('never show a resolution note to the customer', () => {
    const db = generateSeed('presubmitted');
    const done = Object.values(db.complaints).filter((c) => c.resolvedAt);
    expect(done.length).toBeGreaterThan(0);
    for (const c of Object.values(db.complaints)) {
      expect('rootCause' in c).toBe(false);
      if (c.resolution) expect(c.resolvedAt, `${c.ticketNo} has a note but is not resolved`).toBeTruthy();
      if (c.resolution) expect(c.messages.some((m) => m.text.includes(c.resolution!))).toBe(false);
    }
  });
});
