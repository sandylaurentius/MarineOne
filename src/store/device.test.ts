import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalEvidence } from '@/data/types';

// Count the writes to the browser's storage and let a test make them fail (as when the device is full).
// Node has no IndexedDB, so persistence.ts always runs on its in-memory store here; `memory` decides whether the
// device store is told so (true: as in a browser where IndexedDB cannot be opened).
const io = vi.hoisted(() => ({ fail: false, writes: 0, memory: false }));
vi.mock('./persistence', async (importOriginal) => {
  const real = await importOriginal<typeof import('./persistence')>();
  return {
    ...real,
    isMemoryMode: () => io.memory,
    saveDevice: async (state: Parameters<typeof real.saveDevice>[0]) => {
      io.writes++;
      if (io.fail) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return real.saveDevice(state);
    },
  };
});

import { addLocalEvidence, enqueue, ensurePersistentStorage, loadDeviceFor, saveDeviceNow, setLocalStatus, updateDraft, useDevice } from './device';
import { loadDevice, requestPersistentStorage } from './persistence';

const SV = 'u-sv-test';
const AT = '2026-12-15T02:00:00.000Z';

const photo = (id: string): LocalEvidence => ({
  id,
  jobId: 'MO-TEST-1',
  surveyorId: SV,
  category: 'overview',
  object: 'Vessel overview',
  notes: '',
  capturedAt: AT,
  gpsSource: 'simulated',
  hash: 'ab'.repeat(32),
  width: 1280,
  height: 960,
  sizeKb: 240,
  thumb: '',
  hasBlob: true,
  annotated: false,
  syncStatus: 'pending',
});

beforeEach(async () => {
  io.fail = false;
  io.memory = false;
  // offline, so nothing is sent: these tests are about what is on the device
  useDevice.setState({ navOnline: false, saveError: undefined, savedAt: undefined });
  await loadDeviceFor(SV, true);
});

describe('DEV device: queued work survives the app being killed', () => {
  it('writes a queued SOS to storage before confirming, without waiting for the 350 ms batch', async () => {
    const saved = await enqueue('sos.raise', undefined, { at: AT }, 'EMERGENCY SOS', 1);
    expect(saved).toBe(true);
    expect((await loadDevice(SV))?.queue.map((q) => q.type)).toEqual(['sos.raise']);
    expect(useDevice.getState().savedAt).toBeTruthy();
  });

  it('after the app is reopened, the queue and the time of the last save come back from storage', async () => {
    await enqueue('sos.raise', undefined, { at: AT }, 'EMERGENCY SOS', 1);
    const stored = await loadDevice(SV);
    expect(stored?.savedAt).toBeTruthy();
    useDevice.setState({ state: null, savedAt: undefined }); // as after a restart
    await loadDeviceFor(SV);
    expect(useDevice.getState().state?.queue.map((q) => q.type)).toEqual(['sos.raise']);
    expect(useDevice.getState().savedAt).toBe(stored?.savedAt);
  });

  it('stores a captured photo and its queued upload before confirming', async () => {
    expect(await addLocalEvidence(photo('EV-T1'))).toBe(true);
    const stored = await loadDevice(SV);
    expect(stored?.evidence['EV-T1']?.syncStatus).toBe('pending');
    expect(stored?.queue.map((q) => q.type)).toEqual(['evidence.upload']);
  });

  it('puts changes made in the same handler into one write (report queued + local status)', async () => {
    const before = io.writes;
    const saved = enqueue('job.submit', 'MO-TEST-1', { draft: {}, at: AT });
    setLocalStatus('MO-TEST-1', 'qa_review');
    expect(await saved).toBe(true);
    const stored = await loadDevice(SV);
    expect(stored?.queue[0]?.type).toBe('job.submit');
    expect(stored?.localStatus['MO-TEST-1']).toBe('qa_review');
    expect(io.writes - before).toBe(1);
  });

  it('reports a failed write instead of confirming it, and clears the warning after the next good write', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    io.fail = true;
    expect(await enqueue('sos.raise', undefined, { at: AT }, 'EMERGENCY SOS', 1)).toBe(false);
    expect(useDevice.getState().saveError).toBe('storage is full');
    // still queued in memory, so it is sent if a connection comes back before the app closes
    expect(useDevice.getState().state?.queue).toHaveLength(1);
    io.fail = false;
    expect(await saveDeviceNow()).toBe(true);
    expect(useDevice.getState().saveError).toBeUndefined();
    expect((await loadDevice(SV))?.queue).toHaveLength(1);
    vi.mocked(console.warn).mockRestore();
  });

  it('never confirms "saved on device" when the browser has no usable storage (memory mode)', async () => {
    io.memory = true;
    await loadDeviceFor(SV, true);
    expect(useDevice.getState().saveError).toBe('browser storage is unavailable');
    expect(await enqueue('sos.raise', undefined, { at: AT }, 'EMERGENCY SOS', 1)).toBe(false);
    expect(useDevice.getState().savedAt).toBeUndefined();
    expect(useDevice.getState().saveError).toBe('browser storage is unavailable');
    // still queued in this tab, so it is sent while the app stays open
    expect(useDevice.getState().state?.queue.map((q) => q.type)).toEqual(['sos.raise']);
  });

  it('still batches ordinary edits such as typing: one write after 350 ms, not one per keystroke', async () => {
    vi.useFakeTimers();
    try {
      const before = io.writes;
      updateDraft('MO-TEST-1', (d) => ({ ...d, findings: 'S' }));
      updateDraft('MO-TEST-1', (d) => ({ ...d, findings: 'Se' }));
      updateDraft('MO-TEST-1', (d) => ({ ...d, findings: 'Sea' }));
      await vi.advanceTimersByTimeAsync(300);
      expect(io.writes).toBe(before);
      await vi.advanceTimersByTimeAsync(60);
      expect(io.writes).toBe(before + 1);
      expect((await loadDevice(SV))?.drafts['MO-TEST-1']?.findings).toBe('Sea');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('DEV device: asking the browser to keep the offline data', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports "unsupported" when the browser has no persistent-storage API', async () => {
    vi.stubGlobal('navigator', {});
    expect(await requestPersistentStorage()).toBe('unsupported');
  });

  it('does not ask again when the browser already keeps the data', async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, persist } });
    expect(await requestPersistentStorage()).toBe('granted');
    expect(persist).not.toHaveBeenCalled();
  });

  it('asks once per session, keeps the answer, and asks again only on request', async () => {
    const persist = vi.fn(async () => false);
    vi.stubGlobal('navigator', { storage: { persisted: async () => false, persist, estimate: async () => ({ usage: 5 * 1048576, quota: 512 * 1048576 }) } });
    await ensurePersistentStorage();
    await ensurePersistentStorage();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(useDevice.getState().persist).toBe('denied');
    expect(useDevice.getState().storage).toEqual({ usage: 5 * 1048576, quota: 512 * 1048576 });
    persist.mockResolvedValueOnce(true);
    await ensurePersistentStorage(true);
    expect(persist).toHaveBeenCalledTimes(2);
    expect(useDevice.getState().persist).toBe('granted');
  });
});
