import { describe, expect, it } from 'vitest';
import type { Customer, ServiceCode } from '@/data/types';
import { SERVICES, buildTariffs } from '@/data/seed/reference';
import { generateSeed } from '@/data/seed';
import { validateOrder, type OrderInput } from './jobs';
import { needsTonnage, quote } from './pricing';

const AT = '2026-12-15T00:00:00.000Z';
const tariffs = buildTariffs(Date.parse(AT));
const line = (code: ServiceCode, qty: { tonnage?: number; boxCount?: number } = {}) => quote({ serviceCodes: [code], tariffs, services: SERVICES, quotedAt: AT, ...qty }).lines[0];

describe('tariffs: the per-unit table supplied in December 2026', () => {
  it('has the price and unit of every row of the table', () => {
    const table = Object.fromEntries(tariffs.map((t) => [t.serviceCode, [t.tiers[0].price, t.unitLabel]]));
    expect(table).toEqual({
      CTR: [736_920, 'box'],
      COAL: [101_326_500, 'survey'],
      STF: [2_947_680, 'box'],
      LPG: [73_692_000, 'transfer'],
      BUNKER: [18_423_000, 'survey'],
      TANK: [22_107_600, 'survey'],
      DRAFT: [18_423_000, 'survey'],
      LIQQ: [13_817_250, 'survey'],
      PRELOAD: [22_107_600, 'survey'],
      LASH: [18_423_000, 'survey'],
      HOLD: [9_211_500, 'survey'],
      HIRE: [33_161_400, 'survey'],
      TALLY: [353_722, 'survey'],
      PNI: [64_480_500, 'survey'],
      LNG: [184_230_000, 'transfer'],
    });
    expect(tariffs.every((t) => t.tiers.length === 1 && !t.minCharge)).toBe(true);
  });

  it('prices coal sampling, liquid cargo Q&Q and cargo tally per survey, whatever the tonnage', () => {
    for (const code of ['COAL', 'LIQQ', 'TALLY'] as const) {
      expect(line(code, { tonnage: 300 })).toMatchObject({ qty: 1, unit: 'survey' });
      expect(line(code, { tonnage: 55_000 }).amount).toBe(line(code, { tonnage: 300 }).amount);
    }
    expect(line('COAL', { tonnage: 50_250 }).amount).toBe(101_326_500);
  });

  it('prices the container services per box', () => {
    expect(line('CTR', { boxCount: 4 })).toMatchObject({ qty: 4, unit: 'box', unitPrice: 736_920, amount: 2_947_680 });
    expect(line('STF', { boxCount: 2 })).toMatchObject({ qty: 2, unit: 'box', amount: 5_895_360 });
  });

  it('applies the key-account contract rate, then VAT', () => {
    const q = quote({ serviceCodes: ['CTR'], boxCount: 4, tariffs, services: SERVICES, quotedAt: AT, customer: { accountTier: 'Key Account' } as Customer });
    expect(q.subtotal).toBe(2_947_680 - 147_384);
    expect(q.tax).toBe(Math.round(q.subtotal * 0.11));
    expect(q.total).toBe(q.subtotal + q.tax);
  });

  it('still requires the cargo quantity (MT) on coal, liquid cargo and tally orders', () => {
    expect(SERVICES.filter(needsTonnage).map((s) => s.code).sort()).toEqual(['COAL', 'LIQQ', 'TALLY']);
    const db = generateSeed('clean');
    const order = (serviceCodes: ServiceCode[], tonnage?: number): OrderInput => ({
      customerId: 'CUS-BBE',
      serviceCodes,
      vesselId: Object.keys(db.vessels)[0],
      locationId: Object.keys(db.locations)[0],
      cargo: { type: 'Coal', description: 'Steam coal in bulk' },
      tonnage,
    } as OrderInput);
    expect(validateOrder(db, order(['COAL']))).toContain('Coal Sampling: cargo quantity (MT) is required');
    expect(validateOrder(db, order(['COAL'], 50_000)).some((e) => /cargo quantity/.test(e))).toBe(false);
    expect(validateOrder(db, order(['DRAFT'])).some((e) => /cargo quantity/.test(e))).toBe(false);
  });
});
