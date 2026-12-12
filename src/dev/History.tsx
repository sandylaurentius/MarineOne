import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Calculator, History as HistoryIcon, Ship } from 'lucide-react';
import { useStore } from '@/store/db';
import { fmtDate, fmtNum } from '@/lib/format';
import { Badge, EmptyState, KV, SearchInput } from '@/ui/kit';
import { useDeviceState } from './common';

export default function VesselHistory() {
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const s = useDeviceState();
  const vessels = useStore((st) => Object.values(st.db?.vessels ?? {}));
  const records = useStore((st) => Object.values(st.db?.vesselRecords ?? {}));
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const r of records) m[r.vesselId] = (m[r.vesselId] ?? 0) + 1;
    return m;
  }, [records]);
  // vessels of my work orders first
  const mine = new Set(Object.values(s?.workOrders ?? {}).map((w) => w.vessel?.id));
  const list = vessels
    .filter((v) => !q || `${v.name} ${v.imo} ${v.type}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)) || (counts[b.id] ?? 0) - (counts[a.id] ?? 0) || a.name.localeCompare(b.name));
  const selId = sp.get('vessel') ?? list[0]?.id;
  const v = vessels.find((x) => x.id === selId);
  const recs = records.filter((r) => r.vesselId === selId).sort((a, b) => b.date.localeCompare(a.date));
  const consts = recs.filter((r) => typeof r.constant === 'number').map((r) => r.constant!);
  const avg = consts.length ? consts.reduce((a, b) => a + b, 0) / consts.length : undefined;

  return (
    <div className="mx-auto max-w-[1100px] p-3 sm:p-4">
      <div className="mb-3 flex items-start gap-3">
        <HistoryIcon className="mt-0.5 h-6 w-6 text-ocean" />
        <div>
          <h1 className="page-title">Vessel history</h1>
          <p className="text-xs text-ink-muted">Past surveys, ship’s constants and findings per vessel – the I-Marine knowledge base, available in the field.</p>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-2">
          <SearchInput value={q} onChange={setQ} placeholder="Search vessel, IMO…" />
          <ul className="card max-h-[60vh] divide-y divide-line overflow-y-auto">
            {list.map((x) => (
              <li key={x.id}>
                <button
                  className={clsx('flex w-full items-center gap-2 px-3 py-2.5 text-left', x.id === selId ? 'bg-ocean-50' : 'hover:bg-canvas')}
                  onClick={() => {
                    sp.set('vessel', x.id);
                    setSp(sp, { replace: true });
                  }}
                >
                  <Ship className="h-4 w-4 shrink-0 text-ink-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-ink">{x.name}</span>
                    <span className="block truncate text-2xs text-ink-muted">
                      {x.type} · IMO {x.imo}
                    </span>
                  </span>
                  {mine.has(x.id) && <Badge tone="ocean">My job</Badge>}
                  <span className="num text-2xs text-ink-muted">{counts[x.id] ?? 0}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        {v ? (
          <div className="space-y-4">
            <section className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-heading text-lg font-semibold text-navy">{v.name}</h2>
                  <p className="text-xs text-ink-muted">
                    {v.type} · {v.flag} · built {v.built}
                  </p>
                </div>
                <Link className="btn-secondary btn-sm" to={`/dev/calculator?vessel=${v.id}`}>
                  <Calculator className="h-3.5 w-3.5" /> Open in calculator
                </Link>
              </div>
              <KV
                className="mt-3"
                items={[
                  ['IMO / MMSI', `${v.imo} / ${v.mmsi}`],
                  ['LOA / LBP / beam', `${v.loa} / ${v.lbp} / ${v.beam} m`],
                  ['DWT / lightship', `${fmtNum(v.dwt)} t / ${fmtNum(v.lightship)} t`],
                  ['Summer draft', `${v.summerDraft} m`],
                  ['Constant (history)', avg !== undefined ? `avg ${fmtNum(avg, 0)} t · range ${fmtNum(Math.min(...consts), 0)}–${fmtNum(Math.max(...consts), 0)} t (${consts.length} surveys)` : 'No previous draft survey'],
                ]}
              />
            </section>
            <section className="card">
              <header className="border-b border-line px-4 py-2.5">
                <h3 className="card-title">Survey records ({recs.length})</h3>
              </header>
              {recs.length === 0 ? (
                <EmptyState compact title="No records yet" body="Records are created automatically when a job on this vessel is approved by QA/QC." />
              ) : (
                <ul className="divide-y divide-line">
                  {recs.map((r) => (
                    <li key={r.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold text-ink">
                          {fmtDate(r.date)} · {r.port}
                        </p>
                        <span className="flex gap-1">
                          <Badge tone={r.kind === 'draft_survey' ? 'ocean' : 'navy'}>{r.kind === 'draft_survey' ? `Draft survey${r.operation ? ` (${r.operation})` : ''}` : 'Inspection'}</Badge>
                          {r.holdCleanliness && r.holdCleanliness !== 'n/a' && <Badge tone={r.holdCleanliness === 'Passed' ? 'green' : 'red'}>Holds {r.holdCleanliness.toLowerCase()}</Badge>}
                        </span>
                      </div>
                      <div className="num mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-ink-soft">
                        {r.cargo && (
                          <span>
                            {r.cargo}
                            {r.cargoQty ? ` · ${fmtNum(r.cargoQty)} MT` : ''}
                          </span>
                        )}
                        {typeof r.constant === 'number' && <span>Constant {fmtNum(r.constant, 0)} t</span>}
                        {typeof r.displacement === 'number' && <span>Displacement {fmtNum(r.displacement, 0)} t</span>}
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{r.findings}</p>
                      <p className="mt-0.5 text-2xs text-ink-muted">
                        {r.surveyorName}
                        {r.reportNo ? ` · ${r.reportNo}` : ''}
                        {r.jobId ? ` · ${r.jobId}` : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <EmptyState title="Select a vessel" />
        )}
      </div>
    </div>
  );
}
