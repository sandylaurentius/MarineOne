/**
 * Draft survey calculation (demonstration).
 * Calculation sequence modelled on the UN/ECE draught survey code:
 * observed drafts → perpendicular corrections → mean of means (quarter mean)
 * → hydrostatic lookup → 1st & 2nd trim corrections → density correction
 * → deductibles → net displacement → constant / cargo.
 * Uses SIMULATED hydrostatic data (see hydrostatics.ts). Simplified: no
 * keel-thickness, list or squat corrections. Not a certified method.
 */
import type { Deductibles, DraftReadings, DraftStage } from '@/data/types';
import { hydroLookup, hydroTable, RHO_TABLE, type HydroVessel, type HydroRow } from './hydrostatics';

export interface DraftVessel extends HydroVessel {
  lightship: number;
  draftMarks?: { fwdFromFP: number; aftFromAP: number; midFromMid: number };
}

export interface CalcStep {
  key: string;
  label: string;
  formula: string;
  value: number;
  unit: string;
  dp: number;
}

export interface StageResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  meanF: number;
  meanM: number;
  meanA: number;
  apparentTrim: number;
  lbm: number;
  corrF: number;
  corrA: number;
  corrM: number;
  F: number;
  A: number;
  M: number;
  trueTrim: number;
  meanFA: number;
  meanOfMeans: number;
  mmm: number;
  deflection: number;
  deflectionKind: 'hogging' | 'sagging' | 'none';
  hydro: HydroRow & { lower: HydroRow; upper: HydroRow };
  mtcPlus: number;
  mtcMinus: number;
  dmdz: number;
  ftc: number;
  stc: number;
  displacementTrim: number;
  densityCorrection: number;
  displacementDensity: number;
  totalDeductibles: number;
  netDisplacement: number;
  constant: number;
  steps: CalcStep[];
}

export const sumDeductibles = (d: Deductibles) => d.ballast + d.freshWater + d.fuelOil + d.dieselOil + d.lubOil + d.others;

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function validateStage(v: DraftVessel, s: Pick<DraftStage, 'readings' | 'density' | 'deductibles'>): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const rd = s.readings;
  const labels: [keyof DraftReadings, string][] = [
    ['fwdP', 'Forward port'],
    ['fwdS', 'Forward starboard'],
    ['midP', 'Midship port'],
    ['midS', 'Midship starboard'],
    ['aftP', 'Aft port'],
    ['aftS', 'Aft starboard'],
  ];
  for (const [k, label] of labels) {
    const val = rd[k];
    if (!isNum(val)) errors.push(`${label} draft reading is required`);
    else if (val < 0.3 || val > v.summerDraft + 0.5) errors.push(`${label} draft ${val.toFixed(2)} m is outside the plausible range (0.30–${(v.summerDraft + 0.5).toFixed(2)} m)`);
  }
  if (errors.length === 0) {
    const pairs: [number, number, string][] = [
      [rd.fwdP, rd.fwdS, 'forward'],
      [rd.midP, rd.midS, 'midship'],
      [rd.aftP, rd.aftS, 'aft'],
    ];
    for (const [p, st, pos] of pairs) {
      if (Math.abs(p - st) > 0.15) warnings.push(`Port/starboard ${pos} readings differ by ${Math.abs(p - st).toFixed(2)} m – check list and re-read`);
    }
  }
  if (!isNum(s.density)) errors.push('Dock water density is required');
  else if (s.density < 0.99 || s.density > 1.035) errors.push(`Density ${s.density.toFixed(4)} t/m³ is outside 0.9900–1.0350`);
  else if (s.density < 1.0 || s.density > 1.03) warnings.push(`Density ${s.density.toFixed(4)} t/m³ is unusual – verify hydrometer reading`);
  const d = s.deductibles;
  for (const [k, val] of Object.entries(d)) {
    if (!isNum(val)) errors.push(`Deductible "${k}" must be a number`);
    else if (val < 0) errors.push(`Deductible "${k}" cannot be negative`);
  }
  return { errors, warnings };
}

export function computeStage(v: DraftVessel, s: Pick<DraftStage, 'readings' | 'density' | 'deductibles' | 'stage'>): StageResult {
  const { errors, warnings } = validateStage(v, s);
  const rd = s.readings;
  const marks = v.draftMarks ?? { fwdFromFP: 0, aftFromAP: 0, midFromMid: 0 };
  const lbp = v.lbp;
  const steps: CalcStep[] = [];
  const step = (key: string, label: string, formula: string, value: number, unit: string, dp = 3) => {
    steps.push({ key, label, formula, value, unit, dp });
    return value;
  };

  const meanF = step('meanF', 'Mean forward draft (observed)', '(F port + F stbd) / 2', ((rd.fwdP ?? 0) + (rd.fwdS ?? 0)) / 2, 'm');
  const meanM = step('meanM', 'Mean midship draft (observed)', '(M port + M stbd) / 2', ((rd.midP ?? 0) + (rd.midS ?? 0)) / 2, 'm');
  const meanA = step('meanA', 'Mean aft draft (observed)', '(A port + A stbd) / 2', ((rd.aftP ?? 0) + (rd.aftS ?? 0)) / 2, 'm');
  const apparentTrim = step('tApp', 'Apparent trim (by stern +)', 'A obs − F obs', meanA - meanF, 'm');
  const lbm = step('lbm', 'Length between draft marks', 'LBP − dF − dA', lbp - marks.fwdFromFP - marks.aftFromAP, 'm', 2);
  const corrF = step('corrF', 'Forward perpendicular correction', '− t_app × dF / LBM', (-apparentTrim * marks.fwdFromFP) / lbm, 'm', 4);
  const corrA = step('corrA', 'Aft perpendicular correction', '+ t_app × dA / LBM', (apparentTrim * marks.aftFromAP) / lbm, 'm', 4);
  const corrM = step('corrM', 'Midship correction', '− t_app × dM / LBM', (-apparentTrim * marks.midFromMid) / lbm, 'm', 4);
  const F = step('F', 'Corrected forward draft', 'F obs + corrF', meanF + corrF, 'm');
  const A = step('A', 'Corrected aft draft', 'A obs + corrA', meanA + corrA, 'm');
  const M = step('M', 'Corrected midship draft', 'M obs + corrM', meanM + corrM, 'm');
  const trueTrim = step('t', 'True trim (by stern +)', 'A − F', A - F, 'm');
  const meanFA = step('meanFA', 'Mean of forward & aft', '(F + A) / 2', (F + A) / 2, 'm');
  const meanOfMeans = step('mom', 'Mean of means', '((F + A)/2 + M) / 2', (meanFA + M) / 2, 'm');
  const mmm = step('mmm', 'Quarter mean draft (mean of mean of means)', '(F + 6M + A) / 8', (F + 6 * M + A) / 8, 'm');
  const deflection = step('defl', 'Deflection (M − mean F/A)', 'M − (F + A)/2', M - meanFA, 'm');
  const deflectionKind = Math.abs(deflection) < 0.005 ? 'none' : deflection > 0 ? 'sagging' : 'hogging';

  const table = hydroTable(v);
  const hydro = hydroLookup(v, mmm, table);
  step('dispTable', 'Displacement from table at quarter mean (ρ 1.025)', 'interpolate(table, MMM)', hydro.displacement, 't', 1);
  step('tpc', 'TPC at quarter mean', 'interpolate(table, MMM)', hydro.tpc, 't/cm', 3);
  step('lcf', 'LCF from amidships (+aft / −fwd)', 'interpolate(table, MMM)', hydro.lcf, 'm', 3);
  const mtcPlus = step('mtcP', 'MTC at MMM + 0.50 m', 'interpolate(table, MMM + 0.5)', hydroLookup(v, mmm + 0.5, table).mtc, 't·m/cm', 2);
  const mtcMinus = step('mtcM', 'MTC at MMM − 0.50 m', 'interpolate(table, MMM − 0.5)', hydroLookup(v, mmm - 0.5, table).mtc, 't·m/cm', 2);
  const dmdz = step('dmdz', 'dM/dZ', 'MTC₊ − MTC₋', mtcPlus - mtcMinus, 't·m/cm', 2);
  const ftc = step('ftc', '1st trim correction', '100 × t × LCF × TPC / LBP', (100 * trueTrim * hydro.lcf * hydro.tpc) / lbp, 't', 1);
  const stc = step('stc', '2nd trim correction (Nemoto)', '50 × t² × dM/dZ / LBP', (50 * trueTrim * trueTrim * dmdz) / lbp, 't', 1);
  const displacementTrim = step('dispTrim', 'Displacement corrected for trim', 'Δ table + FTC + STC', hydro.displacement + ftc + stc, 't', 1);
  const densityCorrection = step('densCorr', 'Density correction', 'Δ trim × (ρ obs − 1.025) / 1.025', (displacementTrim * ((s.density ?? RHO_TABLE) - RHO_TABLE)) / RHO_TABLE, 't', 1);
  const displacementDensity = step('dispDens', 'Displacement corrected for density', 'Δ trim + density correction', displacementTrim + densityCorrection, 't', 1);
  const totalDeductibles = step('ded', 'Total deductibles', 'ballast + FW + FO + DO + LO + others', sumDeductibles(s.deductibles), 't', 1);
  const netDisplacement = step('net', 'Net displacement', 'Δ density − deductibles', displacementDensity - totalDeductibles, 't', 1);
  const constant = step('const', s.stage === 'initial' ? 'Ship’s constant (observed)' : 'Net minus lightship', 'Net − lightship', netDisplacement - v.lightship, 't', 1);

  if (errors.length === 0) {
    if (Math.abs(apparentTrim) > 0.03 * lbp) warnings.push(`Trim ${apparentTrim.toFixed(2)} m exceeds 3% of LBP – consider waiting for a reduced trim`);
    if (Math.abs(deflection) > 0.15) warnings.push(`Significant ${deflectionKind} (${Math.abs(deflection).toFixed(3)} m) – verify midship readings`);
    if (s.stage === 'initial' && (constant < 0 || constant > 0.04 * v.lightship + 400)) warnings.push(`Constant ${constant.toFixed(0)} t is outside the expected range – compare with vessel history`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    meanF,
    meanM,
    meanA,
    apparentTrim,
    lbm,
    corrF,
    corrA,
    corrM,
    F,
    A,
    M,
    trueTrim,
    meanFA,
    meanOfMeans,
    mmm,
    deflection,
    deflectionKind,
    hydro,
    mtcPlus,
    mtcMinus,
    dmdz,
    ftc,
    stc,
    displacementTrim,
    densityCorrection,
    displacementDensity,
    totalDeductibles,
    netDisplacement,
    constant,
    steps,
  };
}

export interface SurveySummary {
  initial?: StageResult;
  intermediate?: StageResult;
  final?: StageResult;
  cargo?: number;
  intermediateCargo?: number;
  blDifference?: number;
  blDifferencePct?: number;
  warnings: string[];
}

export function summarizeSurvey(v: DraftVessel, stages: DraftStage[], operation: 'loading' | 'discharging', blQuantity?: number): SurveySummary {
  const out: SurveySummary = { warnings: [] };
  for (const st of stages) {
    const res = computeStage(v, st);
    out[st.stage] = res;
  }
  const sign = operation === 'loading' ? 1 : -1;
  if (out.initial?.ok && out.final?.ok) {
    out.cargo = sign * (out.final.netDisplacement - out.initial.netDisplacement);
    if (blQuantity && blQuantity > 0) {
      out.blDifference = out.cargo - blQuantity;
      out.blDifferencePct = (out.blDifference / blQuantity) * 100;
      if (Math.abs(out.blDifferencePct) > 0.5) out.warnings.push(`Draft survey vs B/L difference ${out.blDifferencePct.toFixed(2)}% exceeds 0.5% – report to QA/QC`);
    }
    if (out.cargo <= 0) out.warnings.push('Calculated cargo quantity is not positive – check stage order and operation type');
  }
  if (out.initial?.ok && out.intermediate?.ok) out.intermediateCargo = sign * (out.intermediate.netDisplacement - out.initial.netDisplacement);
  return out;
}

export function emptyStage(stage: DraftStage['stage'], at: string): DraftStage {
  return {
    stage,
    at,
    readings: { fwdP: NaN, fwdS: NaN, midP: NaN, midS: NaN, aftP: NaN, aftS: NaN },
    density: NaN,
    deductibles: { ballast: 0, freshWater: 0, fuelOil: 0, dieselOil: 0, lubOil: 0, others: 0 },
  };
}
