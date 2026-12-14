import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, Plus } from 'lucide-react';
import { useDb } from '@/ui/hooks';
import { Badge, Card, EmptyState, KV, PageHeader, SimTag, StatusBadge } from '@/ui/kit';
import { fmtCoord, fmtDate, fmtDateTime, fmtNum, fmtRelative } from '@/lib/format';
import { ChartCard, MiniLine } from './charts';
import { MAP_H, MAP_W, NAV_COLOR, NAV_LABEL, useIndonesiaProjection, VesselGlyph } from './geo';

function MiniMap({ vesselId }: { vesselId: string }) {
  const db = useDb();
  const v = db.vessels[vesselId];
  const { projection, land } = useIndonesiaProjection();
  const dest = v?.destinationLocationId ? db.locations[v.destinationLocationId] : undefined;
  if (!v) return null;
  const [vx, vy] = projection([v.position.lng, v.position.lat]) ?? [0, 0];
  const d = dest ? projection([dest.lng, dest.lat]) ?? [vx, vy] : undefined;
  const spread = d ? Math.max(Math.abs(d[0] - vx), Math.abs(d[1] - vy)) : 0;
  const k = Math.max(3, Math.min(60, spread ? 280 / spread : 40));
  const cx = d ? (vx + d[0]) / 2 : vx;
  const cy = d ? (vy + d[1]) / 2 : vy;
  const tx = MAP_W / 2 - cx * k;
  const ty = MAP_H / 2 - cy * k;
  const S = (x: number, y: number) => [x * k + tx, y * k + ty] as const;
  const [sx, sy] = S(vx, vy);
  const sd = d ? S(d[0], d[1]) : undefined;
  return (
    <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="block h-auto w-full rounded-md" style={{ background: '#E8F2F7' }} role="img" aria-label={`Position of ${v.name}`}>
      <g transform={`translate(${tx},${ty}) scale(${k})`}>
        {land.map((l) => (
          <path key={l.id} d={l.d} fill={l.focus ? '#fff' : '#F2F5F8'} stroke="#AFC2D3" strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      {sd && (
        <>
          <line x1={sx} y1={sy} x2={sd[0]} y2={sd[1]} stroke="#4A5B6D" strokeWidth={1.5} strokeDasharray="6 4" />
          <g transform={`translate(${sd[0]},${sd[1]})`}>
            <rect x={-6} y={-6} width={12} height={12} transform="rotate(45)" fill="#fff" stroke="#102E50" strokeWidth={2} />
            <text x={12} y={5} fontSize={22} fontWeight={600} fill="#102E50" stroke="#fff" strokeWidth={5} paintOrder="stroke">
              {dest?.name}
            </text>
          </g>
        </>
      )}
      <VesselGlyph v={v} x={sx} y={sy} size={2.4} />
    </svg>
  );
}

export default function VesselDetail() {
  const { id } = useParams();
  const db = useDb();
  const v = id ? db.vessels[id] : undefined;
  const records = useMemo(() => Object.values(db.vesselRecords).filter((r) => r.vesselId === id).sort((a, b) => b.date.localeCompare(a.date)), [db.vesselRecords, id]);
  const jobs = useMemo(() => Object.values(db.jobs).filter((j) => j.vesselId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [db.jobs, id]);
  if (!v) return <EmptyState title="Vessel not found" action={<Link to="/cc/vessels" className="btn-primary">All vessels</Link>} />;

  const constants = records.filter((r) => r.constant !== undefined).slice().reverse();
  const avg = constants.length ? constants.reduce((s, r) => s + (r.constant ?? 0), 0) / constants.length : undefined;
  const min = constants.length ? Math.min(...constants.map((r) => r.constant!)) : undefined;
  const max = constants.length ? Math.max(...constants.map((r) => r.constant!)) : undefined;
  const outliers = avg !== undefined ? constants.filter((r) => Math.abs((r.constant ?? 0) - avg) > 150) : [];
  const holdFails = records.filter((r) => r.holdCleanliness === 'Failed');
  const series = constants.map((r) => ({ label: fmtDate(r.date).replace(/ \d{4}$/, ''), constant: r.constant ?? null }));
  const domainPad = min !== undefined && max !== undefined ? Math.max(40, (max - min) * 0.4) : 100;
  const dest = v.destinationLocationId ? db.locations[v.destinationLocationId] : undefined;
  const last = v.lastPortLocationId ? db.locations[v.lastPortLocationId] : undefined;
  const op = v.operatorCustomerId ? db.customers[v.operatorCustomerId] : undefined;

  return (
    <div>
      <PageHeader
        back="/cc/vessels"
        eyebrow="A4 · Vessel Intelligence"
        title={v.name}
        subtitle={`${v.type} · ${v.flag} flag · built ${v.built} · IMO ${v.imo} · MMSI ${v.mmsi} · ${v.callSign} (synthetic demo identifiers)`}
        actions={
          <>
            <Link to={`/cc/map?vessel=${v.id}`} className="btn btn-secondary">
              <MapPin className="h-4 w-4" /> Show on map
            </Link>
            <Link to={`/cc/orders/new?vessel=${v.id}${op ? `&customer=${op.id}` : ''}`} className="btn btn-primary">
              <Plus className="h-4 w-4" /> New order
            </Link>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="space-y-4">
          <Card title="Live position" actions={<SimTag>AIS sim.</SimTag>}>
            <MiniMap vesselId={v.id} />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="badge ring-1 ring-inset ring-line" style={{ color: NAV_COLOR[v.navStatus] }}>
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: NAV_COLOR[v.navStatus] }} /> {NAV_LABEL[v.navStatus]}
              </span>
              <span className="text-2xs text-ink-muted">Last AIS message {fmtRelative(v.lastAisAt)}</span>
            </div>
            <KV
              className="mt-3"
              items={[
                ['Speed / heading', `${v.speed.toFixed(1)} kn · ${Math.round(v.heading)}°`],
                ['Position', fmtCoord(v.position.lat, v.position.lng)],
                ['Last port', last?.name ?? '—'],
                ['Destination', dest?.name ?? '—'],
                ['ETA / ETD', `${v.eta ? fmtDateTime(v.eta) : '—'} / ${v.etd ? fmtDateTime(v.etd) : '—'}`],
              ]}
            />
          </Card>
          <Card title="Particulars">
            <KV
              items={[
                ['LOA / LBP', `${v.loa} m / ${v.lbp} m`],
                ['Beam / depth', `${v.beam} m / ${v.depth} m`],
                ['Summer draft', `${v.summerDraft} m`],
                ['DWT / GT', `${fmtNum(v.dwt)} t / ${fmtNum(v.gt)}`],
                ['Lightship', `${fmtNum(v.lightship)} t`],
                ...(v.teu ? ([['Capacity', `${fmtNum(v.teu)} TEU`]] as [string, string][]) : []),
                ['Draft marks', v.draftMarks ? `F ${v.draftMarks.fwdFromFP} m from FP · A ${v.draftMarks.aftFromAP} m from AP` : '—'],
                ['Operator', op?.name ?? '—'],
                ['Hydrostatics', v.hydro ? 'Simulated model (demo) – not the vessel’s approved tables' : '—'],
              ]}
            />
          </Card>
        </div>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card p-3.5">
              <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Surveys on record</p>
              <p className="num mt-0.5 font-heading text-xl font-semibold text-navy">{records.length}</p>
              <p className="text-xs text-ink-soft">{jobs.length} Marine One jobs</p>
            </div>
            <div className="card p-3.5">
              <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Average constant</p>
              <p className="num mt-0.5 font-heading text-xl font-semibold text-navy">{avg !== undefined ? `${fmtNum(avg)} t` : '—'}</p>
              <p className="text-xs text-ink-soft">{min !== undefined ? `Range ${fmtNum(min)}–${fmtNum(max)} t` : 'No draft surveys'}</p>
            </div>
            <div className="card p-3.5">
              <p className="text-2xs font-semibold uppercase tracking-wide text-ink-muted">Hold cleanliness</p>
              <p className="num mt-0.5 font-heading text-xl font-semibold text-navy">{holdFails.length ? `${holdFails.length} failed` : records.some((r) => r.holdCleanliness === 'Passed') ? 'All passed' : '—'}</p>
              <p className="text-xs text-ink-soft">From inspection records</p>
            </div>
          </div>
          {(outliers.length > 0 || holdFails.length > 0) && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
              <p className="font-semibold">Points to check before the next survey</p>
              <ul className="ml-4 mt-1 list-disc text-xs">
                {outliers.map((r) => (
                  <li key={r.id}>
                    Constant {fmtNum(r.constant)} t on {fmtDate(r.date)} differs from the average by more than 150 t – check unaccounted weights.
                  </li>
                ))}
                {holdFails.map((r) => (
                  <li key={r.id}>
                    Hold cleanliness failed on {fmtDate(r.date)} ({r.port}): {r.findings}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {series.length >= 2 && (
            <ChartCard title="Vessel constant by draft survey" subtitle="Tonnes, oldest → latest · from survey records" table={{ columns: ['Date', 'Constant (t)'], rows: constants.map((r) => [fmtDate(r.date), fmtNum(r.constant)]) }}>
              <MiniLine data={series} x="label" y="constant" name="Constant (t)" fmt={(n) => fmtNum(n)} height={170} domain={[Math.floor((min! - domainPad) / 10) * 10, Math.ceil((max! + domainPad) / 10) * 10]} target={avg !== undefined ? { value: avg, label: `Average ${fmtNum(avg)} t` } : undefined} />
            </ChartCard>
          )}
          <Card title="Marine One jobs" pad={false}>
            {jobs.length === 0 ? (
              <EmptyState compact title="No jobs for this vessel yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Job ID</th>
                      <th>Services</th>
                      <th>Customer</th>
                      <th>Status</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((j) => (
                      <tr key={j.id}>
                        <td>
                          <Link to={`/cc/orders/${j.id}`} className="num font-semibold text-ocean hover:underline">
                            {j.id}
                          </Link>
                        </td>
                        <td className="text-xs">{j.serviceCodes.join(' + ')}</td>
                        <td className="max-w-[180px] truncate text-xs">{db.customers[j.customerId]?.name}</td>
                        <td>
                          <StatusBadge status={j.status} />
                        </td>
                        <td className="whitespace-nowrap text-xs">{fmtDate(j.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Survey history" subtitle="Draft surveys and inspections on this vessel" pad={false}>
            {records.length === 0 ? (
              <EmptyState compact title="No survey records" />
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Port</th>
                      <th>Survey</th>
                      <th>Cargo</th>
                      <th className="text-right">Constant</th>
                      <th>Holds</th>
                      <th>Findings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((r) => (
                      <tr key={r.id}>
                        <td className="whitespace-nowrap text-xs">{fmtDate(r.date)}</td>
                        <td className="text-xs">{r.port}</td>
                        <td className="text-xs">
                          {r.kind === 'draft_survey' ? `Draft survey${r.operation ? ` (${r.operation})` : ''}` : 'Inspection'}
                          <span className="block text-2xs text-ink-muted">{r.surveyorName}</span>
                        </td>
                        <td className="text-xs">
                          {r.cargo ?? '—'}
                          {r.cargoQty ? <span className="num block text-2xs text-ink-muted">{fmtNum(r.cargoQty)} MT</span> : null}
                        </td>
                        <td className="num text-right text-xs">{r.constant !== undefined ? `${fmtNum(r.constant)} t` : '—'}</td>
                        <td className="text-xs">{r.holdCleanliness && r.holdCleanliness !== 'n/a' ? <Badge tone={r.holdCleanliness === 'Passed' ? 'teal' : 'red'}>{r.holdCleanliness}</Badge> : '—'}</td>
                        <td className="max-w-[260px] text-xs text-ink-soft">
                          {r.findings}
                          {r.jobId && (
                            <Link to={`/cc/orders/${r.jobId}`} className="num ml-1 text-ocean hover:underline">
                              {r.jobId}
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
