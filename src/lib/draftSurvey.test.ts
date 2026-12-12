import { describe, expect, it } from 'vitest';
import { computeStage, summarizeSurvey } from './draftSurvey';
import { hydroExact, hydroLookup, hydroTable } from './hydrostatics';
import type { DraftStage } from '@/data/types';

const vessel = {
  lbp: 190,
  beam: 32.26,
  summerDraft: 12.8,
  lightship: 10200,
  draftMarks: { fwdFromFP: 2.39, aftFromAP: 6.08, midFromMid: 0.2 },
  hydro: { cb0: 0.7537, cbk: 0.0857, lcf0: -4.6, lcfk: 0.36, mtc0: 640, mtck: 14 },
};

const stage = (s: DraftStage['stage'], r: number[], density: number, ded: number[]): DraftStage => ({
  stage: s,
  at: new Date().toISOString(),
  readings: { fwdP: r[0], fwdS: r[1], midP: r[2], midS: r[3], aftP: r[4], aftS: r[5] },
  density,
  deductibles: { ballast: ded[0], freshWater: ded[1], fuelOil: ded[2], dieselOil: ded[3], lubOil: ded[4], others: ded[5] },
});

describe('hydrostatics (simulated)', () => {
  it('displacement at summer draft ≈ lightship + DWT', () => {
    const x = hydroExact(vessel, 12.8);
    expect(Math.abs(x.displacement - 67500)).toBeLessThan(150);
  });
  it('table interpolation stays close to the exact model', () => {
    const t = hydroTable(vessel);
    const a = hydroLookup(vessel, 7.437, t);
    const b = hydroExact(vessel, 7.437);
    expect(Math.abs(a.displacement - b.displacement)).toBeLessThan(2);
  });
});

describe('draft survey engine', () => {
  const initial = stage('initial', [4.62, 4.6, 5.71, 5.69, 6.83, 6.85], 1.0185, [16340, 245, 812, 96, 18, 0]);
  const final = stage('final', [11.83, 11.85, 11.92, 11.94, 11.99, 12.01], 1.019, [210, 198, 760, 88, 17, 0]);

  it('level ship: no trim corrections', () => {
    const r = computeStage(vessel, stage('initial', [8, 8, 8, 8, 8, 8], 1.025, [0, 0, 0, 0, 0, 0]));
    expect(r.trueTrim).toBeCloseTo(0, 6);
    expect(r.ftc).toBeCloseTo(0, 6);
    expect(r.stc).toBeCloseTo(0, 6);
    expect(r.densityCorrection).toBeCloseTo(0, 6);
    expect(r.ok).toBe(true);
  });

  it('perpendicular corrections extend the waterline to FP/AP', () => {
    const r = computeStage(vessel, initial);
    // trim by stern: forward draft at FP is smaller than at marks, aft draft at AP is larger
    expect(r.corrF).toBeLessThan(0);
    expect(r.corrA).toBeGreaterThan(0);
    expect(r.trueTrim).toBeGreaterThan(r.apparentTrim);
    expect(r.stc).toBeGreaterThan(0);
  });

  it('rejects missing readings and implausible density', () => {
    const bad = stage('initial', [NaN, 4.6, 5.7, 5.7, 6.8, 6.8], 1.2, [0, 0, 0, 0, 0, 0]);
    const r = computeStage(vessel, bad);
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('demo calibration: constant and cargo in realistic range', () => {
    const s = summarizeSurvey(vessel, [initial, final], 'loading', 50250);
    const i = s.initial!;
    const f = s.final!;
    console.log('INITIAL', { mmm: i.mmm.toFixed(3), trim: i.trueTrim.toFixed(3), disp: i.hydro.displacement.toFixed(1), ftc: i.ftc.toFixed(1), stc: i.stc.toFixed(1), dens: i.displacementDensity.toFixed(1), net: i.netDisplacement.toFixed(1), constant: i.constant.toFixed(1), warn: i.warnings });
    console.log('FINAL', { mmm: f.mmm.toFixed(3), trim: f.trueTrim.toFixed(3), disp: f.hydro.displacement.toFixed(1), ftc: f.ftc.toFixed(1), stc: f.stc.toFixed(1), dens: f.displacementDensity.toFixed(1), net: f.netDisplacement.toFixed(1), constant: f.constant.toFixed(1), warn: f.warnings });
    console.log('CARGO', s.cargo?.toFixed(1), 'diff%', s.blDifferencePct?.toFixed(3), s.warnings);
    expect(i.constant).toBeGreaterThan(150);
    expect(i.constant).toBeLessThan(500);
    expect(s.cargo!).toBeGreaterThan(45000);
  });
});
