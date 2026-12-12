/**
 * SIMULATED hydrostatic data.
 * Real draft surveys use the vessel's approved hydrostatic tables. For the
 * demo we generate a table from a smooth parametric hull model so the
 * calculation sequence can be demonstrated. These values are NOT vessel data
 * and must never be used for a certified survey.
 */
import type { HydroModel } from '@/data/types';

export const RHO_TABLE = 1.025;

export interface HydroVessel {
  lbp: number;
  beam: number;
  summerDraft: number;
  hydro?: HydroModel;
}

export interface HydroRow {
  draft: number;
  displacement: number; // t at 1.025
  tpc: number; // t/cm
  lcf: number; // m from amidships, + aft / − forward
  mtc: number; // t·m/cm
}

export const DEFAULT_HYDRO: HydroModel = { cb0: 0.75, cbk: 0.0857, lcf0: -4.6, lcfk: 0.36, mtc0: 640, mtck: 14 };

export function hydroExact(v: HydroVessel, d: number): HydroRow {
  const h = v.hydro ?? DEFAULT_HYDRO;
  const rhoLB = RHO_TABLE * v.lbp * v.beam;
  const T = v.summerDraft;
  const displacement = rhoLB * (h.cb0 * d + (h.cbk * d * d) / T);
  const tpc = (rhoLB * (h.cb0 + (2 * h.cbk * d) / T)) / 100;
  const lcf = h.lcf0 + h.lcfk * (d - 3);
  const mtc = h.mtc0 + h.mtck * (d - 3);
  return { draft: d, displacement, tpc, lcf, mtc };
}

const r = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Printed-style table rows (rounded like a real hydrostatic booklet). */
export function hydroTable(v: HydroVessel, step = 0.1, from?: number, to?: number): HydroRow[] {
  const start = from ?? Math.max(1.0, Math.floor(v.summerDraft * 0.2 * 10) / 10);
  const end = to ?? Math.ceil((v.summerDraft + 0.6) * 10) / 10;
  const rows: HydroRow[] = [];
  for (let d = start; d <= end + 1e-9; d = r(d + step, 2)) {
    const x = hydroExact(v, d);
    rows.push({ draft: r(d, 2), displacement: r(x.displacement, 0), tpc: r(x.tpc, 2), lcf: r(x.lcf, 3), mtc: r(x.mtc, 1) });
  }
  return rows;
}

/** Linear interpolation in the rounded table, as a surveyor would do by hand. */
export function hydroLookup(v: HydroVessel, d: number, table?: HydroRow[]): HydroRow & { lower: HydroRow; upper: HydroRow } {
  const rows = table ?? hydroTable(v);
  if (d <= rows[0].draft) return { ...rows[0], draft: d, lower: rows[0], upper: rows[1] };
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    if (d >= a.draft && d <= b.draft) {
      const f = (d - a.draft) / (b.draft - a.draft);
      const lerp = (x: number, y: number) => x + (y - x) * f;
      return {
        draft: d,
        displacement: lerp(a.displacement, b.displacement),
        tpc: lerp(a.tpc, b.tpc),
        lcf: lerp(a.lcf, b.lcf),
        mtc: lerp(a.mtc, b.mtc),
        lower: a,
        upper: b,
      };
    }
  }
  const last = rows[rows.length - 1];
  return { ...last, draft: d, lower: rows[rows.length - 2], upper: last };
}
