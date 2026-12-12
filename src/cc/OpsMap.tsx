import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { select } from 'd3-selection';
import { Building2, Crosshair, Minus, Plus, Ship, Siren, UserRound, X } from 'lucide-react';
import type { Job, Vessel } from '@/data/types';
import { useDb, useMediaQuery } from '@/ui/hooks';
import { Badge, KV, PageHeader, SearchInput, SimTag, StatusBadge } from '@/ui/kit';
import { OPEN_STATUSES } from '@/api/jobs';
import { fmtCoord, fmtDateTime, fmtNum, fmtRelative } from '@/lib/format';
import { MAP_H, MAP_W, NAV_COLOR, NAV_LABEL, useIndonesiaProjection, VesselGlyph } from './geo';

type LayerKey = 'vessels' | 'branches' | 'jobs' | 'surveyors' | 'sos';
type Sel = { kind: 'vessel' | 'branch' | 'location' | 'surveyor' | 'sos'; id: string } | null;

const LAYERS: { key: LayerKey; label: string }[] = [
  { key: 'vessels', label: 'Vessels (AIS)' },
  { key: 'branches', label: 'Branches' },
  { key: 'jobs', label: 'Active job sites' },
  { key: 'surveyors', label: 'Surveyors' },
  { key: 'sos', label: 'SOS alerts' },
];

/** Label placement per branch so close neighbours (Bontang / East Kutai) never collide. */
const LABEL_POS: Record<string, { dx: number; dy: number; anchor: 'start' | 'end' | 'middle' }> = {
  JKT: { dx: 0, dy: 20, anchor: 'middle' },
  SBY: { dx: 0, dy: 20, anchor: 'middle' },
  BHD: { dx: 11, dy: 4, anchor: 'start' },
  BJM: { dx: -11, dy: 12, anchor: 'end' },
  BPN: { dx: -11, dy: 4, anchor: 'end' },
  BON: { dx: 11, dy: 10, anchor: 'start' },
  SGT: { dx: 11, dy: -6, anchor: 'start' },
};
const FIELD: Job['status'][] = ['assigned', 'accepted', 'in_progress', 'revision'];

export default function OpsMap() {
  const db = useDb();
  const [sp, setSp] = useSearchParams();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const { projection, land } = useIndonesiaProjection();
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown>>();
  const tRef = useRef<ZoomTransform>(zoomIdentity);
  const rafRef = useRef(0);
  const [t, setT] = useState<ZoomTransform>(zoomIdentity);
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({ vessels: true, branches: true, jobs: true, surveyors: false, sos: true });
  const [sel, setSel] = useState<Sel>(() => (sp.get('vessel') ? { kind: 'vessel', id: sp.get('vessel')! } : sp.get('branch') ? { kind: 'branch', id: sp.get('branch')! } : null));
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const [q, setQ] = useState('');

  const proj = (lng: number, lat: number) => projection([lng, lat]) ?? [0, 0];
  const scr = (lng: number, lat: number) => t.apply(proj(lng, lat));

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 900])
      .extent([
        [0, 0],
        [MAP_W, MAP_H],
      ])
      .translateExtent([
        [0, 0],
        [MAP_W, MAP_H],
      ])
      .on('zoom', (e: { transform: ZoomTransform }) => {
        tRef.current = e.transform;
        setT(e.transform);
      });
    zoomRef.current = z;
    const s = select(svg);
    s.call(z);
    return () => {
      s.on('.zoom', null);
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const animateTo = (to: ZoomTransform) => {
    const svg = svgRef.current;
    const z = zoomRef.current;
    if (!svg || !z) return;
    const from = tRef.current;
    const c0 = from.invert([MAP_W / 2, MAP_H / 2]);
    const c1 = to.invert([MAP_W / 2, MAP_H / 2]);
    const start = performance.now();
    const dur = 700;
    cancelAnimationFrame(rafRef.current);
    const step = (nowT: number) => {
      const u = Math.min(1, (nowT - start) / dur);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e);
      const cx = c0[0] + (c1[0] - c0[0]) * e;
      const cy = c0[1] + (c1[1] - c0[1]) * e;
      z.transform(select(svg), zoomIdentity.translate(MAP_W / 2 - cx * k, MAP_H / 2 - cy * k).scale(k));
      if (u < 1) rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };
  const focus = (lng: number, lat: number, k: number) => {
    const [x, y] = proj(lng, lat);
    animateTo(zoomIdentity.translate(MAP_W / 2 - x * k, MAP_H / 2 - y * k).scale(k));
  };
  const zoomBy = (f: number) => {
    const c = tRef.current.invert([MAP_W / 2, MAP_H / 2]);
    const k = Math.max(1, Math.min(900, tRef.current.k * f));
    animateTo(zoomIdentity.translate(MAP_W / 2 - c[0] * k, MAP_H / 2 - c[1] * k).scale(k));
  };

  // Deep link: focus the vessel/branch from the URL once
  useEffect(() => {
    const vid = sp.get('vessel');
    const bid = sp.get('branch');
    const v = vid ? db.vessels[vid] : undefined;
    const b = bid ? db.branches[bid] : undefined;
    if (v) window.setTimeout(() => focus(v.position.lng, v.position.lat, 30), 60);
    else if (b) window.setTimeout(() => focus(b.lng, b.lat, 30), 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select_ = (s: Sel) => {
    setSel(s);
    const next = new URLSearchParams();
    if (s?.kind === 'vessel') next.set('vessel', s.id);
    if (s?.kind === 'branch') next.set('branch', s.id);
    setSp(next, { replace: true });
  };

  const jobs = Object.values(db.jobs);
  const active = useMemo(() => jobs.filter((j) => OPEN_STATUSES.includes(j.status)), [db.jobs]); // eslint-disable-line react-hooks/exhaustive-deps
  const vessels = Object.values(db.vessels);
  const branches = Object.values(db.branches);
  const surveyors = Object.values(db.users).filter((u) => u.role === 'surveyor');
  const sos = Object.values(db.sosAlerts).filter((s) => s.status !== 'resolved');
  const jobsByLoc = useMemo(() => {
    const m: Record<string, Job[]> = {};
    for (const j of active) (m[j.locationId] ??= []).push(j);
    return m;
  }, [active]);
  const jobsByBranch = useMemo(() => {
    const m: Record<string, Job[]> = {};
    for (const j of active) (m[j.branchId] ??= []).push(j);
    return m;
  }, [active]);
  const surveyorPos = (uid: string) => {
    const j = active.find((x) => x.surveyorId === uid && ['in_progress', 'revision'].includes(x.status));
    const ci = j ? db.inspections[j.id]?.checkIn : undefined;
    if (ci) return { lat: ci.lat, lng: ci.lng, job: j, source: ci.source };
    const u = db.users[uid];
    const b = u?.branchId ? db.branches[u.branchId] : undefined;
    const hb = u?.homeBase ?? (b ? { lat: b.lat, lng: b.lng } : undefined);
    return hb ? { ...hb, job: active.find((x) => x.surveyorId === uid && FIELD.includes(x.status)), source: 'home' as const } : undefined;
  };

  const k = t.k;
  const detailZoom = k >= 18;
  const showHover = (e: React.MouseEvent, text: string) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    setHover({ x: e.clientX - r.left, y: e.clientY - r.top, text });
  };

  const vesselList = vessels
    .filter((v) => !q || [v.name, v.imo, v.type].some((s) => s.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => ['arriving', 'underway', 'at_anchor', 'moored'].indexOf(a.navStatus) - ['arriving', 'underway', 'at_anchor', 'moored'].indexOf(b.navStatus) || a.name.localeCompare(b.name));

  return (
    <div>
      <PageHeader
        eyebrow="A2 · National Operations Map"
        title="National Operations Map"
        subtitle="Priority and supporting ports, vessels from the simulated AIS feed, active job sites and field surveyors – one Job ID per marker."
        actions={<SimTag title="Vessel positions are generated in the browser and move every 15 seconds. Not real AIS data.">Simulated AIS feed</SimTag>}
      />
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {LAYERS.map((l) => (
          <button key={l.key} className={clsx('chip', layers[l.key] && 'chip-active')} onClick={() => setLayers({ ...layers, [l.key]: !layers[l.key] })} aria-pressed={layers[l.key]}>
            {l.label}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" />
        {branches.map((b) => (
          <button
            key={b.id}
            className={clsx('chip', sel?.kind === 'branch' && sel.id === b.id && 'chip-active')}
            onClick={() => {
              select_({ kind: 'branch', id: b.id });
              focus(b.lng, b.lat, b.code === 'BJM' ? 14 : 28);
            }}
          >
            {b.name}
          </button>
        ))}
      </div>

      <div className={clsx('grid gap-4', !narrow && 'grid-cols-[minmax(0,1fr)_340px]')}>
        {/* Wide layout: the map card matches the side panel's height and the SVG letterboxes inside it
            (ocean colour fills the margins) so no blank band appears below the map. */}
        <div className={clsx('card relative overflow-hidden', !narrow && 'h-[calc(100vh-180px)] min-h-[420px]')} style={{ background: '#E8F2F7' }}>
          <svg ref={svgRef} viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="xMidYMid meet" className={clsx('block w-full cursor-grab touch-none select-none active:cursor-grabbing', narrow ? 'h-auto' : 'h-full')} style={{ background: '#E8F2F7' }} role="img" aria-label="Map of Indonesia with SUCOFINDO branches, vessels and active jobs" onClick={(e) => e.target === svgRef.current && select_(null)}>
            <g transform={t.toString()}>
              {land.map((l) => (
                <path key={l.id} d={l.d} fill={l.focus ? '#FFFFFF' : '#F2F5F8'} stroke={l.focus ? '#AFC2D3' : '#CBD6E0'} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
              ))}
            </g>

            {/* port facilities when zoomed in */}
            {detailZoom &&
              Object.values(db.locations).map((l) => {
                const [x, y] = scr(l.lng, l.lat);
                if (x < -20 || y < -20 || x > MAP_W + 20 || y > MAP_H + 20) return null;
                return (
                  <g key={l.id} transform={`translate(${x},${y})`} onClick={() => select_({ kind: 'location', id: l.id })} className="cursor-pointer" onMouseMove={(e) => showHover(e, `${l.name} (${l.type.replace('_', ' ')})`)} onMouseLeave={() => setHover(null)}>
                    <circle r={10} fill="transparent" />
                    <rect x={-3.5} y={-3.5} width={7} height={7} transform="rotate(45)" fill="#fff" stroke="#4D739E" strokeWidth={1.5} />
                    {k >= 60 && (
                      <text x={8} y={4} fontSize={10.5} fill="#4A5B6D" stroke="#fff" strokeWidth={3} paintOrder="stroke" style={{ fontFamily: 'Inter, sans-serif' }}>
                        {l.name}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* active job sites */}
            {layers.jobs &&
              (detailZoom
                ? Object.entries(jobsByLoc).map(([locId, js]) => {
                    const l = db.locations[locId];
                    if (!l) return null;
                    const [x, y] = scr(l.lng, l.lat);
                    return (
                      <g key={locId} transform={`translate(${x + 9},${y - 9})`} className="cursor-pointer" onClick={() => select_({ kind: 'location', id: locId })} onMouseMove={(e) => showHover(e, `${js.length} active job${js.length > 1 ? 's' : ''} – ${l.name}`)} onMouseLeave={() => setHover(null)}>
                        <circle r={9} fill="#00B8AE" stroke="#fff" strokeWidth={2} />
                        <text textAnchor="middle" y={3.5} fontSize={10} fontWeight={700} fill="#0b2540">
                          {js.length}
                        </text>
                      </g>
                    );
                  })
                : null)}

            {/* branches */}
            {layers.branches &&
              branches.map((b) => {
                const [x, y] = scr(b.lng, b.lat);
                const lp = LABEL_POS[b.code] ?? { dx: 10, dy: 4, anchor: 'start' as const };
                const n = jobsByBranch[b.id]?.length ?? 0;
                const selected = sel?.kind === 'branch' && sel.id === b.id;
                return (
                  <g key={b.id} transform={`translate(${x},${y})`} className="cursor-pointer" onClick={() => select_({ kind: 'branch', id: b.id })} onMouseMove={(e) => showHover(e, `${b.name} branch · ${n} active jobs`)} onMouseLeave={() => setHover(null)}>
                    <circle r={14} fill="transparent" />
                    {selected && <circle r={11} fill="none" stroke="#102E50" strokeWidth={1.5} strokeDasharray="3 2" />}
                    <rect x={-6} y={-6} width={12} height={12} rx={2} fill={b.tier === 'priority' ? '#102E50' : '#4D739E'} stroke="#fff" strokeWidth={2} />
                    {!detailZoom && layers.jobs && n > 0 && (
                      <g transform="translate(9,-9)">
                        <circle r={8} fill="#00B8AE" stroke="#fff" strokeWidth={1.5} />
                        <text textAnchor="middle" y={3.5} fontSize={9.5} fontWeight={700} fill="#0b2540">
                          {n}
                        </text>
                      </g>
                    )}
                    <text x={lp.dx} y={lp.dy} textAnchor={lp.anchor} fontSize={11.5} fontWeight={600} fill="#102E50" stroke="#fff" strokeWidth={3.5} paintOrder="stroke" style={{ fontFamily: 'Montserrat, sans-serif' }}>
                      {b.name}
                    </text>
                  </g>
                );
              })}

            {/* surveyors */}
            {layers.surveyors &&
              surveyors.map((u) => {
                const p = surveyorPos(u.id);
                if (!p) return null;
                const [x, y] = scr(p.lng, p.lat);
                return (
                  <g key={u.id} transform={`translate(${x - 7},${y + 7})`} className="cursor-pointer" onClick={() => select_({ kind: 'surveyor', id: u.id })} onMouseMove={(e) => showHover(e, `${u.name} · ${p.job ? p.job.id : u.availability === 'on_duty' ? 'available' : u.availability?.replace('_', ' ')}`)} onMouseLeave={() => setHover(null)}>
                    <circle r={10} fill="transparent" />
                    <circle r={5} fill={p.job ? '#f47230' : '#9AA9B8'} stroke="#fff" strokeWidth={2} />
                  </g>
                );
              })}

            {/* vessels */}
            {layers.vessels &&
              vessels.map((v) => {
                const [x, y] = scr(v.position.lng, v.position.lat);
                if (x < -20 || y < -20 || x > MAP_W + 20 || y > MAP_H + 20) return null;
                return (
                  <g key={v.id} onMouseMove={(e) => showHover(e, `${v.name} · ${NAV_LABEL[v.navStatus]}${v.speed ? ` ${v.speed.toFixed(1)} kn` : ''}`)} onMouseLeave={() => setHover(null)}>
                    <VesselGlyph v={v} x={x} y={y} selected={sel?.kind === 'vessel' && sel.id === v.id} onClick={() => select_({ kind: 'vessel', id: v.id })} size={k > 20 ? 1.25 : 1} />
                  </g>
                );
              })}

            {/* SOS */}
            {layers.sos &&
              sos.map((s) => {
                const [x, y] = scr(s.lng, s.lat);
                return (
                  <g key={s.id} transform={`translate(${x},${y})`} className="cursor-pointer" onClick={() => select_({ kind: 'sos', id: s.id })} onMouseMove={(e) => showHover(e, `SOS – ${db.users[s.surveyorId]?.name ?? ''} · ${s.incidentType}`)} onMouseLeave={() => setHover(null)}>
                    {s.status === 'active' && (
                      <circle r={9} fill="#dc3c3d" opacity={0.35}>
                        <animate attributeName="r" values="8;20;8" dur="1.8s" repeatCount="indefinite" />
                        <animate attributeName="opacity" values="0.45;0;0.45" dur="1.8s" repeatCount="indefinite" />
                      </circle>
                    )}
                    <circle r={7} fill={s.status === 'active' ? '#dc3c3d' : '#f18a59'} stroke="#fff" strokeWidth={2} />
                    <text textAnchor="middle" y={3.5} fontSize={8} fontWeight={800} fill="#fff">
                      !
                    </text>
                  </g>
                );
              })}
          </svg>

          {hover && (
            <div className="pointer-events-none absolute z-10 max-w-[260px] rounded-md border border-line bg-white px-2.5 py-1.5 text-xs text-ink shadow-pop" style={{ left: Math.min(hover.x + 12, (svgRef.current?.clientWidth ?? 600) - 200), top: hover.y + 12 }}>
              {hover.text}
            </div>
          )}

          <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-md border border-line bg-white shadow-card">
            <button className="p-2 text-ink-soft hover:bg-navy-50" onClick={() => zoomBy(2)} aria-label="Zoom in">
              <Plus className="h-4 w-4" />
            </button>
            <button className="border-t border-line p-2 text-ink-soft hover:bg-navy-50" onClick={() => zoomBy(0.5)} aria-label="Zoom out">
              <Minus className="h-4 w-4" />
            </button>
            <button className="border-t border-line p-2 text-ink-soft hover:bg-navy-50" onClick={() => animateTo(zoomIdentity)} aria-label="Show all of Indonesia" title="Show all of Indonesia">
              <Crosshair className="h-4 w-4" />
            </button>
          </div>

          <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap gap-x-3 gap-y-1 rounded-md bg-white/90 px-2.5 py-1.5 text-2xs text-ink-soft">
            {(Object.keys(NAV_LABEL) as Vessel['navStatus'][]).map((s) => (
              <span key={s} className="inline-flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: NAV_COLOR[s] }} />
                {NAV_LABEL[s]}
              </span>
            ))}
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-sm bg-navy" /> Branch
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full bg-teal" /> Active jobs
            </span>
            {layers.surveyors && (
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: '#f47230' }} /> Surveyor on job
              </span>
            )}
            <span>· Scroll or pinch to zoom, drag to pan</span>
          </div>
        </div>

        <aside className={clsx('card flex min-h-[420px] flex-col overflow-hidden', narrow ? 'max-h-[640px]' : 'h-[calc(100vh-180px)]')}>
          {sel ? <SelectionPanel sel={sel} onClose={() => select_(null)} onFocus={focus} onSelect={select_} /> : <Overview vessels={vesselList} q={q} setQ={setQ} onPick={(v) => { select_({ kind: 'vessel', id: v.id }); focus(v.position.lng, v.position.lat, 40); }} jobsByBranch={jobsByBranch} onBranch={(id) => { const b = db.branches[id]; select_({ kind: 'branch', id }); focus(b.lng, b.lat, 28); }} />}
        </aside>
      </div>
    </div>
  );
}

function Overview({ vessels, q, setQ, onPick, jobsByBranch, onBranch }: { vessels: Vessel[]; q: string; setQ: (s: string) => void; onPick: (v: Vessel) => void; jobsByBranch: Record<string, Job[]>; onBranch: (id: string) => void }) {
  const db = useDb();
  return (
    <>
      <div className="border-b border-line p-3">
        <h2 className="card-title mb-2">Branches</h2>
        <ul className="grid grid-cols-2 gap-1.5">
          {Object.values(db.branches).map((b) => (
            <li key={b.id}>
              <button className="flex w-full items-center justify-between gap-2 rounded-md border border-line px-2 py-1.5 text-left text-xs hover:border-ocean-200" onClick={() => onBranch(b.id)}>
                <span className="truncate font-medium text-ink">{b.name}</span>
                <span className="num rounded bg-teal-50 px-1.5 text-2xs font-semibold text-teal-700">{jobsByBranch[b.id]?.length ?? 0}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-b border-line p-3">
        <h2 className="card-title mb-2">Vessels · {vessels.length}</h2>
        <SearchInput value={q} onChange={setQ} placeholder="Search vessel, IMO or type" />
      </div>
      <ul className="flex-1 divide-y divide-line overflow-y-auto">
        {vessels.map((v) => (
          <li key={v.id}>
            <button className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-canvas" onClick={() => onPick(v)}>
              <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: NAV_COLOR[v.navStatus] }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-ink">{v.name}</span>
                <span className="block truncate text-2xs text-ink-muted">
                  {v.type} · {NAV_LABEL[v.navStatus]}
                  {v.destinationLocationId ? ` → ${db.locations[v.destinationLocationId]?.name ?? ''}` : ''}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function SelectionPanel({ sel, onClose, onFocus, onSelect }: { sel: NonNullable<Sel>; onClose: () => void; onFocus: (lng: number, lat: number, k: number) => void; onSelect: (s: Sel) => void }) {
  const db = useDb();
  const head = (icon: React.ReactNode, title: React.ReactNode, sub?: React.ReactNode) => (
    <div className="flex items-start justify-between gap-2 border-b border-line p-3">
      <div className="flex min-w-0 items-start gap-2">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-navy-50 text-navy [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
        <div className="min-w-0">
          <h2 className="truncate font-heading text-[15px] font-semibold text-navy">{title}</h2>
          {sub && <p className="text-2xs text-ink-muted">{sub}</p>}
        </div>
      </div>
      <button className="icon-btn" onClick={onClose} aria-label="Close panel">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
  const jobList = (js: Job[]) =>
    js.length === 0 ? (
      <p className="text-xs text-ink-muted">No active jobs.</p>
    ) : (
      <ul className="space-y-1.5">
        {js.map((j) => (
          <li key={j.id}>
            <Link to={`/cc/orders/${j.id}`} className="flex items-center justify-between gap-2 rounded-md border border-line px-2 py-1.5 hover:border-ocean-200">
              <span className="min-w-0">
                <span className="num block text-xs font-semibold text-ocean">{j.id}</span>
                <span className="block truncate text-2xs text-ink-muted">
                  {j.serviceCodes.join(' + ')} · {db.vessels[j.vesselId]?.name}
                </span>
              </span>
              <StatusBadge status={j.status} />
            </Link>
          </li>
        ))}
      </ul>
    );

  if (sel.kind === 'vessel') {
    const v = db.vessels[sel.id];
    if (!v) return <div className="p-4 text-sm">Vessel not found.</div>;
    const js = Object.values(db.jobs).filter((j) => j.vesselId === v.id && OPEN_STATUSES.includes(j.status));
    const dest = v.destinationLocationId ? db.locations[v.destinationLocationId] : undefined;
    const op = v.operatorCustomerId ? db.customers[v.operatorCustomerId] : undefined;
    return (
      <>
        {head(<Ship />, v.name, `${v.type} · ${v.flag} · IMO ${v.imo} (sim.)`)}
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge ring-1 ring-inset ring-line" style={{ color: NAV_COLOR[v.navStatus] }}>
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: NAV_COLOR[v.navStatus] }} /> {NAV_LABEL[v.navStatus]}
            </span>
            <span className="text-2xs text-ink-muted">AIS {fmtRelative(v.lastAisAt)} (simulated)</span>
          </div>
          <KV
            items={[
              ['Speed / heading', `${v.speed.toFixed(1)} kn · ${Math.round(v.heading)}°`],
              ['Position', fmtCoord(v.position.lat, v.position.lng)],
              ['Destination', dest?.name ?? '—'],
              ['ETA', v.eta ? `${fmtDateTime(v.eta)} (${fmtRelative(v.eta)})` : '—'],
              ['DWT / LOA', `${fmtNum(v.dwt)} t · ${v.loa} m`],
              ['Operator', op?.name ?? '—'],
            ]}
          />
          <div>
            <h3 className="label">Open jobs for this vessel</h3>
            {jobList(js)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/cc/vessels/${v.id}`} className="btn-primary btn-sm">
              Vessel intelligence
            </Link>
            <Link to={`/cc/orders/new?vessel=${v.id}${op ? `&customer=${op.id}` : ''}`} className="btn-secondary btn-sm">
              New order for vessel
            </Link>
            <button className="btn-ghost btn-sm" onClick={() => onFocus(v.position.lng, v.position.lat, 60)}>
              Zoom to vessel
            </button>
          </div>
        </div>
      </>
    );
  }
  if (sel.kind === 'branch') {
    const b = db.branches[sel.id];
    if (!b) return <div className="p-4 text-sm">Branch not found.</div>;
    const js = Object.values(db.jobs).filter((j) => j.branchId === b.id && OPEN_STATUSES.includes(j.status));
    const svs = Object.values(db.users).filter((u) => u.role === 'surveyor' && u.branchId === b.id);
    const locs = Object.values(db.locations).filter((l) => l.branchId === b.id);
    return (
      <>
        {head(<Building2 />, `${b.name} branch`, `${b.city}, ${b.province}`)}
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={b.tier === 'priority' ? 'navy' : 'gray'}>{b.tier === 'priority' ? 'Priority ecosystem' : 'Supporting port'}</Badge>
            {b.exportValueUsdBn && <Badge tone="ocean">Exports USD {b.exportValueUsdBn} bn · {b.exportShare}% (FLP)</Badge>}
          </div>
          <KV
            items={[
              ['Focus', b.focus],
              ['Branch head', b.headName],
              ['Laboratory', b.labName ?? 'Via SIMLAB network (simulated)'],
              ['Surveyors', `${svs.filter((u) => u.availability === 'on_duty').length} on duty / ${svs.length}`],
            ]}
          />
          <div>
            <h3 className="label">Facilities</h3>
            <ul className="space-y-1">
              {locs.map((l) => (
                <li key={l.id}>
                  <button className="w-full rounded px-1 py-0.5 text-left text-xs text-ocean hover:bg-canvas" onClick={() => onSelect({ kind: 'location', id: l.id })}>
                    {l.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="label">Active jobs · {js.length}</h3>
            {jobList(js)}
          </div>
        </div>
      </>
    );
  }
  if (sel.kind === 'location') {
    const l = db.locations[sel.id];
    if (!l) return <div className="p-4 text-sm">Location not found.</div>;
    const js = Object.values(db.jobs).filter((j) => j.locationId === l.id && OPEN_STATUSES.includes(j.status));
    const near = Object.values(db.vessels).filter((v) => v.destinationLocationId === l.id);
    return (
      <>
        {head(<Building2 />, l.name, `${l.type.replace('_', ' ')} · ${db.branches[l.branchId]?.name} branch`)}
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          <p className="num text-xs text-ink-muted">{fmtCoord(l.lat, l.lng)}</p>
          <div>
            <h3 className="label">Active jobs · {js.length}</h3>
            {jobList(js)}
          </div>
          <div>
            <h3 className="label">Vessels bound here · {near.length}</h3>
            <ul className="space-y-1">
              {near.map((v) => (
                <li key={v.id}>
                  <button className="w-full rounded px-1 py-0.5 text-left text-xs text-ocean hover:bg-canvas" onClick={() => onSelect({ kind: 'vessel', id: v.id })}>
                    {v.name} · {NAV_LABEL[v.navStatus]}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <button className="btn-ghost btn-sm" onClick={() => onFocus(l.lng, l.lat, 120)}>
            Zoom to facility
          </button>
        </div>
      </>
    );
  }
  if (sel.kind === 'surveyor') {
    const u = db.users[sel.id];
    if (!u) return <div className="p-4 text-sm">Surveyor not found.</div>;
    const js = Object.values(db.jobs).filter((j) => j.surveyorId === u.id && OPEN_STATUSES.includes(j.status));
    const ci = js.map((j) => db.inspections[j.id]?.checkIn).find(Boolean);
    return (
      <>
        {head(<UserRound />, u.name, `${u.title} · ${db.branches[u.branchId ?? '']?.name ?? ''}`)}
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          <KV
            items={[
              ['Availability', u.availability?.replace('_', ' ') ?? '—'],
              ['Shift', u.shift ?? '—'],
              ['Competencies', u.competencies?.join(', ') ?? '—'],
              ['Last check-in', ci ? `${fmtCoord(ci.lat, ci.lng)} · ${ci.source === 'simulated' ? 'SIMULATED position' : 'device GPS'} · ${fmtRelative(ci.at)}` : 'No check-in on an active job – shown at home base'],
            ]}
          />
          <div>
            <h3 className="label">Assigned jobs</h3>
            {jobList(js)}
          </div>
          <Link to="/cc/dispatch" className="btn-secondary btn-sm">
            Open dispatch board
          </Link>
        </div>
      </>
    );
  }
  const s = db.sosAlerts[sel.id];
  if (!s) return <div className="p-4 text-sm">Alert not found.</div>;
  return (
    <>
      {head(<Siren />, `SOS – ${db.users[s.surveyorId]?.name ?? s.surveyorId}`, `${s.incidentType} · ${fmtRelative(s.at)}`)}
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        <Badge tone={s.status === 'active' ? 'red' : 'amber'}>{s.status}</Badge>
        <KV
          items={[
            ['Position', `${fmtCoord(s.lat, s.lng)} · ${s.gpsSource === 'simulated' ? 'SIMULATED' : 'device GPS'}`],
            ['Job', s.jobId ?? '—'],
            ['Description', s.description || '—'],
            ['Delivered', s.deliveredVia === 'queued_offline' ? 'Queued offline, delivered on reconnect' : 'Live'],
          ]}
        />
        <p className="text-2xs text-ink-muted">Demo mode: no real emergency message is sent.</p>
        <Link to="/cc/operations?tab=sos" className="btn-danger btn-sm">
          Respond in Survey Operations
        </Link>
      </div>
    </>
  );
}
