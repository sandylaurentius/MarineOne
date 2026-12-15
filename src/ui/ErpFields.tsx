import type { ErpClassification } from '@/data/types';
import { bidangJasaOf, ERP_BIDANG_JASA, ERP_KOMODITI, kelompokOf, orderTypeFor } from '@/data/erpMaster';
import { Field } from './kit';

/**
 * ERP classification fields, as in the ERP-connected Order Hub and in SIMLAB: Bidang Jasa fills the ERP Order
 * Type; Objek Komoditi ERP is limited to the chosen Kelompok Komoditi ERP.
 */
export function ErpFields({ value, onChange, errors = [] }: { value: Partial<ErpClassification>; onChange: (v: Partial<ErpClassification>) => void; errors?: string[] }) {
  const bj = bidangJasaOf(value.bidangJasa);
  const kk = kelompokOf(value.kelompokKomoditi);
  const err = (field: string) => errors.find((e) => e.startsWith(field));
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Bidang Jasa" required error={err('Bidang Jasa')}>
        <select className="select" value={value.bidangJasa ?? ''} onChange={(e) => onChange({ ...value, bidangJasa: e.target.value || undefined, orderType: orderTypeFor(e.target.value) || undefined })}>
          <option value="">Select Bidang Jasa…</option>
          {ERP_BIDANG_JASA.map((b) => (
            <option key={b.code} value={b.code}>
              {b.code} – {b.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="ERP Order Type" hint="Filled automatically from Bidang Jasa" error={err('ERP Order Type')}>
        <input className="input bg-canvas text-ink-soft" readOnly aria-readonly value={bj ? `${bj.orderType} – ${bj.orderTypeName}` : ''} placeholder="Select Bidang Jasa first" />
      </Field>
      <Field label="Kelompok Komoditi ERP" required error={err('Kelompok Komoditi ERP')}>
        <select
          className="select"
          value={value.kelompokKomoditi ?? ''}
          onChange={(e) => {
            const k = kelompokOf(e.target.value);
            onChange({ ...value, kelompokKomoditi: e.target.value || undefined, objekKomoditi: k?.objects.length === 1 ? k.objects[0].code : undefined });
          }}
        >
          <option value="">Select Kelompok Komoditi…</option>
          {ERP_KOMODITI.map((k) => (
            <option key={k.code} value={k.code}>
              {k.code} – {k.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Objek Komoditi ERP" required error={err('Objek Komoditi ERP')}>
        <select className="select" disabled={!kk} value={value.objekKomoditi ?? ''} onChange={(e) => onChange({ ...value, objekKomoditi: e.target.value || undefined })}>
          <option value="">{kk ? 'Select Objek Komoditi…' : 'Select Kelompok Komoditi first'}</option>
          {kk?.objects.map((o) => (
            <option key={o.code} value={o.code}>
              {o.code} – {o.name}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}
