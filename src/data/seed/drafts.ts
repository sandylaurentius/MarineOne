/** Helpers to produce internally consistent draft readings for seeded surveys. */
import type { Deductibles, DraftReadings, DraftStage, Vessel } from '../types';
import { computeStage, sumDeductibles } from '@/lib/draftSurvey';
import { hydroExact, RHO_TABLE } from '@/lib/hydrostatics';

const r2 = (n: number) => Math.round(n * 100) / 100;

export function solveReadings(v: Vessel, targetNet: number, ded: Deductibles, density: number, trim: number, sag = 0.02, psJitter = [0.01, -0.01, 0.01]): DraftReadings {
  const h = v.hydro!;
  const rhoLB = RHO_TABLE * v.lbp * v.beam;
  const D = (targetNet + sumDeductibles(ded)) / (density / RHO_TABLE);
  const a = (rhoLB * h.cbk) / v.summerDraft;
  const b = rhoLB * h.cb0;
  let mean = (-b + Math.sqrt(b * b + 4 * a * D)) / (2 * a);
  let readings: DraftReadings = { fwdP: 0, fwdS: 0, midP: 0, midS: 0, aftP: 0, aftS: 0 };
  for (let i = 0; i < 8; i++) {
    const F = mean - trim / 2;
    const A = mean + trim / 2;
    const M = mean + sag;
    readings = { fwdP: r2(F + psJitter[0]), fwdS: r2(F), midP: r2(M + psJitter[1]), midS: r2(M), aftP: r2(A + psJitter[2]), aftS: r2(A) };
    const res = computeStage(v, { stage: 'initial', readings, density, deductibles: ded });
    const err = targetNet - res.netDisplacement;
    if (Math.abs(err) < 3) break;
    mean += err / (hydroExact(v, res.mmm).tpc * 100);
  }
  return readings;
}

export function stageFor(v: Vessel, stage: DraftStage['stage'], at: string, targetNet: number, ded: Deductibles, density: number, trim: number): DraftStage {
  return { stage, at, readings: solveReadings(v, targetNet, ded, density, trim), density, deductibles: ded };
}
