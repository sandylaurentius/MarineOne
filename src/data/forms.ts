/**
 * Field form schemas for service modules that use a structured form
 * (container EIR and draft survey have dedicated modules).
 */
import type { ServiceModule } from './types';

export type FieldType = 'text' | 'number' | 'select' | 'checkbox' | 'textarea' | 'datetime';
export interface FormField {
  key: string;
  label: string;
  type: FieldType;
  group: string;
  required?: boolean;
  options?: string[];
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  hint?: string;
}

const f = (group: string, key: string, label: string, type: FieldType, extra: Partial<FormField> = {}): FormField => ({ group, key, label, type, ...extra });

export const FORM_SCHEMAS: Partial<Record<ServiceModule, FormField[]>> = {
  stuffing: [
    f('Container', 'containerNo', 'Container number', 'text', { required: true, placeholder: 'ABCU 123456-7' }),
    f('Container', 'size', 'Size', 'select', { required: true, options: ['20 ft', '40 ft', '40 ft HC', '45 ft'] }),
    f('Container', 'sealNo', 'Seal number', 'text', { required: true }),
    f('Container', 'containerCondition', 'Container pre-check', 'select', { required: true, options: ['Sound – accepted', 'Minor defects – accepted', 'Rejected – not suitable'] }),
    f('Cargo', 'cargoDescription', 'Cargo description', 'text', { required: true }),
    f('Cargo', 'packages', 'Packages stuffed', 'number', { required: true, unit: 'pkgs', min: 0 }),
    f('Cargo', 'packagesDamaged', 'Packages damaged', 'number', { unit: 'pkgs', min: 0 }),
    f('Cargo', 'grossWeight', 'Gross weight', 'number', { unit: 'kg', min: 0 }),
    f('Cargo', 'stuffingStart', 'Stuffing start', 'datetime'),
    f('Cargo', 'stuffingEnd', 'Stuffing end', 'datetime'),
    f('Securing', 'dunnageUsed', 'Dunnage / airbags used', 'checkbox'),
    f('Securing', 'securingAdequate', 'Securing adequate', 'select', { required: true, options: ['Yes', 'No – rectified', 'No – reported'] }),
  ],
  coal: [
    f('Loading', 'loadingMethod', 'Loading method', 'select', { required: true, options: ['Shiploader – conveyor', 'Floating crane – grab', 'Barge-to-vessel transhipment'] }),
    f('Loading', 'tonnageLoaded', 'Tonnage loaded (draft survey / belt scale)', 'number', { required: true, unit: 'MT', min: 0 }),
    f('Loading', 'loadingStart', 'Loading commenced', 'datetime'),
    f('Loading', 'loadingEnd', 'Loading completed', 'datetime'),
    f('Sampling', 'samplingMethod', 'Sampling method', 'select', { required: true, options: ['Mechanical – cross-belt cutter', 'Manual – stopped belt', 'Manual – grab increments'] }),
    f('Sampling', 'increments', 'Increments collected', 'number', { required: true, unit: 'increments', min: 1 }),
    f('Sampling', 'subLots', 'Sub-lots', 'number', { required: true, min: 1 }),
    f('Sampling', 'sampleMassKg', 'Gross sample mass', 'number', { required: true, unit: 'kg', min: 0 }),
    f('Sampling', 'sealNumbers', 'Sample seal numbers', 'text', { required: true, placeholder: 'e.g. SCI-BJM 448121–448124' }),
    f('Sampling', 'labDestination', 'Laboratory', 'select', { required: true, options: ['Banjarmasin Coal Laboratory (demo)', 'East Kutai On-site Coal Laboratory (demo)', 'Bahodopi Mineral Laboratory (demo)'] }),
    f('Observation', 'weather', 'Weather', 'select', { options: ['Fine', 'Cloudy', 'Light rain', 'Heavy rain – loading stopped'] }),
    f('Observation', 'cargoAppearance', 'Cargo appearance', 'text', { placeholder: 'e.g. black, lumpy, moist' }),
    f('Observation', 'foreignMatter', 'Foreign matter observed', 'checkbox'),
  ],
  lpg: [
    f('Operation', 'operation', 'Operation', 'select', { required: true, options: ['Discharge (ship → shore)', 'Loading (shore → ship)'] }),
    f('Operation', 'product', 'Product', 'select', { required: true, options: ['LPG mix (C3/C4)', 'Propane', 'Butane'] }),
    f('Operation', 'shoreTank', 'Shore tank / receiving facility', 'text'),
    f('Quality', 'density15', 'Density at 15 °C', 'number', { required: true, unit: 't/m³', step: 0.0001, min: 0.45, max: 0.65 }),
    f('Quality', 'gasTestOk', 'Gas-free / gas test checked', 'checkbox'),
    f('Quality', 'shoreFigure', 'Shore figure (for ship–shore difference)', 'number', { unit: 'MT', min: 0 }),
  ],
  bunker: [
    f('Delivery', 'supplier', 'Bunker supplier / barge', 'text'),
    f('Delivery', 'bdnNumber', 'BDN number', 'text', { required: true }),
    f('Delivery', 'grade', 'Grade', 'select', { required: true, options: ['HSD / B40', 'MFO 180', 'VLSFO 0.5%', 'MGO'] }),
    f('Delivery', 'bdnQuantity', 'Quantity on BDN', 'number', { required: true, unit: 'MT', min: 0 }),
    f('Measurement', 'openingVolume', 'Opening observed volume', 'number', { required: true, unit: 'm³', min: 0 }),
    f('Measurement', 'closingVolume', 'Closing observed volume', 'number', { required: true, unit: 'm³', min: 0 }),
    f('Measurement', 'temperature', 'Average temperature', 'number', { required: true, unit: '°C' }),
    f('Measurement', 'density15', 'Density at 15 °C', 'number', { required: true, unit: 't/m³', step: 0.0001, min: 0.8, max: 1.0 }),
  ],
  preload: [
    f('Cargo', 'cargoType', 'Cargo type', 'select', { required: true, options: ['Steel coils', 'Steel pipes', 'Steel plates', 'Project cargo / machinery'] }),
    f('Cargo', 'packages', 'Units inspected', 'number', { required: true, min: 0 }),
    f('Cargo', 'marksVerified', 'Marks & numbers verified', 'checkbox'),
    f('Condition', 'rustGrade', 'Rust grade', 'select', { required: true, options: ['A – none', 'B – slight', 'C – moderate', 'D – heavy'] }),
    f('Condition', 'damagedUnits', 'Damaged units', 'number', { min: 0 }),
    f('Condition', 'packingCondition', 'Packing condition', 'select', { required: true, options: ['Good', 'Fair – minor defects', 'Poor – remarks required'] }),
  ],
  lashing: [
    f('Arrangement', 'cargoSecured', 'Cargo secured', 'text', { required: true }),
    f('Arrangement', 'lashingType', 'Lashing type', 'select', { required: true, options: ['Chains & tensioners', 'Wire rope & bulldog grips', 'Web lashing', 'Container rods & twistlocks'] }),
    f('Arrangement', 'lashingPoints', 'Lashing points checked', 'number', { required: true, min: 0 }),
    f('Arrangement', 'csmChecked', 'Checked against Cargo Securing Manual', 'checkbox'),
    f('Result', 'deficiencies', 'Deficiencies found', 'number', { min: 0 }),
    f('Result', 'recommendation', 'Recommendation', 'select', { required: true, options: ['Fit to sail', 'Fit to sail after rectification', 'Not fit to sail'] }),
  ],
  hire: [
    f('Survey', 'hireType', 'Survey type', 'select', { required: true, options: ['On-hire', 'Off-hire'] }),
    f('Survey', 'place', 'Place of delivery / redelivery', 'text'),
    f('Condition', 'hullCondition', 'Hull & deck condition', 'select', { required: true, options: ['Good', 'Fair', 'Poor'] }),
    f('Condition', 'holdsCondition', 'Holds condition', 'select', { required: true, options: ['Clean & dry', 'Swept', 'Residues present'] }),
    f('Condition', 'hatchCovers', 'Hatch covers', 'select', { required: true, options: ['Weathertight', 'Minor defects', 'Defective'] }),
    f('Bunkers ROB', 'foRob', 'Fuel oil ROB', 'number', { required: true, unit: 'MT', min: 0 }),
    f('Bunkers ROB', 'doRob', 'Diesel / gas oil ROB', 'number', { required: true, unit: 'MT', min: 0 }),
    f('Bunkers ROB', 'fwRob', 'Fresh water ROB', 'number', { unit: 'MT', min: 0 }),
    f('Result', 'deficiencies', 'Deficiencies recorded', 'number', { min: 0 }),
  ],
  generic: [
    f('Result', 'scopeCompleted', 'Scope of work completed', 'checkbox', { required: true }),
    f('Result', 'resultSummary', 'Result', 'select', { required: true, options: ['Satisfactory', 'Satisfactory with remarks', 'Unsatisfactory'] }),
    f('Result', 'measurementsSummary', 'Measurements / observations', 'textarea'),
  ],
};

/** LPG tank measurements (dedicated tablet layout). */
export const LPG_TANKS = ['Tank 1P', 'Tank 1S', 'Tank 2C'];
export const lpgKey = (tank: number, field: 'openVol' | 'closeVol' | 'openTemp' | 'closeTemp' | 'openPress' | 'closePress') => `t${tank}_${field}`;

/** Simplified LPG quantity (demo): mass = Σ|ΔV| × ρ15 × VCF, VCF = 1 − 0.0027 × (T − 15). Labelled simplified. */
export function lpgQuantity(form: Record<string, string | number | boolean> | undefined) {
  const num = (k: string) => (typeof form?.[k] === 'number' ? (form?.[k] as number) : NaN);
  const density = num('density15');
  const tanks = LPG_TANKS.map((name, i) => {
    const ov = num(lpgKey(i + 1, 'openVol'));
    const cv = num(lpgKey(i + 1, 'closeVol'));
    const ot = num(lpgKey(i + 1, 'openTemp'));
    const ct = num(lpgKey(i + 1, 'closeTemp'));
    const op = num(lpgKey(i + 1, 'openPress'));
    const cp = num(lpgKey(i + 1, 'closePress'));
    const vcfO = 1 - 0.0027 * (ot - 15);
    const vcfC = 1 - 0.0027 * (ct - 15);
    const v15o = ov * vcfO;
    const v15c = cv * vcfC;
    const complete = [ov, cv, ot, ct, op, cp].every(Number.isFinite);
    return { name, ov, cv, ot, ct, op, cp, vcfO, vcfC, v15o, v15c, transferredV15: Math.abs(v15o - v15c), complete };
  });
  const measured = tanks.filter((t) => t.complete);
  const totalV15 = measured.reduce((s, t) => s + t.transferredV15, 0);
  const mass = Number.isFinite(density) ? totalV15 * density : NaN;
  const shore = num('shoreFigure');
  const diffPct = Number.isFinite(shore) && shore > 0 && Number.isFinite(mass) ? ((mass - shore) / shore) * 100 : NaN;
  return { tanks, measuredCount: measured.length, totalV15, mass, density, shore, diffPct };
}

/** Simplified bunker delivery (demo): VCF = 1 − 0.00064 × (T − 15). */
export function bunkerQuantity(form: Record<string, string | number | boolean> | undefined) {
  const num = (k: string) => (typeof form?.[k] === 'number' ? (form?.[k] as number) : NaN);
  const ov = num('openingVolume');
  const cv = num('closingVolume');
  const t = num('temperature');
  const d = num('density15');
  const bdn = num('bdnQuantity');
  const vcf = 1 - 0.00064 * (t - 15);
  const delivered = Math.abs(cv - ov) * vcf * d;
  const diff = delivered - bdn;
  const diffPct = bdn > 0 ? (diff / bdn) * 100 : NaN;
  return { ov, cv, t, d, bdn, vcf, delivered, diff, diffPct, complete: [ov, cv, t, d].every(Number.isFinite) };
}
