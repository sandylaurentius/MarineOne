import { beforeEach, describe, expect, it, vi } from 'vitest';

// Commits normally persist to IndexedDB and broadcast to other tabs; neither exists in Node.
vi.mock('@/store/persistence', async (orig) => ({ ...(await orig<typeof import('@/store/persistence')>()), persistBatch: async () => {} }));
vi.stubGlobal('BroadcastChannel', undefined);

import type { Job } from '@/data/types';
import { generateSeed } from '@/data/seed';
import { getDB, useStore } from '@/store/db';
import { erpErrors, ERP_BIDANG_JASA, ERP_KOMODITI, orderTypeFor, suggestErp } from '@/data/erpMaster';
import { ApiError, PENDING_ERP_SYNC, PENDING_SIMLAB_SYNC, type Actor } from './core';
import { cancelOrder, confirmOrder, createOrder, updateOrder, type OrderInput } from './jobs';
import { LAB_FLOW, simlabAdvance, simulatedResults } from './lab';
import { customerPackage, qaEvaluation } from './qa';
import { setIntegrationOutage } from './system';

const ops: Actor = { id: 'u-ops-01', name: 'Rudi Hartono', role: 'ops', app: 'CC' };
const lab: Actor = { id: 'u-lab-01', name: 'Dewi Puspitasari', role: 'lab', app: 'CC' };
const COAL_ERP = { bidangJasa: 'BJ-KMD', orderType: 'OT-KMD', kelompokKomoditi: 'KK-BTB', objekKomoditi: 'OK-BTB-01' };

const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e as ApiError;
  }
  throw new Error('expected the action to be refused');
};
const msgs = (jobId: string, system: string) => Object.values(getDB().integrations).filter((m) => m.jobId === jobId && m.system === system);
const job = (id: string) => getDB().jobs[id] as Job;

function coalOrder(extra: Partial<OrderInput> = {}): OrderInput {
  return {
    customerId: 'CUS-BBE',
    serviceCodes: ['COAL'],
    vesselId: 'v-sebuku',
    locationId: 'loc-bjm-taboneo',
    cargo: { description: 'Steam coal in bulk', type: 'Steam coal' },
    tonnage: 50_000,
    ...extra,
  };
}

describe('ERP master (demo)', () => {
  it('derives the ERP Order Type from Bidang Jasa only', () => {
    for (const b of ERP_BIDANG_JASA) expect(orderTypeFor(b.code)).toBe(b.orderType);
    expect(orderTypeFor('nope')).toBe('');
  });

  it('suggests a complete, consistent classification for every service', () => {
    for (const code of ['CTR', 'STF', 'COAL', 'DRAFT', 'LPG', 'BUNKER', 'PRELOAD', 'LASH', 'HIRE', 'HOLD', 'TANK', 'LIQQ', 'TALLY', 'LNG', 'PNI'] as const) {
      expect(erpErrors(suggestErp([code])), code).toEqual([]);
    }
    expect(suggestErp(['CTR'], 'Containers')).toEqual({ bidangJasa: 'BJ-MAR', orderType: 'OT-INS', kelompokKomoditi: 'KK-UMM', objekKomoditi: 'OK-UMM-01' });
    // a laboratory service makes it a testing order; the cargo type picks the commodity
    expect(suggestErp(['DRAFT', 'COAL'], 'Nickel ore')).toMatchObject({ bidangJasa: 'BJ-KMD', kelompokKomoditi: 'KK-MNR', objekKomoditi: 'OK-MNR-01' });
    expect(suggestErp(['LNG'], 'Liquefied gas').objekKomoditi).toBe('OK-MGS-02');
    expect(suggestErp([], 'Other')).toEqual({ bidangJasa: undefined, orderType: undefined, kelompokKomoditi: undefined, objekKomoditi: undefined });
  });

  it('rejects incomplete or inconsistent classifications', () => {
    expect(erpErrors(undefined)).toEqual(['Bidang Jasa is required', 'Kelompok Komoditi ERP is required', 'Objek Komoditi ERP is required']);
    expect(erpErrors({ ...COAL_ERP, orderType: 'OT-INS' })).toEqual(['ERP Order Type does not match Bidang Jasa']);
    expect(erpErrors({ ...COAL_ERP, objekKomoditi: 'OK-MNR-01' })).toEqual(['Objek Komoditi ERP does not belong to the selected Kelompok Komoditi ERP']);
    expect(new Set(ERP_KOMODITI.flatMap((k) => k.objects.map((o) => o.code))).size).toBe(ERP_KOMODITI.flatMap((k) => k.objects).length);
  });
});

describe('Order Hub → ERP and SIMLAB', () => {
  beforeEach(() => {
    useStore.setState({ db: generateSeed('presubmitted'), status: 'ready', rev: 0 });
  });

  it('requires the classification for Order Hub orders, not for SIM portal requests', () => {
    expect(errorOf(() => createOrder(ops, coalOrder(), 'order_hub')).details).toContain('Bidang Jasa is required');
    const id = createOrder(ops, coalOrder({ erp: COAL_ERP }), 'order_hub');
    expect(job(id).erp).toEqual(COAL_ERP);
    const featured = job('MO-2027-000128');
    expect(featured.source).toBe('sim_portal');
    expect(featured.erp).toBeUndefined();
  });

  it('confirms with one set of codes: ERP sales order, then the SIMLAB request that carries the ERP order number', () => {
    const id = createOrder(ops, coalOrder({ erp: COAL_ERP }), 'order_hub');
    confirmOrder(ops, id);
    const j = job(id);
    expect(j.status).toBe('confirmed');
    expect(j.erpOrderNo).toMatch(/^ERP-SO-/);
    expect(j.simlabRequestNo).toMatch(/^SL-REQ\/BJM\//);
    const so = msgs(id, 'ERP').find((m) => m.event === 'sales-order.created')!;
    const req = msgs(id, 'SIMLAB').find((m) => m.event === 'analysis-request.created')!;
    const soBody = JSON.parse(so.payload);
    const reqBody = JSON.parse(req.payload);
    for (const k of ['bidangJasa', 'orderType', 'kelompokKomoditi', 'objekKomoditi'] as const) expect(reqBody[k]).toBe(soBody[k]);
    expect(reqBody.erpOrderNo).toBe(j.erpOrderNo);
    expect(reqBody.idempotencyKey).toBe(id);
  });

  it('needs the classification before a SIM portal order can be confirmed, and stores what operations chose', () => {
    const id = 'MO-2027-000128';
    expect(errorOf(() => confirmOrder(ops, id)).message).toMatch(/ERP classification/);
    const erp = { bidangJasa: 'BJ-MAR', orderType: 'OT-INS', kelompokKomoditi: 'KK-UMM', objekKomoditi: 'OK-UMM-01' };
    confirmOrder(ops, id, erp);
    expect(job(id).erp).toEqual(erp);
    expect(job(id).simlabRequestNo).toBeUndefined(); // container survey: no laboratory
    expect(msgs(id, 'SIMLAB')).toHaveLength(0);
  });

  it('queues during an outage and fills the numbers in on restore, sending the ERP number on to SIMLAB', () => {
    const id = createOrder(ops, coalOrder({ erp: COAL_ERP }), 'order_hub');
    setIntegrationOutage(ops, 'ERP', true);
    confirmOrder(ops, id);
    expect(job(id).erpOrderNo).toBe(PENDING_ERP_SYNC);
    expect(JSON.parse(msgs(id, 'SIMLAB')[0].payload).erpOrderNo).toBeNull();
    setIntegrationOutage(ops, 'ERP', false);
    expect(job(id).erpOrderNo).toMatch(/^ERP-SO-/);
    const patch = msgs(id, 'SIMLAB').find((m) => m.event === 'analysis-request.updated')!;
    expect(JSON.parse(patch.payload).erpOrderNo).toBe(job(id).erpOrderNo);

    const id2 = createOrder(ops, coalOrder({ erp: COAL_ERP }), 'order_hub');
    setIntegrationOutage(ops, 'SIMLAB', true);
    confirmOrder(ops, id2);
    expect(job(id2).simlabRequestNo).toBe(PENDING_SIMLAB_SYNC);
    setIntegrationOutage(ops, 'SIMLAB', false);
    expect(job(id2).simlabRequestNo).toMatch(/^SL-REQ\//);
    expect(msgs(id2, 'SIMLAB').every((m) => m.status !== 'queued')).toBe(true);
  });

  it('keeps ERP and SIMLAB in step when a confirmed order is edited or cancelled', () => {
    const id = createOrder(ops, coalOrder({ erp: COAL_ERP }), 'order_hub');
    confirmOrder(ops, id);
    updateOrder(ops, id, coalOrder({ serviceCodes: ['DRAFT'], erp: { bidangJasa: 'BJ-MAR', orderType: 'OT-INS', kelompokKomoditi: 'KK-BTB', objekKomoditi: 'OK-BTB-01' } }));
    expect(msgs(id, 'ERP').map((m) => m.event)).toContain('sales-order.updated');
    expect(msgs(id, 'SIMLAB').map((m) => m.event)).toContain('analysis-request.cancelled');
    expect(job(id).simlabRequestNo).toBeUndefined();
    cancelOrder(ops, id, 'Customer postponed the vessel');
    expect(msgs(id, 'ERP').map((m) => m.event)).toContain('sales-order.cancelled');
  });
});

describe('SIMLAB progress and COA', () => {
  beforeEach(() => {
    useStore.setState({ db: generateSeed('presubmitted'), status: 'ready', rev: 0 });
  });

  const sampleInTesting = () => Object.values(getDB().labSamples).find((s) => s.status === 'testing')!;

  it('seeds samples whose progress events follow the SIMLAB flow, with results only after the COA', () => {
    const db = getDB();
    for (const s of Object.values(db.labSamples)) {
      expect(s.events.map((e) => e.status)).toEqual(LAB_FLOW.slice(0, LAB_FLOW.indexOf(s.status) + 1));
      expect(s.simlabRequestNo, s.id).toBe(db.jobs[s.jobId].simlabRequestNo);
      const res = Object.values(db.labResults).find((r) => r.sampleId === s.id);
      expect(!!res, s.id).toBe(s.status === 'coa_issued');
    }
    expect(Object.values(db.labSamples).some((s) => s.status === 'verification')).toBe(true);
  });

  it('only moves on SIMLAB updates; the COA moves the job to QA/QC with results and the document', () => {
    const s = sampleInTesting();
    expect(errorOf(() => simlabAdvance(ops, s.id)).message).toMatch(/Not permitted/);
    simlabAdvance(lab, s.id);
    expect(getDB().labSamples[s.id].status).toBe('verification');
    expect(qaEvaluation(getDB(), s.jobId).items.find((i) => i.key === 'lab')?.ok).toBe(false);
    simlabAdvance(lab, s.id);
    const after = getDB().labSamples[s.id];
    expect(after.status).toBe('coa_issued');
    expect(after.coaNo).toMatch(/^COA\//);
    expect(job(s.jobId).status).toBe('qa_review');
    const res = Object.values(getDB().labResults).find((r) => r.sampleId === s.id)!;
    expect(res.values).toEqual(simulatedResults(s));
    expect(getDB().reports[`RPT-${s.jobId}-COA`].title).toMatch(/issued by SIMLAB/);
    expect(qaEvaluation(getDB(), s.jobId).items.find((i) => i.key === 'lab')?.ok).toBe(true);
    expect(errorOf(() => simlabAdvance(lab, s.id)).message).toMatch(/already issued/);
    const pkg = customerPackage(getDB(), job(s.jobId));
    expect(pkg.find((p) => p.key === 'coa')).toMatchObject({ source: 'SIMLAB', state: 'ready', released: false });
  });

  it('pauses while SIMLAB is unreachable', () => {
    const s = sampleInTesting();
    setIntegrationOutage(ops, 'SIMLAB', true);
    expect(errorOf(() => simlabAdvance(lab, s.id)).message).toMatch(/unreachable/);
    setIntegrationOutage(ops, 'SIMLAB', false);
    simlabAdvance(lab, s.id);
    expect(getDB().labSamples[s.id].status).toBe('verification');
  });

  it('gives the same simulated results for the same sample', () => {
    const s = { id: 'SMP-MO-2027-000126', type: 'coal' as const };
    const a = simulatedResults(s);
    expect(simulatedResults(s)).toEqual(a);
    expect(a.FC).toBeCloseTo(100 - a.IM - a.Ash - a.VM, 1);
    expect(a['GCV (gar)']).toBe(Math.round((a['GCV (adb)'] * (100 - a.TM)) / (100 - a.IM)));
  });
});
