/**
 * Reference master data for the demo.
 * People, customers and vessels are fictional. Service portfolio figures
 * (2025 revenue, 2030 SOM target, gap and 5-year NPV) come from the
 * FLP 2026 Group 9 final presentation and are shown as strategy context,
 * never as operational results.
 */
import type {
  Branch,
  Customer,
  Equipment,
  EquipmentType,
  Location,
  Role,
  Service,
  ServiceCode,
  Tariff,
  User,
  Vessel,
} from '../types';
import { DAY } from '@/lib/clock';
import { imoWithCheck } from './rng';

const iso = (ms: number) => new Date(ms).toISOString();

export const ROLES: Role[] = [
  { id: 'executive', name: 'Executive Management', app: 'cc', description: 'Business performance, FLP targets, branch & service portfolio', permissions: ['dashboard', 'map', 'reports', 'excellence', 'vessels', 'orders:view'] },
  { id: 'ops', name: 'Operations Coordinator', app: 'cc', description: 'Order Hub, dispatch, survey operations, complaints', permissions: ['orders', 'dispatch', 'operations', 'vessels', 'map', 'complaints', 'equipment', 'close'] },
  { id: 'surveyor', name: 'Marine Surveyor', app: 'dev', description: 'DEV field application: work orders, inspections, evidence', permissions: ['field'] },
  { id: 'qaqc', name: 'QA/QC Reviewer', app: 'cc', description: 'Technical review, revision requests, approval & e-certificate', permissions: ['qa', 'operations', 'orders:view', 'close'] },
  { id: 'lab', name: 'Laboratory Officer', app: 'cc', description: 'SIMLAB samples, results, verification and COA', permissions: ['lab', 'orders:view'] },
  { id: 'finance', name: 'Finance Officer', app: 'cc', description: 'ERP Pranata invoices, payments, receivables', permissions: ['billing', 'orders:view'] },
  { id: 'customer', name: 'Customer', app: 'sim', description: 'SIM portal: request, track, documents, invoices, complaints', permissions: ['sim'] },
];

export const BRANCHES: Branch[] = [
  { id: 'BR-JKT', code: 'JKT', name: 'Tanjung Priok', city: 'Jakarta', province: 'DKI Jakarta', lat: -6.104, lng: 106.881, tier: 'priority', ecosystem: 'Tanjung Priok', exportValueUsdBn: 64.8, exportShare: 24.0, focus: 'Container • Stuffing • LPG • On/off-hire', headName: 'Dimas Ardiansyah', labName: undefined },
  { id: 'BR-SBY', code: 'SBY', name: 'Tanjung Perak', city: 'Surabaya', province: 'East Java', lat: -7.198, lng: 112.732, tier: 'priority', ecosystem: 'Tanjung Perak', exportValueUsdBn: 21.1, exportShare: 7.8, focus: 'Container • Pre-loading • Lashing • Draft', headName: 'Siti Rahmawati' },
  { id: 'BR-BHD', code: 'BHD', name: 'Bahodopi', city: 'Morowali', province: 'Central Sulawesi', lat: -2.82, lng: 122.17, tier: 'priority', ecosystem: 'Bahodopi', exportValueUsdBn: 16.4, exportShare: 6.1, focus: 'Nickel ore & mineral • Draft survey', headName: 'Ahmad Fauzi', labName: 'Bahodopi Mineral Laboratory (demo)' },
  { id: 'BR-BJM', code: 'BJM', name: 'Banjarmasin', city: 'Banjarmasin', province: 'South Kalimantan', lat: -3.33, lng: 114.59, tier: 'supporting', focus: 'Coal sampling • Draft survey (Taboneo)', headName: 'Yusuf Hidayat', labName: 'Banjarmasin Coal Laboratory (demo)' },
  { id: 'BR-BPN', code: 'BPN', name: 'Balikpapan', city: 'Balikpapan', province: 'East Kalimantan', lat: -1.27, lng: 116.83, tier: 'supporting', focus: 'LPG custody transfer • Bunker', headName: 'Fajar Nugroho' },
  { id: 'BR-BON', code: 'BON', name: 'Bontang', city: 'Bontang', province: 'East Kalimantan', lat: 0.13, lng: 117.5, tier: 'supporting', focus: 'LPG/LNG • Coal', headName: 'Fajar Nugroho' },
  { id: 'BR-SGT', code: 'SGT', name: 'East Kutai', city: 'Sangatta', province: 'East Kalimantan', lat: 0.51, lng: 117.55, tier: 'supporting', focus: 'Coal sampling • on-site laboratory', headName: 'Arif Firmansyah', labName: 'East Kutai On-site Coal Laboratory (demo)' },
];

export const LOCATIONS: Location[] = [
  { id: 'loc-priok-ct', branchId: 'BR-JKT', name: 'Tanjung Priok – Container Terminal 3', type: 'container_terminal', lat: -6.1006, lng: 106.8956 },
  { id: 'loc-priok-depot', branchId: 'BR-JKT', name: 'Cakung Container Depot', type: 'depot', lat: -6.169, lng: 106.929 },
  { id: 'loc-priok-anch', branchId: 'BR-JKT', name: 'Tanjung Priok Anchorage', type: 'anchorage', lat: -6.03, lng: 106.88 },
  { id: 'loc-priok-lpg', branchId: 'BR-JKT', name: 'Tanjung Priok – LPG / Product Jetty', type: 'lpg_terminal', lat: -6.096, lng: 106.91 },
  { id: 'loc-perak-ct', branchId: 'BR-SBY', name: 'Tanjung Perak – Container Terminal', type: 'container_terminal', lat: -7.199, lng: 112.728 },
  { id: 'loc-perak-jamrud', branchId: 'BR-SBY', name: 'Tanjung Perak – Jamrud Wharf', type: 'berth', lat: -7.204, lng: 112.736 },
  { id: 'loc-perak-anch', branchId: 'BR-SBY', name: 'Surabaya West Access Anchorage', type: 'anchorage', lat: -7.13, lng: 112.68 },
  { id: 'loc-bhd-jetty', branchId: 'BR-BHD', name: 'Bahodopi – Industrial Park Jetty', type: 'jetty', lat: -2.815, lng: 122.172 },
  { id: 'loc-bhd-anch', branchId: 'BR-BHD', name: 'Bahodopi Anchorage', type: 'anchorage', lat: -2.86, lng: 122.23 },
  { id: 'loc-bhd-lab', branchId: 'BR-BHD', name: 'Bahodopi Mineral Laboratory (demo)', type: 'lab', lat: -2.8, lng: 122.16 },
  { id: 'loc-bjm-taboneo', branchId: 'BR-BJM', name: 'Taboneo Anchorage', type: 'anchorage', lat: -3.98, lng: 114.56 },
  { id: 'loc-bjm-port', branchId: 'BR-BJM', name: 'Banjarmasin – Trisakti Port', type: 'berth', lat: -3.329, lng: 114.565 },
  { id: 'loc-bjm-lab', branchId: 'BR-BJM', name: 'Banjarmasin Coal Laboratory (demo)', type: 'lab', lat: -3.32, lng: 114.6 },
  { id: 'loc-bpn-lpg', branchId: 'BR-BPN', name: 'Balikpapan – LPG Terminal', type: 'lpg_terminal', lat: -1.265, lng: 116.8 },
  { id: 'loc-bpn-anch', branchId: 'BR-BPN', name: 'Balikpapan Outer Anchorage', type: 'anchorage', lat: -1.32, lng: 116.89 },
  { id: 'loc-bon-jetty', branchId: 'BR-BON', name: 'Bontang – LPG / LNG Jetty', type: 'jetty', lat: 0.095, lng: 117.5 },
  { id: 'loc-bon-coal', branchId: 'BR-BON', name: 'Bontang – Coal Terminal', type: 'jetty', lat: 0.15, lng: 117.53 },
  { id: 'loc-sgt-terminal', branchId: 'BR-SGT', name: 'Sangatta – Coal Loading Terminal', type: 'jetty', lat: 0.53, lng: 117.64 },
  { id: 'loc-sgt-lab', branchId: 'BR-SGT', name: 'East Kutai On-site Coal Laboratory (demo)', type: 'lab', lat: 0.5, lng: 117.54 },
];

type Ev = Service['requiredEvidence'];
const ev = (...pairs: [Service['requiredEvidence'][number]['category'], number][]): Ev => pairs.map(([category, min]) => ({ category, min }));

const SERVICES_RAW: Omit<Service, 'id'>[] = [
  {
    code: 'CTR', name: 'Container Condition / Damage Survey', shortName: 'Container Survey', segment: 'Container', vesselType: 'Container ship',
    portfolio: 'viable', quadrant: 'Unproven, large gap', npvIdrBn: 91.0, revenue2025IdrBn: 0.81, som2030IdrBn: 95.92, gap2030IdrBn: 95.11,
    pricingUnit: 'per_box', labRequired: false, module: 'eir',
    description: 'Condition and damage survey of containers with a Digital Equipment Interchange Receipt (EIR), geotagged photos and damage map.',
    sopRef: 'SOP-MO-CTR-01 (demo reference, CTU Code practice)',
    scope: ['Verify container number (ISO 6346 format), size/type and seal', 'Inspect front wall, side walls, roof, floor, doors, corner posts and understructure', 'Record damage type, position, dimensions, severity and repair need', 'Issue Digital EIR with geotagged photo evidence'],
    requiredEquipment: ['tablet', 'measuring_tape', 'torch'],
    requiredEvidence: ev(['overview', 1], ['container_no', 1], ['seal', 1]),
    certificateTitle: 'Certificate of Container Condition Survey',
  },
  {
    code: 'STF', name: 'Stuffing / Unstuffing Supervision', shortName: 'Stuffing', segment: 'Container', vesselType: 'Container ship',
    portfolio: 'viable', quadrant: 'Unproven, large gap', npvIdrBn: 12.9, revenue2025IdrBn: 4.57, som2030IdrBn: 38.37, gap2030IdrBn: 33.8,
    pricingUnit: 'per_box', labRequired: false, module: 'stuffing',
    description: 'Supervision of container stuffing/unstuffing: container suitability, cargo count & condition, securing and sealing.',
    sopRef: 'SOP-MO-STF-01 (demo reference)',
    scope: ['Container pre-check (clean, dry, odour-free, sound)', 'Cargo count, marks and condition during stuffing', 'Securing / dunnage check', 'Seal application and photo record'],
    requiredEquipment: ['tablet', 'torch', 'measuring_tape'],
    requiredEvidence: ev(['container_no', 1], ['seal', 1], ['cargo', 2], ['overview', 1]),
    certificateTitle: 'Stuffing Supervision Certificate',
  },
  {
    code: 'COAL', name: 'Coal & Mineral Sampling and Quality Analysis', shortName: 'Coal Sampling', segment: 'Coal & Mineral', vesselType: 'Bulk carrier / barge',
    portfolio: 'viable', quadrant: 'Proven, large gap', npvIdrBn: 21.9, revenue2025IdrBn: 579.25, som2030IdrBn: 651.73, gap2030IdrBn: 72.48,
    pricingUnit: 'per_mt', labRequired: true, module: 'coal',
    description: 'Loading supervision, increment sampling and laboratory analysis (SIMLAB) with Certificate of Analysis, combined with draft survey quantity.',
    sopRef: 'SOP-MO-COAL-01 (demo reference; ISO 13909 / ASTM D2234 sampling practice)',
    scope: ['Loading supervision and increment sampling', 'Sample sealing, chain of custody and dispatch to laboratory', 'Laboratory analysis (TM, IM, ash, VM, FC, TS, GCV)', 'Certificate of Analysis linked to the same Job ID'],
    requiredEquipment: ['sampling_kit', 'tablet'],
    requiredEvidence: ev(['sampling', 2], ['seal', 1], ['overview', 1]),
    certificateTitle: 'Certificate of Sampling and Analysis',
  },
  {
    code: 'DRAFT', name: 'Draft Survey (Initial + Final)', shortName: 'Draft Survey', segment: 'Draft Survey', vesselType: 'Bulk carrier',
    portfolio: 'viable', quadrant: 'Proven, large gap', npvIdrBn: 2.0, revenue2025IdrBn: 56.72, som2030IdrBn: 74.02, gap2030IdrBn: 17.3,
    pricingUnit: 'per_survey', labRequired: false, module: 'draft',
    description: 'Cargo quantity by displacement: draft readings, density, deductibles, trim and density corrections (I-Marine calculator evolution).',
    sopRef: 'SOP-MO-DRAFT-01 (demo reference; sequence modelled on the UN/ECE draught survey code, simplified)',
    scope: ['Initial (light) and final (loaded) draft readings F/M/A port & starboard', 'Dock water density by hydrometer', 'Ballast, fresh water, bunkers and other deductibles', 'Displacement, constant and cargo quantity calculation'],
    requiredEquipment: ['draft_kit', 'hydrometer', 'sounding_tape', 'tablet'],
    requiredEvidence: ev(['draft_mark', 6], ['measurement', 1], ['overview', 1]),
    certificateTitle: 'Certificate of Draft Survey (Quantity)',
  },
  {
    code: 'LPG', name: 'Custody Transfer – Quantity & Quality LPG', shortName: 'LPG Custody', segment: 'LPG & LNG', vesselType: 'LPG carrier',
    portfolio: 'viable', quadrant: 'Unproven, large gap', npvIdrBn: 15.5, revenue2025IdrBn: 20.23, som2030IdrBn: 46.15, gap2030IdrBn: 25.93,
    pricingUnit: 'per_transfer', labRequired: false, module: 'lpg',
    description: 'Ship/shore custody transfer measurement of LPG: gauging, temperature, pressure, density and quantity calculation.',
    sopRef: 'SOP-MO-LPG-01 (demo reference, simplified calculation)',
    scope: ['Opening and closing gauging per tank', 'Liquid/vapour temperature and pressure', 'Density at 15 °C and quantity calculation', 'Ship–shore difference report'],
    requiredEquipment: ['uti_meter', 'thermometer', 'pressure_gauge', 'gas_detector', 'tablet'],
    requiredEvidence: ev(['measurement', 2], ['equipment', 1], ['overview', 1]),
    certificateTitle: 'Certificate of Quantity – LPG',
  },
  {
    code: 'BUNKER', name: 'Bunker Survey (ROB / Delivery)', shortName: 'Bunker', segment: 'Other', vesselType: 'All cargo ships',
    portfolio: 'viable', quadrant: 'Unproven, large gap', npvIdrBn: 1.6, revenue2025IdrBn: 10.9, som2030IdrBn: 33.2, gap2030IdrBn: 22.29,
    pricingUnit: 'per_survey', labRequired: false, module: 'bunker',
    description: 'Remaining-on-board and bunker delivery quantity survey: soundings, temperature, density and volume correction.',
    sopRef: 'SOP-MO-BNK-01 (demo reference)',
    scope: ['Opening / closing soundings of bunker tanks', 'Temperature and density', 'Volume correction and delivered quantity', 'Bunker delivery note check'],
    requiredEquipment: ['sounding_tape', 'thermometer', 'tablet'],
    requiredEvidence: ev(['measurement', 2], ['document', 1], ['overview', 1]),
    certificateTitle: 'Bunker Survey Report',
  },
  {
    code: 'PRELOAD', name: 'Pre-loading / Cargo Condition Survey', shortName: 'Pre-loading', segment: 'Other', vesselType: 'General cargo',
    portfolio: 'viable', quadrant: 'Unproven, small gap', npvIdrBn: 5.6, revenue2025IdrBn: 1.49, som2030IdrBn: 13.51, gap2030IdrBn: 12.03,
    pricingUnit: 'per_survey', labRequired: false, module: 'preload',
    description: 'Condition of steel / project cargo before loading: marks, count, rust grading, damage and packing.',
    sopRef: 'SOP-MO-PRE-01 (demo reference)',
    scope: ['Cargo identification and count', 'Condition and rust grading', 'Packing and marking check', 'Photo record and remarks for mate’s receipt'],
    requiredEquipment: ['tablet', 'measuring_tape'],
    requiredEvidence: ev(['cargo', 3], ['overview', 1]),
    certificateTitle: 'Pre-loading Survey Report',
  },
  {
    code: 'LASH', name: 'Lashing & Securing Survey', shortName: 'Lashing', segment: 'Other', vesselType: 'General cargo / container',
    portfolio: 'viable', quadrant: 'Unproven, small gap', npvIdrBn: 3.4, revenue2025IdrBn: 0.07, som2030IdrBn: 9.38, gap2030IdrBn: 9.31,
    pricingUnit: 'per_survey', labRequired: false, module: 'lashing',
    description: 'Verification of cargo lashing and securing arrangement against the Cargo Securing Manual.',
    sopRef: 'SOP-MO-LSH-01 (demo reference)',
    scope: ['Lashing equipment condition and quantity', 'Arrangement vs. Cargo Securing Manual', 'Dunnage, chocking and stowage', 'Sail-away recommendation'],
    requiredEquipment: ['tablet', 'measuring_tape', 'torch'],
    requiredEvidence: ev(['cargo', 2], ['overview', 1]),
    certificateTitle: 'Lashing & Securing Certificate',
  },
  {
    code: 'HIRE', name: 'On/Off-Hire Condition Survey', shortName: 'On/Off-hire', segment: 'Other', vesselType: 'All cargo ships',
    portfolio: 'viable', quadrant: 'Unproven, small gap', npvIdrBn: 2.6, revenue2025IdrBn: 0.17, som2030IdrBn: 7.85, gap2030IdrBn: 7.68,
    pricingUnit: 'per_survey', labRequired: false, module: 'hire',
    description: 'Condition of vessel and bunkers on delivery/redelivery under charter party.',
    sopRef: 'SOP-MO-HIRE-01 (demo reference)',
    scope: ['Hull, deck, holds and hatch covers condition', 'Bunker ROB soundings', 'Damage and deficiency record', 'On/off-hire report with photos'],
    requiredEquipment: ['sounding_tape', 'tablet', 'torch'],
    requiredEvidence: ev(['overview', 2], ['measurement', 1], ['document', 1]),
    certificateTitle: 'On/Off-Hire Condition Survey Report',
  },
  {
    code: 'TANK', name: 'Tank / Wall-wash Cleanliness Inspection', shortName: 'Tank cleanliness', segment: 'Liquid Bulk', vesselType: 'Tanker',
    portfolio: 'review', npvIdrBn: -1.7, revenue2025IdrBn: 11.13, som2030IdrBn: 30.98, gap2030IdrBn: 19.85,
    pricingUnit: 'per_survey', labRequired: false, module: 'generic',
    description: 'Visual and wall-wash inspection of cargo tanks before loading.', sopRef: 'SOP-MO-TNK-01 (demo reference)',
    scope: ['Visual tank inspection', 'Wall-wash sampling', 'Acceptance / rejection'], requiredEquipment: ['tablet', 'torch'],
    requiredEvidence: ev(['overview', 2]), certificateTitle: 'Tank Cleanliness Certificate',
  },
  {
    code: 'LIQQ', name: 'Cargo Quantity & Quality Inspection (Liquid Bulk)', shortName: 'Liquid Q&Q', segment: 'Liquid Bulk', vesselType: 'Tanker',
    portfolio: 'review', npvIdrBn: -30.4, revenue2025IdrBn: 18.17, som2030IdrBn: 34.36, gap2030IdrBn: 16.18,
    pricingUnit: 'per_survey', labRequired: false, module: 'generic',
    description: 'Ullage, sampling and laboratory analysis of liquid bulk cargo.', sopRef: 'SOP-MO-LIQ-01 (demo reference)',
    scope: ['Ullage & temperature', 'Sampling', 'Quantity calculation'], requiredEquipment: ['uti_meter', 'thermometer', 'tablet'],
    requiredEvidence: ev(['overview', 1], ['measurement', 1]), certificateTitle: 'Certificate of Quantity & Quality',
  },
  {
    code: 'HOLD', name: 'Hold Cleanliness & Hatch Cover Test', shortName: 'Hold cleanliness', segment: 'Other', vesselType: 'Bulk carrier',
    portfolio: 'review', npvIdrBn: -2.5, revenue2025IdrBn: 0.12, som2030IdrBn: 9.12, gap2030IdrBn: 9.0,
    pricingUnit: 'per_survey', labRequired: false, module: 'generic',
    description: 'Hold cleanliness inspection and hatch cover weathertightness test.', sopRef: 'SOP-MO-HLD-01 (demo reference)',
    scope: ['Hold cleanliness', 'Hatch cover test', 'Pass / fail record'], requiredEquipment: ['tablet', 'torch'],
    requiredEvidence: ev(['overview', 2]), certificateTitle: 'Hold Cleanliness Certificate',
  },
  {
    code: 'TALLY', name: 'Cargo Tally & Quantity (General & Bag Cargo)', shortName: 'Cargo tally', segment: 'Other', vesselType: 'General cargo',
    portfolio: 'review', npvIdrBn: -38.7, revenue2025IdrBn: 0.03, som2030IdrBn: 4.2, gap2030IdrBn: 4.17,
    pricingUnit: 'per_survey', labRequired: false, module: 'generic',
    description: 'Tally of general and bagged cargo during loading/discharge.', sopRef: 'SOP-MO-TLY-01 (demo reference)',
    scope: ['Tally by hatch', 'Damaged / short-landed record'], requiredEquipment: ['tablet'],
    requiredEvidence: ev(['cargo', 1]), certificateTitle: 'Cargo Tally Report',
  },
  {
    code: 'PNI', name: 'P&I / Pre-purchase Condition Survey', shortName: 'P&I / pre-purchase', segment: 'Other', vesselType: 'All ships',
    portfolio: 'review', npvIdrBn: -0.9, revenue2025IdrBn: 0.07, som2030IdrBn: 3.14, gap2030IdrBn: 3.07,
    pricingUnit: 'per_survey', labRequired: false, module: 'generic',
    description: 'Condition survey for P&I entry or vessel purchase.', sopRef: 'SOP-MO-PNI-01 (demo reference)',
    scope: ['Hull & machinery condition', 'Certificates check', 'Photo report'], requiredEquipment: ['tablet', 'ut_gauge'],
    requiredEvidence: ev(['overview', 3]), certificateTitle: 'Condition Survey Report',
  },
  {
    code: 'LNG', name: 'Custody Transfer – Quantity & Quality LNG', shortName: 'LNG Custody', segment: 'LPG & LNG', vesselType: 'LNG carrier',
    portfolio: 'review', npvIdrBn: -1.9, revenue2025IdrBn: 4.69, som2030IdrBn: 6.13, gap2030IdrBn: 1.43,
    pricingUnit: 'per_transfer', labRequired: false, module: 'generic',
    description: 'LNG custody transfer measurement.', sopRef: 'SOP-MO-LNG-01 (demo reference)',
    scope: ['Opening / closing CTMS', 'Gas sampling', 'Energy calculation'], requiredEquipment: ['tablet', 'gas_detector'],
    requiredEvidence: ev(['measurement', 1], ['overview', 1]), certificateTitle: 'Certificate of Quantity – LNG',
  },
];

export const SERVICES: Service[] = SERVICES_RAW.map((s) => ({ ...s, id: s.code }));

export const VIABLE_CODES: ServiceCode[] = SERVICES.filter((s) => s.portfolio === 'viable').map((s) => s.code);

export function buildTariffs(now: number): Tariff[] {
  const from = iso(now - 160 * DAY);
  const t = (serviceCode: ServiceCode, name: string, unitLabel: string, tiers: Tariff['tiers'], minCharge?: number, notes?: string): Tariff => ({
    id: `TRF-${serviceCode}`, serviceCode, name, unitLabel, tiers, minCharge, effectiveFrom: from, notes, active: true,
  });
  return [
    t('CTR', 'Container condition survey – volume tiers', 'box', [{ min: 1, max: 50, price: 350_000 }, { min: 51, max: 200, price: 300_000 }, { min: 201, price: 260_000 }], 1_500_000, 'Tier price applies to all boxes in the order (FLP M2 tiered pricing). Illustrative demo tariff.'),
    t('STF', 'Stuffing / unstuffing supervision – volume tiers', 'box', [{ min: 1, max: 20, price: 650_000 }, { min: 21, max: 100, price: 575_000 }, { min: 101, price: 500_000 }], 1_950_000, 'Illustrative demo tariff.'),
    t('COAL', 'Coal sampling & analysis – tonnage tiers', 'MT', [{ min: 0, max: 30_000, price: 2_100 }, { min: 30_001, max: 60_000, price: 1_950 }, { min: 60_001, price: 1_850 }], 25_000_000, 'FLP benchmark ~Rp2,000/ton incl. sampling, supervision, lab tests, LHV & LS. Illustrative demo tariff.'),
    t('DRAFT', 'Draft survey (initial + final)', 'survey', [{ min: 1, price: 12_500_000 }], undefined, 'Illustrative demo tariff.'),
    t('LPG', 'LPG custody transfer', 'transfer', [{ min: 1, price: 18_000_000 }], undefined, 'Illustrative demo tariff.'),
    t('BUNKER', 'Bunker survey', 'survey', [{ min: 1, price: 9_500_000 }], undefined, 'Illustrative demo tariff.'),
    t('PRELOAD', 'Pre-loading survey', 'survey', [{ min: 1, price: 15_000_000 }], undefined, 'Illustrative demo tariff.'),
    t('LASH', 'Lashing & securing survey', 'survey', [{ min: 1, price: 8_500_000 }], undefined, 'Illustrative demo tariff.'),
    t('HIRE', 'On/off-hire condition survey', 'survey', [{ min: 1, price: 17_500_000 }], undefined, 'Illustrative demo tariff.'),
    t('TANK', 'Tank / wall-wash inspection', 'survey', [{ min: 1, price: 11_000_000 }], undefined, 'Portfolio under review. Illustrative demo tariff.'),
    t('LIQQ', 'Liquid cargo Q&Q inspection', 'survey', [{ min: 1, price: 16_000_000 }], undefined, 'Portfolio under review. Illustrative demo tariff.'),
    t('HOLD', 'Hold cleanliness & hatch test', 'survey', [{ min: 1, price: 7_500_000 }], undefined, 'Portfolio under review. Illustrative demo tariff.'),
    t('TALLY', 'Cargo tally', 'survey', [{ min: 1, price: 6_000_000 }], undefined, 'Portfolio under review. Illustrative demo tariff.'),
    t('PNI', 'P&I / pre-purchase survey', 'survey', [{ min: 1, price: 14_000_000 }], undefined, 'Portfolio under review. Illustrative demo tariff.'),
    t('LNG', 'LNG custody transfer', 'transfer', [{ min: 1, price: 35_000_000 }], undefined, 'Portfolio under review. Illustrative demo tariff.'),
  ];
}

export const CUSTOMERS: Customer[] = [
  { id: 'CUS-NSL', name: 'Nusantara Shipping Logistics (Demo)', segment: 'Container line & logistics', industry: 'Shipping', npwp: '01.234.567.8-031.000', address: 'Jl. Enggano No. 18, Tanjung Priok', city: 'Jakarta Utara', picName: 'Kevin Halim', picEmail: 'kevin.halim@nusantara-logistics.demo', picPhone: '+62 812-1000-2001', technicalPicId: 'u-ops-01', accountTier: 'Key Account', paymentTermsDays: 30, portalEnabled: true, contractRef: 'FA/MO/2027/014 (demo)', since: '2019' },
  { id: 'CUS-BBE', name: 'Borneo Bara Energi (Demo)', segment: 'Coal mining & export', industry: 'Mining', npwp: '02.345.678.9-731.000', address: 'Jl. A. Yani Km 6', city: 'Banjarmasin', picName: 'Larasati Wulandari', picEmail: 'larasati@borneobara.demo', picPhone: '+62 811-5000-3002', technicalPicId: 'u-ops-03', accountTier: 'Key Account', paymentTermsDays: 30, portalEnabled: true, contractRef: 'LTC/MO/2027/007 (demo)', since: '2016' },
  { id: 'CUS-SPN', name: 'Samudra Petrogas Niaga (Demo)', segment: 'LPG trading', industry: 'Energy', npwp: '03.456.789.0-721.000', address: 'Jl. Jend. Sudirman No. 50', city: 'Balikpapan', picName: 'Michael Gunawan', picEmail: 'michael.g@samudrapetrogas.demo', picPhone: '+62 813-5000-4003', technicalPicId: 'u-ops-04', accountTier: 'Corporate', paymentTermsDays: 30, portalEnabled: true, since: '2021' },
  { id: 'CUS-MNS', name: 'Morowali Nikel Smelting (Demo)', segment: 'Nickel processing', industry: 'Mining', npwp: '04.567.890.1-831.000', address: 'Kawasan Industri, Bahodopi', city: 'Morowali', picName: 'Steven Wirawan', picEmail: 'steven.w@morowalinikel.demo', picPhone: '+62 812-4000-5004', technicalPicId: 'u-ops-05', accountTier: 'Corporate', paymentTermsDays: 45, portalEnabled: true, since: '2022' },
  { id: 'CUS-JCL', name: 'Java Container Lines (Demo)', segment: 'Container line', industry: 'Shipping', npwp: '05.678.901.2-611.000', address: 'Jl. Perak Timur No. 210', city: 'Surabaya', picName: 'Indah Permatasari', picEmail: 'indah.p@javacontainer.demo', picPhone: '+62 811-3000-6005', technicalPicId: 'u-ops-02', accountTier: 'Corporate', paymentTermsDays: 30, portalEnabled: true, since: '2020' },
  { id: 'CUS-MCR', name: 'Mahakam Coal Resources (Demo)', segment: 'Coal mining & export', industry: 'Mining', npwp: '06.789.012.3-722.000', address: 'Jl. Poros Sangatta–Bontang', city: 'Sangatta', picName: 'Reza Aditya', picEmail: 'reza.a@mahakamcoal.demo', picPhone: '+62 812-5500-7006', technicalPicId: 'u-ops-04', accountTier: 'Key Account', paymentTermsDays: 30, portalEnabled: true, contractRef: 'LTC/MO/2027/011 (demo)', since: '2018' },
  { id: 'CUS-SBS', name: 'Selat Bunker Services (Demo)', segment: 'Bunker supply', industry: 'Energy', npwp: '07.890.123.4-721.000', address: 'Jl. Yos Sudarso No. 8', city: 'Balikpapan', picName: 'Hadi Wijaya', picEmail: 'hadi.w@selatbunker.demo', picPhone: '+62 813-5400-8007', technicalPicId: 'u-ops-04', accountTier: 'Spot', paymentTermsDays: 14, portalEnabled: true, since: '2023' },
  { id: 'CUS-CFF', name: 'Cakrawala Freight Forwarding (Demo)', segment: 'Freight forwarding', industry: 'Logistics', npwp: '08.901.234.5-042.000', address: 'Jl. Cakung Cilincing Km 2', city: 'Jakarta Utara', picName: 'Monica Tanjung', picEmail: 'monica.t@cakrawalaff.demo', picPhone: '+62 811-1900-9008', technicalPicId: 'u-ops-01', accountTier: 'Corporate', paymentTermsDays: 30, portalEnabled: true, since: '2021' },
  { id: 'CUS-ACL', name: 'Arafura Charter & Leasing (Demo)', segment: 'Ship chartering', industry: 'Shipping', npwp: '09.012.345.6-073.000', address: 'Jl. Gunung Sahari Raya No. 2', city: 'Jakarta Pusat', picName: 'Daniel Sitompul', picEmail: 'daniel.s@arafuracharter.demo', picPhone: '+62 812-9000-1009', technicalPicId: 'u-ops-01', accountTier: 'Spot', paymentTermsDays: 30, portalEnabled: true, since: '2024' },
  { id: 'CUS-BMU', name: 'Bahari Marine Underwriters (Demo)', segment: 'Marine insurance', industry: 'Insurance', npwp: '10.123.456.7-061.000', address: 'Jl. Basuki Rahmat No. 77', city: 'Surabaya', picName: 'Fransiska Wibowo', picEmail: 'fransiska.w@baharimarine.demo', picPhone: '+62 811-3300-1110', technicalPicId: 'u-ops-02', accountTier: 'Corporate', paymentTermsDays: 30, portalEnabled: true, since: '2022' },
];

function cert(id: string, name: string, issuer: string, number: string, issuedMs: number, expiresMs: number) {
  return { id, name, issuer, number, issuedAt: iso(issuedMs), expiresAt: iso(expiresMs) };
}

interface SurveyorSpec {
  id: string;
  name: string;
  branchId: string;
  comps: ServiceCode[];
  years: number;
  availability?: User['availability'];
  shift?: User['shift'];
  certExpiryDays?: number;
  persona?: string;
}

const SURVEYORS: SurveyorSpec[] = [
  { id: 'u-sv-budi', name: 'Budi Santoso', branchId: 'BR-JKT', comps: ['CTR', 'STF', 'LASH', 'HIRE', 'PRELOAD'], years: 8, persona: 'Container surveyor · Tanjung Priok' },
  { id: 'u-sv-agus', name: 'Agus Prasetyo', branchId: 'BR-BJM', comps: ['DRAFT', 'COAL', 'HOLD', 'PRELOAD'], years: 12, persona: 'Draft & coal surveyor · Banjarmasin' },
  { id: 'u-sv-rizky', name: 'Rizky Maulana', branchId: 'BR-JKT', comps: ['CTR', 'STF'], years: 4 },
  { id: 'u-sv-nur', name: 'Nur Aisyah', branchId: 'BR-JKT', comps: ['CTR', 'STF', 'LASH'], years: 5 },
  { id: 'u-sv-dedi', name: 'Dedi Kurniawan', branchId: 'BR-JKT', comps: ['CTR', 'HIRE', 'LASH', 'PRELOAD'], years: 9, certExpiryDays: -6 },
  { id: 'u-sv-andi', name: 'Andi Saputra', branchId: 'BR-JKT', comps: ['LPG', 'BUNKER', 'DRAFT'], years: 7 },
  { id: 'u-sv-wahyu', name: 'Wahyu Setiawan', branchId: 'BR-SBY', comps: ['CTR', 'STF', 'DRAFT'], years: 6 },
  { id: 'u-sv-eko', name: 'Eko Wijaya', branchId: 'BR-SBY', comps: ['DRAFT', 'COAL', 'PRELOAD', 'LASH'], years: 10 },
  { id: 'u-sv-galih', name: 'Galih Permana', branchId: 'BR-SBY', comps: ['CTR', 'STF', 'HIRE'], years: 3, availability: 'leave' },
  { id: 'u-sv-hendro', name: 'Hendro Saputro', branchId: 'BR-BHD', comps: ['DRAFT', 'COAL'], years: 8 },
  { id: 'u-sv-made', name: 'Made Adi Putra', branchId: 'BR-BHD', comps: ['COAL', 'PRELOAD', 'DRAFT'], years: 5, shift: 'Night (19–07)' },
  { id: 'u-sv-taufik', name: 'Taufik Rahman', branchId: 'BR-BJM', comps: ['COAL', 'DRAFT'], years: 6 },
  { id: 'u-sv-irfan', name: 'Irfan Syahputra', branchId: 'BR-BPN', comps: ['LPG', 'BUNKER', 'DRAFT'], years: 9 },
  { id: 'u-sv-putri', name: 'Putri Anggraini', branchId: 'BR-BPN', comps: ['LPG', 'BUNKER'], years: 4 },
  { id: 'u-sv-yoga', name: 'Yoga Pratama', branchId: 'BR-BON', comps: ['LPG', 'DRAFT', 'COAL'], years: 6 },
  { id: 'u-sv-arif', name: 'Arif Firmansyah', branchId: 'BR-SGT', comps: ['COAL', 'DRAFT', 'HOLD'], years: 11 },
  { id: 'u-sv-rahmat', name: 'Rahmat Hidayat', branchId: 'BR-SGT', comps: ['COAL', 'PRELOAD'], years: 3, shift: 'Night (19–07)' },
];

const CERT_FOR: Partial<Record<ServiceCode, string>> = {
  CTR: 'Container Inspector (CSC/IICL-based) – in-house brevet',
  STF: 'Container Inspector (CSC/IICL-based) – in-house brevet',
  DRAFT: 'Draught Surveyor Competency',
  COAL: 'Coal Sampling Competency (SKKNI-based)',
  LPG: 'Petroleum & Gas Measurement Competency',
  BUNKER: 'Petroleum & Gas Measurement Competency',
  LASH: 'Cargo Securing Inspector – in-house brevet',
  HIRE: 'Marine Condition Surveyor – in-house brevet',
  PRELOAD: 'Marine Condition Surveyor – in-house brevet',
};

export function buildUsers(now: number): User[] {
  const users: User[] = [
    { id: 'u-exec-01', name: 'Ratna Kusumawardani', email: 'ratna.k@marineone.demo', role: 'executive', title: 'SVP Marine Services (demo persona)', phone: '+62 811-100-0001', persona: 'Board / management view' },
    { id: 'u-ops-01', name: 'Dimas Ardiansyah', email: 'dimas.a@marineone.demo', role: 'ops', title: 'Operations Coordinator – Tanjung Priok', phone: '+62 811-100-0101', branchId: 'BR-JKT', persona: 'Order Hub & Dispatch · Tanjung Priok' },
    { id: 'u-ops-02', name: 'Siti Rahmawati', email: 'siti.r@marineone.demo', role: 'ops', title: 'Operations Coordinator – Tanjung Perak', phone: '+62 811-100-0102', branchId: 'BR-SBY' },
    { id: 'u-ops-03', name: 'Yusuf Hidayat', email: 'yusuf.h@marineone.demo', role: 'ops', title: 'Operations Coordinator – Banjarmasin', phone: '+62 811-100-0103', branchId: 'BR-BJM' },
    { id: 'u-ops-04', name: 'Fajar Nugroho', email: 'fajar.n@marineone.demo', role: 'ops', title: 'Operations Coordinator – Balikpapan & Bontang', phone: '+62 811-100-0104', branchId: 'BR-BPN' },
    { id: 'u-ops-05', name: 'Ahmad Fauzi', email: 'ahmad.f@marineone.demo', role: 'ops', title: 'Operations Coordinator – Bahodopi', phone: '+62 811-100-0105', branchId: 'BR-BHD' },
    { id: 'u-qa-01', name: 'Maria Lestari', email: 'maria.l@marineone.demo', role: 'qaqc', title: 'QA/QC Reviewer – Marine', phone: '+62 811-100-0201', branchId: 'BR-JKT', persona: 'Technical review & e-Certificate' },
    { id: 'u-qa-02', name: 'Bambang Sutrisno', email: 'bambang.s@marineone.demo', role: 'qaqc', title: 'QA/QC Reviewer – Kalimantan', phone: '+62 811-100-0202', branchId: 'BR-BJM' },
    { id: 'u-lab-01', name: 'Dewi Puspitasari', email: 'dewi.p@marineone.demo', role: 'lab', title: 'Laboratory Officer – Coal (SIMLAB)', phone: '+62 811-100-0301', branchId: 'BR-SGT', persona: 'Samples, results & COA' },
    { id: 'u-lab-02', name: 'Joko Susilo', email: 'joko.s@marineone.demo', role: 'lab', title: 'Laboratory Analyst – Banjarmasin', phone: '+62 811-100-0302', branchId: 'BR-BJM' },
    { id: 'u-fin-01', name: 'Rina Marlina', email: 'rina.m@marineone.demo', role: 'finance', title: 'Finance Officer – Billing & Collection', phone: '+62 811-100-0401', persona: 'Invoices & payments (ERP Pranata sim.)' },
  ];
  for (const s of SURVEYORS) {
    const branch = BRANCHES.find((b) => b.id === s.branchId)!;
    const certNames = [...new Set(s.comps.map((c) => CERT_FOR[c]).filter(Boolean) as string[])];
    const certifications = certNames.map((name, i) => {
      const expiryDays = i === 0 && s.certExpiryDays !== undefined ? s.certExpiryDays : 120 + ((s.years * 37 + i * 91) % 500);
      return cert(`${s.id}-c${i}`, name, i % 2 === 0 ? 'SUCOFINDO Marine Academy (demo)' : 'LSP-accredited body (demo)', `MO-CRT-${s.id.slice(5, 9).toUpperCase()}-${100 + i}`, now - (730 - expiryDays) * DAY, now + expiryDays * DAY);
    });
    certifications.push(cert(`${s.id}-bst`, 'Basic Safety Training (BST) / HSE induction', 'Maritime training centre (demo)', `BST-${s.id.slice(5, 9).toUpperCase()}`, now - 400 * DAY, now + (300 + s.years * 20) * DAY));
    users.push({
      id: s.id,
      name: s.name,
      email: `${s.name.toLowerCase().split(' ')[0]}.${s.name.toLowerCase().split(' ').slice(-1)[0][0]}@marineone.demo`,
      role: 'surveyor',
      title: `Marine Surveyor – ${branch.name}`,
      phone: `+62 812-77${String(SURVEYORS.indexOf(s)).padStart(2, '0')}-${String(1000 + s.years * 13).slice(0, 4)}`,
      branchId: s.branchId,
      competencies: s.comps,
      certifications,
      availability: s.availability ?? 'on_duty',
      shift: s.shift ?? 'Day (07–19)',
      homeBase: { lat: branch.lat + ((s.years % 3) - 1) * 0.01, lng: branch.lng + ((s.years % 4) - 1.5) * 0.01 },
      emergencyContact: `Coordinator ${branch.headName} · +62 811-100-01${String(BRANCHES.indexOf(branch) + 1).padStart(2, '0')}`,
      yearsExperience: s.years,
      persona: s.persona,
    });
  }
  const custUsers: [string, string, string][] = [
    ['u-cus-nsl', 'CUS-NSL', 'Logistics Manager'],
    ['u-cus-bbe', 'CUS-BBE', 'Shipping & Export Manager'],
    ['u-cus-spn', 'CUS-SPN', 'Terminal Operations Lead'],
    ['u-cus-mns', 'CUS-MNS', 'Logistics Superintendent'],
    ['u-cus-jcl', 'CUS-JCL', 'Equipment Control Manager'],
    ['u-cus-mcr', 'CUS-MCR', 'Marketing & Shipping Manager'],
    ['u-cus-sbs', 'CUS-SBS', 'Operations Manager'],
    ['u-cus-cff', 'CUS-CFF', 'Customer Service Lead'],
    ['u-cus-acl', 'CUS-ACL', 'Chartering Manager'],
    ['u-cus-bmu', 'CUS-BMU', 'Marine Claims Officer'],
  ];
  for (const [id, customerId, title] of custUsers) {
    const c = CUSTOMERS.find((x) => x.id === customerId)!;
    users.push({ id, name: c.picName, email: c.picEmail, role: 'customer', title: `${title} – ${c.name}`, phone: c.picPhone, customerId, persona: id === 'u-cus-nsl' ? 'Customer · Nusantara Shipping Logistics (Demo)' : undefined });
  }
  return users;
}

/* ---------- Vessels (fictional, simulated particulars & AIS) ---------- */

interface VesselSpec {
  id: string;
  name: string;
  type: Vessel['type'];
  flag: string;
  mid: string;
  built: number;
  loa: number;
  lbp: number;
  beam: number;
  depth: number;
  draft: number;
  dwt: number;
  gt: number;
  lightship: number;
  teu?: number;
  op?: string;
  pos: [number, number];
  heading: number;
  speed: number;
  nav: Vessel['navStatus'];
  dest?: string;
  last?: string;
  etaH?: number;
  etdH?: number;
}

const VESSELS: VesselSpec[] = [
  { id: 'v-nstar', name: 'MV Nusantara Star', type: 'Container Ship', flag: 'Indonesia', mid: '525', built: 2012, loa: 172.0, lbp: 161.3, beam: 27.3, depth: 14.2, draft: 9.8, dwt: 21500, gt: 17200, lightship: 7350, teu: 1700, op: 'CUS-NSL', pos: [-6.1012, 106.8962], heading: 32, speed: 0, nav: 'moored', dest: 'loc-priok-ct', last: 'loc-perak-ct', etaH: -6.5, etdH: 30 },
  { id: 'v-jhor', name: 'MV Java Horizon', type: 'Container Ship', flag: 'Indonesia', mid: '525', built: 2015, loa: 208.0, lbp: 196.0, beam: 30.0, depth: 16.5, draft: 11.0, dwt: 34000, gt: 27800, lightship: 10600, teu: 2500, op: 'CUS-JCL', pos: [-6.18, 110.4], heading: 96, speed: 14.2, nav: 'underway', dest: 'loc-perak-ct', last: 'loc-priok-ct', etaH: 15 },
  { id: 'v-sexp', name: 'MV Sunda Express', type: 'Container Ship', flag: 'Indonesia', mid: '525', built: 2009, loa: 147.0, lbp: 138.5, beam: 23.25, depth: 11.5, draft: 8.5, dwt: 13700, gt: 10900, lightship: 4900, teu: 1100, op: 'CUS-NSL', pos: [-6.035, 106.871], heading: 210, speed: 0.2, nav: 'at_anchor', dest: 'loc-priok-ct', last: 'loc-bjm-port', etaH: 5 },
  { id: 'v-pvoy', name: 'MV Perak Voyager', type: 'Container Ship', flag: 'Indonesia', mid: '525', built: 2014, loa: 180.0, lbp: 170.0, beam: 28.0, depth: 14.5, draft: 10.0, dwt: 23800, gt: 18900, lightship: 7900, teu: 1800, op: 'CUS-JCL', pos: [-7.1985, 112.7262], heading: 300, speed: 0, nav: 'moored', dest: 'loc-perak-ct', last: 'loc-priok-ct', etaH: -10, etdH: 14 },
  { id: 'v-arbr', name: 'MV Arafura Breeze', type: 'Container Ship', flag: 'Panama', mid: '355', built: 2011, loa: 141.0, lbp: 132.0, beam: 22.5, depth: 11.2, draft: 8.2, dwt: 12500, gt: 9900, lightship: 4600, teu: 1000, op: 'CUS-ACL', pos: [-6.028, 106.892], heading: 150, speed: 0.1, nav: 'at_anchor', dest: 'loc-priok-anch', last: 'loc-perak-anch', etaH: -20 },
  { id: 'v-kmer', name: 'MV Karimun Mercury', type: 'Container Ship', flag: 'Singapore', mid: '564', built: 2016, loa: 196.0, lbp: 185.0, beam: 30.2, depth: 15.8, draft: 10.8, dwt: 30500, gt: 25400, lightship: 9800, teu: 2200, op: 'CUS-CFF', pos: [-3.9, 107.6], heading: 160, speed: 15.1, nav: 'underway', dest: 'loc-priok-ct', etaH: 20 },
  { id: 'v-malsun', name: 'MV Malacca Sun', type: 'Container Ship', flag: 'Liberia', mid: '636', built: 2013, loa: 161.0, lbp: 151.0, beam: 25.0, depth: 13.0, draft: 9.2, dwt: 17800, gt: 14100, lightship: 6100, teu: 1400, op: 'CUS-NSL', pos: [-5.62, 106.58], heading: 140, speed: 12.4, nav: 'arriving', dest: 'loc-priok-ct', etaH: 4 },
  { id: 'v-lombok', name: 'MV Lombok Strait', type: 'Container Ship', flag: 'Indonesia', mid: '525', built: 2010, loa: 155.0, lbp: 145.0, beam: 24.0, depth: 12.2, draft: 8.8, dwt: 15600, gt: 12300, lightship: 5300, teu: 1300, op: 'CUS-JCL', pos: [-4.4, 117.9], heading: 220, speed: 13.0, nav: 'underway', dest: 'loc-perak-ct', etaH: 38 },
  { id: 'v-bpride', name: 'MV Borneo Pride', type: 'Bulk Carrier', flag: 'Panama', mid: '356', built: 2014, loa: 199.9, lbp: 190.0, beam: 32.26, depth: 18.3, draft: 12.8, dwt: 57300, gt: 32800, lightship: 10200, op: 'CUS-BBE', pos: [-3.975, 114.548], heading: 205, speed: 0, nav: 'at_anchor', dest: 'loc-bjm-taboneo', last: 'loc-perak-anch', etaH: -22, etdH: 48 },
  { id: 'v-sebuku', name: 'MV Sebuku Glory', type: 'Bulk Carrier', flag: 'Marshall Islands', mid: '538', built: 2012, loa: 189.9, lbp: 182.0, beam: 32.26, depth: 17.8, draft: 12.6, dwt: 55800, gt: 31200, lightship: 9800, op: 'CUS-BBE', pos: [-3.99, 114.585], heading: 190, speed: 0, nav: 'at_anchor', dest: 'loc-bjm-taboneo', etaH: -40 },
  { id: 'v-barito', name: 'MV Barito Queen', type: 'Bulk Carrier', flag: 'Indonesia', mid: '525', built: 2008, loa: 189.0, lbp: 181.0, beam: 32.2, depth: 17.5, draft: 12.3, dwt: 52400, gt: 30100, lightship: 9600, op: 'CUS-BBE', pos: [-5.1, 113.6], heading: 20, speed: 11.6, nav: 'arriving', dest: 'loc-bjm-taboneo', etaH: 11 },
  { id: 'v-mspirit', name: 'MV Mahakam Spirit', type: 'Bulk Carrier', flag: 'Panama', mid: '357', built: 2013, loa: 225.0, lbp: 217.0, beam: 32.26, depth: 19.6, draft: 14.1, dwt: 76500, gt: 40100, lightship: 12100, op: 'CUS-MCR', pos: [0.528, 117.655], heading: 75, speed: 0, nav: 'moored', dest: 'loc-sgt-terminal', etaH: -16, etdH: 26 },
  { id: 'v-kfort', name: 'MV Kutai Fortune', type: 'Bulk Carrier', flag: 'Liberia', mid: '636', built: 2017, loa: 229.0, lbp: 222.0, beam: 32.26, depth: 20.0, draft: 14.4, dwt: 81200, gt: 43000, lightship: 12800, op: 'CUS-MCR', pos: [0.6, 117.75], heading: 260, speed: 0.1, nav: 'at_anchor', dest: 'loc-sgt-terminal', etaH: -8 },
  { id: 'v-cpearl', name: 'MV Celebes Pearl', type: 'Bulk Carrier', flag: 'Indonesia', mid: '525', built: 2011, loa: 180.0, lbp: 172.0, beam: 30.0, depth: 15.5, draft: 10.4, dwt: 38200, gt: 23400, lightship: 8300, op: 'CUS-MNS', pos: [-2.8165, 122.1745], heading: 118, speed: 0, nav: 'moored', dest: 'loc-bhd-jetty', etaH: -30, etdH: 20 },
  { id: 'v-morore', name: 'MV Morowali Ore', type: 'Bulk Carrier', flag: 'Hong Kong', mid: '477', built: 2015, loa: 190.0, lbp: 183.0, beam: 32.26, depth: 18.0, draft: 12.5, dwt: 56500, gt: 32000, lightship: 9900, op: 'CUS-MNS', pos: [-3.6, 122.9], heading: 320, speed: 12.1, nav: 'arriving', dest: 'loc-bhd-anch', etaH: 6 },
  { id: 'v-tomini', name: 'MV Tomini Bay', type: 'General Cargo', flag: 'Indonesia', mid: '525', built: 2010, loa: 118.0, lbp: 110.0, beam: 19.6, depth: 9.8, draft: 7.4, dwt: 8900, gt: 6400, lightship: 3100, op: 'CUS-MNS', pos: [-2.86, 122.24], heading: 95, speed: 0, nav: 'at_anchor', dest: 'loc-bhd-anch', etaH: -12 },
  { id: 'v-karimata', name: 'MV Karimata Trader', type: 'General Cargo', flag: 'Indonesia', mid: '525', built: 2007, loa: 126.0, lbp: 118.0, beam: 20.2, depth: 10.2, draft: 7.8, dwt: 10200, gt: 7300, lightship: 3500, op: 'CUS-BMU', pos: [-7.2035, 112.7375], heading: 10, speed: 0, nav: 'moored', dest: 'loc-perak-jamrud', etaH: -18, etdH: 22 },
  { id: 'v-banda', name: 'MV Banda Trader', type: 'General Cargo', flag: 'Indonesia', mid: '525', built: 2012, loa: 132.0, lbp: 124.0, beam: 21.0, depth: 10.8, draft: 8.0, dwt: 11800, gt: 8200, lightship: 3900, op: 'CUS-BMU', pos: [-6.6, 111.9], heading: 100, speed: 11.2, nav: 'underway', dest: 'loc-perak-jamrud', etaH: 9 },
  { id: 'v-lpg-sm', name: 'LPG Selat Makassar', type: 'LPG Carrier', flag: 'Indonesia', mid: '525', built: 2016, loa: 99.9, lbp: 94.0, beam: 17.2, depth: 8.6, draft: 6.2, dwt: 5600, gt: 4900, lightship: 2600, op: 'CUS-SPN', pos: [-1.2655, 116.799], heading: 225, speed: 0, nav: 'moored', dest: 'loc-bpn-lpg', etaH: -9, etdH: 12 },
  { id: 'v-lpg-bb', name: 'LPG Bontang Bay', type: 'LPG Carrier', flag: 'Indonesia', mid: '525', built: 2018, loa: 105.0, lbp: 98.5, beam: 18.0, depth: 9.0, draft: 6.5, dwt: 6400, gt: 5500, lightship: 2850, op: 'CUS-SPN', pos: [0.08, 117.53], heading: 270, speed: 0, nav: 'at_anchor', dest: 'loc-bon-jetty', etaH: -5 },
  { id: 'v-lpg-nt', name: 'LPG Natuna Gas', type: 'LPG Carrier', flag: 'Singapore', mid: '566', built: 2019, loa: 120.0, lbp: 113.0, beam: 19.8, depth: 10.8, draft: 7.2, dwt: 9300, gt: 8100, lightship: 3600, op: 'CUS-SPN', pos: [-5.4, 107.9], heading: 255, speed: 13.4, nav: 'underway', dest: 'loc-priok-lpg', etaH: 10 },
  { id: 'v-mt-sj', name: 'MT Samudra Jaya', type: 'Tanker', flag: 'Indonesia', mid: '525', built: 2009, loa: 84.0, lbp: 79.0, beam: 14.0, depth: 6.8, draft: 5.2, dwt: 3500, gt: 2400, lightship: 1250, op: 'CUS-SBS', pos: [-1.318, 116.884], heading: 180, speed: 0.1, nav: 'at_anchor', dest: 'loc-bpn-anch', etaH: -3 },
  { id: 'v-mt-kb', name: 'MT Kalimantan Breeze', type: 'Tanker', flag: 'Indonesia', mid: '525', built: 2014, loa: 144.0, lbp: 136.0, beam: 23.0, depth: 12.5, draft: 9.0, dwt: 17500, gt: 11300, lightship: 5200, op: 'CUS-SBS', pos: [-1.33, 116.9], heading: 45, speed: 0.1, nav: 'at_anchor', dest: 'loc-bpn-anch', etaH: -14 },
  { id: 'v-tb-kapuas', name: 'TB Kapuas 08 / BG Kapuas 3008', type: 'Tug & Barge', flag: 'Indonesia', mid: '525', built: 2019, loa: 91.4, lbp: 88.0, beam: 24.4, depth: 5.5, draft: 4.9, dwt: 8000, gt: 2700, lightship: 1600, op: 'CUS-BBE', pos: [-3.6, 114.5], heading: 180, speed: 5.1, nav: 'underway', dest: 'loc-bjm-taboneo', etaH: 7 },
];

export function buildVessels(now: number): Vessel[] {
  return VESSELS.map((s, i) => {
    const imo = imoWithCheck(981_200 + i * 37 + (i % 3) * 5);
    const isBulk = s.type === 'Bulk Carrier';
    const v: Vessel = {
      id: s.id,
      name: s.name,
      imo,
      mmsi: `${s.mid}${String(410_100 + i * 917).padStart(6, '0')}`,
      callSign: s.mid === '525' ? `PO${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(70 + (i % 20))}` : `${String.fromCharCode(51 + (i % 5))}E${String.fromCharCode(65 + (i % 26))}${i % 10}`,
      type: s.type,
      flag: s.flag,
      built: s.built,
      loa: s.loa,
      lbp: s.lbp,
      beam: s.beam,
      depth: s.depth,
      summerDraft: s.draft,
      dwt: s.dwt,
      gt: s.gt,
      lightship: s.lightship,
      teu: s.teu,
      operatorCustomerId: s.op,
      position: { lat: s.pos[0], lng: s.pos[1] },
      heading: s.heading,
      speed: s.speed,
      navStatus: s.nav,
      destinationLocationId: s.dest,
      lastPortLocationId: s.last,
      eta: s.etaH !== undefined ? iso(now + s.etaH * 3600_000) : undefined,
      etd: s.etdH !== undefined ? iso(now + s.etdH * 3600_000) : undefined,
      lastAisAt: iso(now - (i % 7) * 60_000),
      draftMarks: { fwdFromFP: round2(s.lbp * 0.0126), aftFromAP: round2(s.lbp * 0.032), midFromMid: 0.2 },
    };
    if (isBulk || s.type === 'General Cargo' || s.type === 'Tanker' || s.type === 'Container Ship' || s.type === 'LPG Carrier' || s.type === 'Tug & Barge') {
      v.hydro = hydroFor(s);
    }
    return v;
  });
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/** Simulated hydrostatic model coefficients (NOT vessel data). */
function hydroFor(s: VesselSpec) {
  // Target: displacement at summer draft ≈ lightship + DWT
  const rhoLB = 1.025 * s.lbp * s.beam;
  const k = 0.0857;
  const target = s.lightship + s.dwt;
  // target = rhoLB * (cb0*T + k*T)  => cb0 = target/(rhoLB*T) - k
  const cb0 = round4(target / (rhoLB * s.draft) - k);
  const scale = s.lbp / 190;
  return {
    cb0,
    cbk: k,
    lcf0: round2(-4.6 * scale),
    lcfk: round2(0.36 * scale),
    mtc0: Math.round(640 * Math.pow(scale, 3) * (s.beam / 32.26)),
    mtck: round2(14 * Math.pow(scale, 2.5)),
  };
}
function round4(n: number) {
  return Math.round(n * 10000) / 10000;
}

/* ---------- Equipment & calibration ---------- */

const EQUIP_NAMES: Record<EquipmentType, string> = {
  hydrometer: 'Glass hydrometer set (0.990–1.040)',
  draft_kit: 'Draft reading kit (binoculars, rangefinder)',
  sounding_tape: 'Sounding tape with bob, 30 m',
  thermometer: 'Digital cup-case thermometer',
  uti_meter: 'UTI tape (ullage / temperature / interface)',
  gas_detector: 'Portable multi-gas detector',
  sampling_kit: 'Coal increment sampling kit',
  tablet: 'Rugged field tablet (DEV)',
  measuring_tape: 'Steel measuring tape, 10 m',
  ut_gauge: 'Ultrasonic thickness gauge',
  pressure_gauge: 'Digital pressure gauge',
  torch: 'Intrinsically safe torch',
};
export const CALIBRATED_TYPES: EquipmentType[] = ['hydrometer', 'sounding_tape', 'thermometer', 'uti_meter', 'gas_detector', 'measuring_tape', 'ut_gauge', 'pressure_gauge'];

const EQUIP_PLAN: Record<string, EquipmentType[]> = {
  'BR-JKT': ['tablet', 'tablet', 'tablet', 'tablet', 'measuring_tape', 'measuring_tape', 'measuring_tape', 'torch', 'torch', 'torch', 'uti_meter', 'thermometer', 'pressure_gauge', 'gas_detector', 'gas_detector', 'sounding_tape', 'hydrometer', 'draft_kit', 'ut_gauge'],
  'BR-SBY': ['tablet', 'tablet', 'measuring_tape', 'measuring_tape', 'torch', 'torch', 'hydrometer', 'draft_kit', 'sounding_tape', 'sampling_kit'],
  'BR-BHD': ['tablet', 'tablet', 'hydrometer', 'draft_kit', 'sounding_tape', 'sampling_kit', 'sampling_kit', 'measuring_tape'],
  'BR-BJM': ['tablet', 'tablet', 'tablet', 'hydrometer', 'hydrometer', 'draft_kit', 'draft_kit', 'sounding_tape', 'sounding_tape', 'sampling_kit', 'sampling_kit', 'torch'],
  'BR-BPN': ['tablet', 'tablet', 'uti_meter', 'uti_meter', 'thermometer', 'thermometer', 'pressure_gauge', 'gas_detector', 'sounding_tape', 'hydrometer', 'draft_kit'],
  'BR-BON': ['tablet', 'uti_meter', 'thermometer', 'pressure_gauge', 'gas_detector', 'hydrometer', 'draft_kit', 'sounding_tape', 'sampling_kit'],
  'BR-SGT': ['tablet', 'tablet', 'sampling_kit', 'sampling_kit', 'hydrometer', 'draft_kit', 'sounding_tape', 'torch'],
};

const TAG: Record<EquipmentType, string> = {
  hydrometer: 'HYD', draft_kit: 'DRK', sounding_tape: 'SND', thermometer: 'THM', uti_meter: 'UTI', gas_detector: 'GAS', sampling_kit: 'SMP', tablet: 'TAB', measuring_tape: 'MTP', ut_gauge: 'UTG', pressure_gauge: 'PRG', torch: 'TOR',
};

export function buildEquipment(now: number): { equipment: Equipment[]; calibrations: { id: string; equipmentId: string; calibratedAt: string; dueAt: string; certificateNo: string; lab: string; result: 'Pass' | 'Adjusted' | 'Fail' }[] } {
  const equipment: Equipment[] = [];
  const calibrations: ReturnType<typeof buildEquipment>['calibrations'] = [];
  let n = 0;
  for (const [branchId, types] of Object.entries(EQUIP_PLAN)) {
    const code = branchId.slice(3);
    const counters: Partial<Record<EquipmentType, number>> = {};
    for (const type of types) {
      counters[type] = (counters[type] ?? 0) + 1;
      n++;
      const tag = `${code}-${TAG[type]}-${String(counters[type]).padStart(2, '0')}`;
      const calibrated = CALIBRATED_TYPES.includes(type);
      // Deterministic calibration spread: most valid, a few expiring soon, two expired
      let dueDays = 40 + ((n * 53) % 300);
      if (tag === 'JKT-GAS-02') dueDays = -10;
      if (tag === 'BJM-HYD-02') dueDays = -3;
      if (tag === 'SBY-SND-01' || tag === 'BPN-THM-02' || tag === 'JKT-MTP-03') dueDays = 6 + (n % 7);
      if (!calibrated) dueDays = 3650;
      const due = now + dueDays * DAY;
      const last = calibrated ? due - 365 * DAY : now - 200 * DAY;
      const id = `EQ-${tag}`;
      equipment.push({
        id,
        tag,
        name: EQUIP_NAMES[type],
        type,
        branchId,
        serial: `SN-${(17_000 + n * 211).toString(36).toUpperCase()}`,
        status: 'available',
        calibrationDue: new Date(due).toISOString(),
        lastCalibrated: new Date(last).toISOString(),
      });
      if (calibrated) {
        calibrations.push({ id: `CAL-${tag}-1`, equipmentId: id, calibratedAt: new Date(last).toISOString(), dueAt: new Date(due).toISOString(), certificateNo: `KAL/${code}/${2026 + (last > now - 200 * DAY ? 1 : 0)}/${String(300 + n).padStart(4, '0')}`, lab: 'Accredited calibration laboratory (demo)', result: n % 9 === 0 ? 'Adjusted' : 'Pass' });
        calibrations.push({ id: `CAL-${tag}-0`, equipmentId: id, calibratedAt: new Date(last - 365 * DAY).toISOString(), dueAt: new Date(last).toISOString(), certificateNo: `KAL/${code}/${2025 + (last > now - 200 * DAY ? 1 : 0)}/${String(120 + n).padStart(4, '0')}`, lab: 'Accredited calibration laboratory (demo)', result: 'Pass' });
      }
    }
  }
  return { equipment, calibrations };
}
