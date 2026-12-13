import { beforeEach, describe, expect, it, vi } from 'vitest';

// Commits normally persist to IndexedDB and broadcast to other tabs; neither exists in Node.
vi.mock('@/store/persistence', async (orig) => ({ ...(await orig<typeof import('@/store/persistence')>()), persistBatch: async () => {} }));
vi.stubGlobal('BroadcastChannel', undefined);

import type { ExportDoc, ServerDB } from '@/data/types';
import { generateSeed } from '@/data/seed';
import { commit, getDB, useStore } from '@/store/db';
import { nowIso } from '@/lib/clock';
import { ApiError, type Actor } from './core';
import { attachRoiScan, confirmRoiSigned, defaultRoiSignatories, isExportDocComplete, markRoiPrinted, openRoiTx, roiMissing, setRoiSignature, updateRoiParties } from './roi';

const ops: Actor = { id: 'u-ops-03', name: 'Yusuf Hidayat', role: 'ops', app: 'CC' };
const lab: Actor = { id: 'u-lab-01', name: 'Lab officer', role: 'lab', app: 'CC' };
const scan = { id: 'ATT-TEST', name: 'roi-signed.png', sizeKb: 12, type: 'image/png', uploadedAt: '2027-12-13T03:00:00.000Z', uploadedBy: ops.id };

const rois = (db: ServerDB) => Object.values(db.exportDocs).filter((d) => d.type === 'ROI');
const roi = (id: string) => getDB().exportDocs[id] as ExportDoc;
const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e as ApiError;
  }
  throw new Error('expected the action to be refused');
};

describe('ROI defaults', () => {
  it('prefill only the names known in advance', () => {
    const p = defaultRoiSignatories({ surveyorName: 'Agus Prasetyo', vesselName: 'MV Borneo Pride', customerName: 'Borneo Bara Energi (Demo)' });
    expect(p.map((x) => x.role)).toEqual(['Surveyor', 'Master / Chief Officer', 'Shipper / seller representative', 'Buyer / receiver representative']);
    expect(p[0].name).toBe('Agus Prasetyo');
    expect(p.slice(1).every((x) => !x.name && !x.receivedAt)).toBe(true);
  });
});

describe('seeded ROI records', () => {
  const db = generateSeed('presubmitted');

  it('exist for exactly the jobs that have an LS', () => {
    const ls = Object.values(db.exportDocs).filter((d) => d.type === 'LS').map((d) => d.jobId).sort();
    expect(ls.length).toBeGreaterThan(0);
    expect(rois(db).map((d) => d.jobId).sort()).toEqual(ls);
  });

  it('are in a state that matches their job', () => {
    for (const d of rois(db)) {
      const job = db.jobs[d.jobId];
      expect(d.status === 'pending', `${d.id} pending iff field data missing`).toBe(!job.fieldSubmittedAt);
      if (job.status === 'closed') {
        expect(d.status).toBe('signed');
        expect(roiMissing(d)).toEqual([]);
        const last = Math.max(...(d.signatories ?? []).map((s) => Date.parse(s.receivedAt!)));
        expect(Date.parse(d.signedAt!)).toBeGreaterThanOrEqual(last);
        expect(Date.parse(d.printedAt!)).toBeLessThan(last);
      }
      if (d.status !== 'printed' && d.status !== 'signed') expect((d.signatories ?? []).every((s) => !s.receivedAt)).toBe(true);
    }
  });
});

describe('ROI wet-signature workflow', () => {
  let id = '';
  beforeEach(() => {
    useStore.setState({ db: generateSeed('presubmitted'), status: 'ready', rev: 0 });
    id = rois(getDB()).find((d) => d.status === 'draft')!.id;
  });

  it('runs print → signatures → scan → confirm, with no electronic signing or integration message', () => {
    const integrations = Object.keys(getDB().integrations).length;
    expect(errorOf(() => setRoiSignature(ops, id, 0, true)).message).toMatch(/Print the ROI/);
    expect(errorOf(() => confirmRoiSigned(ops, id)).details).toContain('Print the ROI for signing');

    markRoiPrinted(ops, id);
    expect(roi(id).status).toBe('printed');
    expect(roi(id).printedAt).toBeTruthy();

    const n = roi(id).signatories!.length;
    for (let i = 0; i < n - 1; i++) setRoiSignature(ops, id, i, true);
    const missing = errorOf(() => confirmRoiSigned(ops, id)).details ?? [];
    expect(missing.join(' ')).toContain(roi(id).signatories![n - 1].role);
    expect(missing).toContain('Upload the scan of the signed copy');
    expect(isExportDocComplete(roi(id))).toBe(false);

    attachRoiScan(ops, id, scan);
    setRoiSignature(ops, id, n - 1, true);
    confirmRoiSigned(ops, id);
    const done = roi(id);
    expect(done.status).toBe('signed');
    expect(done.signedConfirmedBy).toBe(ops.id);
    expect(done.signedCopy?.name).toBe(scan.name);
    expect(isExportDocComplete(done)).toBe(true);
    expect(Object.keys(getDB().integrations).length).toBe(integrations);

    expect(() => setRoiSignature(ops, id, 0, false)).toThrow(ApiError);
    expect(() => updateRoiParties(ops, id, done.signatories!)).toThrow(ApiError);
  });

  it('clears recorded signatures and the scan when the parties change after printing', () => {
    markRoiPrinted(ops, id);
    setRoiSignature(ops, id, 0, true);
    attachRoiScan(ops, id, scan);
    const parties = roi(id).signatories!.slice(0, 3);
    updateRoiParties(ops, id, [...parties, { role: 'Port authority (KSOP) officer' }]);
    const d = roi(id);
    expect(d.status).toBe('draft');
    expect(d.printedAt).toBeUndefined();
    expect(d.signedCopy).toBeUndefined();
    expect(d.signatories!.every((s) => !s.receivedAt)).toBe(true);
    expect(d.signatories![3].role).toBe('Port authority (KSOP) officer');
  });

  it('refuses invalid party lists and roles without the operations permission', () => {
    expect(errorOf(() => updateRoiParties(ops, id, [{ role: 'Surveyor' }])).details?.join(' ')).toMatch(/at least 2/);
    expect(errorOf(() => updateRoiParties(ops, id, [{ role: 'Surveyor' }, { role: '  ' }])).details).toContain('Every party needs a role');
    expect(errorOf(() => markRoiPrinted(lab, id)).message).toMatch(/Not permitted/);
  });

  it('is opened by field submission and warns operations when a printed ROI is revised', () => {
    const jobId = 'MO-2027-000126';
    const notes = () => Object.values(getDB().notifications).filter((x) => x.jobId === jobId && x.title.includes('ROI'));
    expect(roi(`ROI-${jobId}`).status).toBe('pending');
    commit((tx) => openRoiTx(tx, tx.must('jobs', jobId), nowIso()));
    expect(roi(`ROI-${jobId}`).status).toBe('draft');
    expect(notes().map((x) => x.title)).toEqual([`ROI ready to print – ${jobId}`]);

    markRoiPrinted(ops, `ROI-${jobId}`);
    commit((tx) => openRoiTx(tx, tx.must('jobs', jobId), nowIso()));
    expect(roi(`ROI-${jobId}`).status).toBe('printed');
    expect(notes().some((x) => x.level === 'warning' && x.title.startsWith('Field report revised after the ROI was printed'))).toBe(true);
  });
});
