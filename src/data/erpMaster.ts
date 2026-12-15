/**
 * ERP master data for order classification – DEMO COPY.
 *
 * In production Order Hub reads this list from the ERP master (the same master SIMLAB uses) and refreshes its
 * cached copy on a schedule, so both systems always send identical codes. The codes and names below are
 * illustrative placeholders for the demo, not SUCOFINDO's real ERP codes.
 */
import type { ErpClassification, ServiceCode } from './types';

export interface ErpBidangJasa {
  code: string;
  name: string;
  orderType: string;
  orderTypeName: string;
}
export interface ErpKelompokKomoditi {
  code: string;
  name: string;
  objects: { code: string; name: string }[];
}

export const ERP_MASTER_NOTE = 'Demo master data – replace with the ERP master list that SIMLAB also uses.';

export const ERP_BIDANG_JASA: ErpBidangJasa[] = [
  { code: 'BJ-MAR', name: 'Inspeksi Maritim & Kargo', orderType: 'OT-INS', orderTypeName: 'Order Jasa Inspeksi' },
  { code: 'BJ-KMD', name: 'Inspeksi & Pengujian Komoditi', orderType: 'OT-KMD', orderTypeName: 'Order Jasa Inspeksi & Pengujian' },
  { code: 'BJ-MGS', name: 'Inspeksi Migas', orderType: 'OT-MGS', orderTypeName: 'Order Jasa Migas' },
  { code: 'BJ-SRV', name: 'Survei Kapal', orderType: 'OT-SRV', orderTypeName: 'Order Jasa Survei Kapal' },
];

export const ERP_KOMODITI: ErpKelompokKomoditi[] = [
  {
    code: 'KK-BTB',
    name: 'Batubara',
    objects: [
      { code: 'OK-BTB-01', name: 'Batubara termal (steam coal)' },
      { code: 'OK-BTB-02', name: 'Batubara kokas (coking coal)' },
    ],
  },
  {
    code: 'KK-MNR',
    name: 'Mineral & bijih logam',
    objects: [
      { code: 'OK-MNR-01', name: 'Bijih nikel' },
      { code: 'OK-MNR-02', name: 'Bijih besi' },
      { code: 'OK-MNR-03', name: 'Bauksit' },
    ],
  },
  {
    code: 'KK-MGS',
    name: 'Migas & produk turunan',
    objects: [
      { code: 'OK-MGS-01', name: 'LPG' },
      { code: 'OK-MGS-02', name: 'LNG' },
      { code: 'OK-MGS-03', name: 'Bahan bakar kapal (bunker)' },
      { code: 'OK-MGS-04', name: 'Minyak mentah & BBM' },
    ],
  },
  {
    code: 'KK-CAI',
    name: 'Curah cair non-migas',
    objects: [
      { code: 'OK-CAI-01', name: 'CPO & turunannya' },
      { code: 'OK-CAI-02', name: 'Bahan kimia cair' },
    ],
  },
  {
    code: 'KK-UMM',
    name: 'Kargo umum & peti kemas',
    objects: [
      { code: 'OK-UMM-01', name: 'Peti kemas' },
      { code: 'OK-UMM-02', name: 'Produk baja & kargo proyek' },
      { code: 'OK-UMM-03', name: 'Kargo umum & karungan' },
    ],
  },
  {
    code: 'KK-KPL',
    name: 'Kapal & aset maritim',
    objects: [{ code: 'OK-KPL-01', name: 'Kapal (lambung, mesin & palka)' }],
  },
];

export const bidangJasaOf = (code?: string) => ERP_BIDANG_JASA.find((b) => b.code === code);
export const kelompokOf = (code?: string) => ERP_KOMODITI.find((k) => k.code === code);
export const objekOf = (kelompok?: string, code?: string) => kelompokOf(kelompok)?.objects.find((o) => o.code === code);
/** ERP Order Type follows Bidang Jasa; it is never chosen on its own. */
export const orderTypeFor = (bidangJasa?: string) => bidangJasaOf(bidangJasa)?.orderType ?? '';

/** Problems with a classification; empty when it is complete and consistent with the master. */
export function erpErrors(erp?: Partial<ErpClassification>): string[] {
  const errs: string[] = [];
  const bj = bidangJasaOf(erp?.bidangJasa);
  if (!bj) errs.push('Bidang Jasa is required');
  else if (erp?.orderType !== bj.orderType) errs.push('ERP Order Type does not match Bidang Jasa');
  const kk = kelompokOf(erp?.kelompokKomoditi);
  if (!kk) errs.push('Kelompok Komoditi ERP is required');
  if (!erp?.objekKomoditi) errs.push('Objek Komoditi ERP is required');
  else if (kk && !objekOf(kk.code, erp.objekKomoditi)) errs.push('Objek Komoditi ERP does not belong to the selected Kelompok Komoditi ERP');
  return errs;
}

const BIDANG_BY_SERVICE: Record<ServiceCode, string> = {
  CTR: 'BJ-MAR', STF: 'BJ-MAR', DRAFT: 'BJ-MAR', PRELOAD: 'BJ-MAR', LASH: 'BJ-MAR', TALLY: 'BJ-MAR', HOLD: 'BJ-MAR',
  COAL: 'BJ-KMD', LIQQ: 'BJ-KMD', TANK: 'BJ-KMD',
  LPG: 'BJ-MGS', LNG: 'BJ-MGS', BUNKER: 'BJ-MGS',
  HIRE: 'BJ-SRV', PNI: 'BJ-SRV',
};

/** Cargo types of the order form and of the demo data → [Kelompok, Objek]. */
const KOMODITI_BY_CARGO: [RegExp, string, string][] = [
  [/container/i, 'KK-UMM', 'OK-UMM-01'],
  [/coal/i, 'KK-BTB', 'OK-BTB-01'],
  [/nickel|mineral|ore/i, 'KK-MNR', 'OK-MNR-01'],
  [/lng/i, 'KK-MGS', 'OK-MGS-02'],
  [/lpg|liquefied gas/i, 'KK-MGS', 'OK-MGS-01'],
  [/bunker|fuel/i, 'KK-MGS', 'OK-MGS-03'],
  [/liquid bulk|cpo/i, 'KK-CAI', 'OK-CAI-01'],
  [/steel|breakbulk|project/i, 'KK-UMM', 'OK-UMM-02'],
  [/vessel/i, 'KK-KPL', 'OK-KPL-01'],
  [/general/i, 'KK-UMM', 'OK-UMM-03'],
];
const KOMODITI_BY_SERVICE: Partial<Record<ServiceCode, [string, string]>> = {
  CTR: ['KK-UMM', 'OK-UMM-01'], STF: ['KK-UMM', 'OK-UMM-01'], COAL: ['KK-BTB', 'OK-BTB-01'], DRAFT: ['KK-BTB', 'OK-BTB-01'], HOLD: ['KK-BTB', 'OK-BTB-01'],
  LPG: ['KK-MGS', 'OK-MGS-01'], LNG: ['KK-MGS', 'OK-MGS-02'], BUNKER: ['KK-MGS', 'OK-MGS-03'], LIQQ: ['KK-CAI', 'OK-CAI-01'], TANK: ['KK-CAI', 'OK-CAI-01'],
  PRELOAD: ['KK-UMM', 'OK-UMM-02'], LASH: ['KK-UMM', 'OK-UMM-02'], TALLY: ['KK-UMM', 'OK-UMM-03'], HIRE: ['KK-KPL', 'OK-KPL-01'], PNI: ['KK-KPL', 'OK-KPL-01'],
};

/**
 * Suggested classification from the services and cargo, for the operator to check. Bidang Jasa follows the
 * laboratory service when there is one (the order is then a testing order), otherwise the first service.
 */
export function suggestErp(serviceCodes: ServiceCode[], cargoType?: string): Partial<ErpClassification> {
  const lead = serviceCodes.find((c) => c === 'COAL') ?? serviceCodes[0];
  const bidangJasa = lead ? BIDANG_BY_SERVICE[lead] : undefined;
  const lng = serviceCodes.includes('LNG');
  const byCargo = cargoType ? KOMODITI_BY_CARGO.find(([re]) => re.test(cargoType) && !(lng && /lpg|liquefied gas/i.test(cargoType))) : undefined;
  const byService = lead ? KOMODITI_BY_SERVICE[lng ? 'LNG' : lead] : undefined;
  const [kelompokKomoditi, objekKomoditi] = byCargo ? [byCargo[1], byCargo[2]] : byService ?? [undefined, undefined];
  return { bidangJasa, orderType: orderTypeFor(bidangJasa) || undefined, kelompokKomoditi, objekKomoditi };
}

/** Complete classification or undefined (for records that must carry a valid one). */
export function completeErp(erp?: Partial<ErpClassification>): ErpClassification | undefined {
  return erp && erpErrors(erp).length === 0 ? (erp as ErpClassification) : undefined;
}

/** "code – name" texts for display and documents. */
export function erpTexts(erp: Partial<ErpClassification>) {
  const bj = bidangJasaOf(erp.bidangJasa);
  const kk = kelompokOf(erp.kelompokKomoditi);
  const ok = objekOf(erp.kelompokKomoditi, erp.objekKomoditi);
  return {
    bidangJasa: bj ? `${bj.code} – ${bj.name}` : '—',
    orderType: bj ? `${bj.orderType} – ${bj.orderTypeName}` : '—',
    kelompokKomoditi: kk ? `${kk.code} – ${kk.name}` : '—',
    objekKomoditi: ok ? `${ok.code} – ${ok.name}` : '—',
  };
}
