import { useParams } from 'react-router-dom';
import { Gauge, FlaskConical } from 'lucide-react';
import type { ServiceCode } from '@/data/types';
import { FORM_SCHEMAS, LPG_TANKS, bunkerQuantity, lpgKey, lpgQuantity, type FormField } from '@/data/forms';
import { updateDraft } from '@/store/device';
import { fmtNum, fromLocalInput, toLocalInput } from '@/lib/format';
import { Callout, Field, SimTag } from '@/ui/kit';
import { NumInput } from '@/ui/NumInput';
import { useWorkOrder } from './common';
import { ActionBar, EDITABLE, JobBar, JobScreen, MissingJob, NotStarted, SectionTitle, SplitView, useAutoSync, useLocalEval, useServices } from './bits';

type FormData = Record<string, string | number | boolean>;

function FieldInput({ f, value, onChange, disabled }: { f: FormField; value: string | number | boolean | undefined; onChange: (v: string | number | boolean | undefined) => void; disabled: boolean }) {
  switch (f.type) {
    case 'select':
      return (
        <select className="select" disabled={disabled} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Select…</option>
          {f.options?.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      );
    case 'number':
      return <NumInput value={typeof value === 'number' ? value : NaN} onChange={(n) => onChange(Number.isFinite(n) ? n : undefined)} disabled={disabled} unit={f.unit} min={f.min} max={f.max} />;
    case 'checkbox':
      return (
        <span className="flex h-[38px] items-center gap-2 rounded-md border border-line bg-white px-3 text-[13px]">
          <input type="checkbox" className="h-4 w-4" disabled={disabled} checked={value === true} onChange={(e) => onChange(e.target.checked)} /> Confirmed
        </span>
      );
    case 'textarea':
      return <textarea className="textarea" rows={3} disabled={disabled} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />;
    case 'datetime':
      return <input type="datetime-local" className="input" disabled={disabled} value={typeof value === 'string' ? toLocalInput(value) : ''} onChange={(e) => onChange(e.target.value ? fromLocalInput(e.target.value) : undefined)} />;
    default:
      return <input className="input" disabled={disabled} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} placeholder={f.placeholder} />;
  }
}

export default function ServiceForm() {
  const { id, code } = useParams();
  const view = useWorkOrder(id);
  const ev = useLocalEval(view);
  const services = useServices();
  useAutoSync(view, ev?.percent);
  if (!view) return <MissingJob id={id} />;
  const j = view.snap.job;
  const svc = services[code ?? ''];
  const top = <JobBar view={view} current={`form-${code}`} items={ev?.items} />;
  if (view.status === 'assigned' || view.status === 'accepted')
    return (
      <JobScreen top={top}>
        <NotStarted view={view} />
      </JobScreen>
    );
  if (!svc || !j.serviceCodes.includes(code as ServiceCode))
    return (
      <JobScreen top={top}>
        <div className="card p-4 text-sm text-ink-muted">This service is not part of {j.id}.</div>
      </JobScreen>
    );
  const editable = EDITABLE.includes(view.status);
  const schema = FORM_SCHEMAS[svc.module] ?? FORM_SCHEMAS.generic ?? [];
  const data: FormData = view.draft?.forms[svc.code] ?? {};
  const set = (k: string, v: string | number | boolean | undefined) =>
    updateDraft(j.id, (d) => {
      const cur = { ...(d.forms[svc.code] ?? {}) } as FormData;
      if (v === undefined) delete cur[k];
      else cur[k] = v;
      return { ...d, forms: { ...d.forms, [svc.code]: cur } };
    });
  const groups = Array.from(new Set(schema.map((f) => f.group)));
  const missing = schema.filter((f) => f.required && (data[f.key] === undefined || data[f.key] === '' || data[f.key] === false));

  const formCards = (
    <div className="space-y-4">
      <section className="card p-4">
        <SectionTitle right={<span className="font-mono text-2xs text-ink-muted">{svc.sopRef}</span>}>{svc.name}</SectionTitle>
        <p className="text-xs text-ink-muted">{missing.length ? `${missing.length} mandatory field(s) open` : 'All mandatory fields completed'}</p>
      </section>
      {groups.map((g) => (
        <section key={g} className="card p-4">
          <SectionTitle>{g}</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            {schema
              .filter((f) => f.group === g)
              .map((f) => (
                <Field key={f.key} label={f.label} required={f.required} hint={f.hint} className={f.type === 'textarea' ? 'sm:col-span-2' : undefined}>
                  <FieldInput f={f} value={data[f.key]} onChange={(v) => set(f.key, v)} disabled={!editable} />
                </Field>
              ))}
          </div>
        </section>
      ))}
      {svc.module === 'coal' && (
        <Callout tone="info" icon={<FlaskConical />}>
          On submission the sample is registered in SIMLAB (simulated) with these seal numbers; quality results are combined with the draft-survey quantity on the certificate.
        </Callout>
      )}
    </div>
  );

  if (svc.module === 'lpg') {
    const q = lpgQuantity(data);
    const tankTable = (
      <section className="card">
        <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h3 className="card-title">Tank gauging</h3>
          <span className="text-2xs text-ink-muted">{q.measuredCount}/{LPG_TANKS.length} tanks complete</span>
        </header>
        <div className="space-y-3 p-4">
          {LPG_TANKS.map((t, i) => (
            <div key={t} className="rounded-md border border-line p-3">
              <p className="mb-2 text-[13px] font-semibold text-navy">{t}</p>
              <div className="grid grid-cols-[64px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 text-2xs">
                <span />
                <span className="font-semibold text-ink-muted">Volume (m³)</span>
                <span className="font-semibold text-ink-muted">Temp (°C)</span>
                <span className="font-semibold text-ink-muted">Press. (bar)</span>
                {(['open', 'close'] as const).map((ph) => (
                  <div key={ph} className="contents">
                    <span className="text-xs font-medium text-ink">{ph === 'open' ? 'Opening' : 'Closing'}</span>
                    {(['Vol', 'Temp', 'Press'] as const).map((m) => {
                      const key = lpgKey(i + 1, `${ph}${m}` as Parameters<typeof lpgKey>[1]);
                      return <NumInput key={key} ariaLabel={`${t} ${ph} ${m}`} value={typeof data[key] === 'number' ? (data[key] as number) : NaN} onChange={(n) => set(key, Number.isFinite(n) ? n : undefined)} disabled={!editable} />;
                    })}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
    const results = (
      <div className="space-y-4">
        <section className="card">
          <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h3 className="card-title">Quantity (simplified)</h3>
            <SimTag>Simplified method</SimTag>
          </header>
          <div className="p-4">
            <table className="table text-xs">
              <thead>
                <tr>
                  <th>Tank</th>
                  <th className="text-right">V15 open</th>
                  <th className="text-right">V15 close</th>
                  <th className="text-right">Transferred</th>
                </tr>
              </thead>
              <tbody>
                {q.tanks.map((t) => (
                  <tr key={t.name}>
                    <td>{t.name}</td>
                    <td className="num text-right">{t.complete ? fmtNum(t.v15o, 3) : '—'}</td>
                    <td className="num text-right">{t.complete ? fmtNum(t.v15c, 3) : '—'}</td>
                    <td className="num text-right">{t.complete ? `${fmtNum(t.transferredV15, 3)} m³` : <span className="text-amber-700">incomplete</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-md border border-line px-3 py-2">
                <p className="text-2xs font-semibold uppercase text-ink-muted">Total V15</p>
                <p className="num font-heading text-[15px] font-semibold text-navy">{q.measuredCount ? `${fmtNum(q.totalV15, 3)} m³` : '—'}</p>
              </div>
              <div className="rounded-md border border-navy-100 bg-navy-50 px-3 py-2">
                <p className="text-2xs font-semibold uppercase text-ink-muted">Mass transferred</p>
                <p className="num font-heading text-[15px] font-semibold text-navy">{Number.isFinite(q.mass) && q.measuredCount ? `${fmtNum(q.mass, 3)} t` : '—'}</p>
              </div>
            </div>
            {Number.isFinite(q.diffPct) && <p className={`num mt-2 text-xs ${Math.abs(q.diffPct) > 0.3 ? 'font-semibold text-red-700' : 'text-ink-soft'}`}>Ship–shore difference {q.diffPct.toFixed(2)}% vs shore figure {fmtNum(q.shore, 3)} t</p>}
            <p className="mt-3 text-2xs text-ink-muted">Demo formula: V15 = V × (1 − 0.0027 × (T − 15)); mass = Σ|ΔV15| × ρ15. Real custody transfer uses ASTM/API tables and vapour-phase corrections – not certified.</p>
          </div>
        </section>
        {formCards}
      </div>
    );
    return <SplitView top={top} left={tankTable} right={results} bar={<ActionBar view={view} percent={ev?.percent} />} />;
  }

  const bunker = svc.module === 'bunker' ? bunkerQuantity(data) : undefined;
  return (
    <JobScreen top={top} bar={<ActionBar view={view} percent={ev?.percent} />}>
      {formCards}
      {bunker && (
        <section className="card p-4">
          <SectionTitle right={<SimTag>Simplified method</SimTag>}>
            <span className="inline-flex items-center gap-1.5">
              <Gauge className="h-4 w-4" /> Delivered quantity
            </span>
          </SectionTitle>
          {bunker.complete ? (
            <div className="num text-[13px]">
              <p>
                |ΔV| {fmtNum(Math.abs(bunker.cv - bunker.ov), 3)} m³ × VCF {bunker.vcf.toFixed(5)} × ρ15 {bunker.d.toFixed(4)} = <b className="text-navy">{fmtNum(bunker.delivered, 3)} MT</b>
              </p>
              {Number.isFinite(bunker.diffPct) && <p className={Math.abs(bunker.diffPct) > 0.5 ? 'font-semibold text-red-700' : 'text-ink-soft'}>vs BDN {fmtNum(bunker.bdn, 3)} MT: {bunker.diff >= 0 ? '+' : ''}{fmtNum(bunker.diff, 3)} MT ({bunker.diffPct.toFixed(2)}%)</p>}
            </div>
          ) : (
            <p className="text-[13px] text-ink-muted">Enter opening/closing volume, temperature and density.</p>
          )}
          <p className="mt-2 text-2xs text-ink-muted">Demo VCF = 1 − 0.00064 × (T − 15); not ASTM Table 54B – not certified.</p>
        </section>
      )}
    </JobScreen>
  );
}
