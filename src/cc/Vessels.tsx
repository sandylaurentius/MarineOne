import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Anchor, Navigation, Ship, Briefcase } from 'lucide-react';
import type { Vessel, VesselType } from '@/data/types';
import { useDb, useNow } from '@/ui/hooks';
import { EmptyState, PageHeader, SearchInput, SimTag, Stat } from '@/ui/kit';
import { OPEN_STATUSES } from '@/api/jobs';
import { HOUR } from '@/lib/clock';
import { fmtDate, fmtNum, fmtRelative } from '@/lib/format';
import { NAV_COLOR, NAV_LABEL } from './geo';

const TYPES: VesselType[] = ['Container Ship', 'Bulk Carrier', 'LPG Carrier', 'General Cargo', 'Tanker', 'Tug & Barge'];

export default function Vessels() {
  const db = useDb();
  const nav = useNavigate();
  const now = useNow(30_000);
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState<'' | Vessel['navStatus']>('');

  const openJobs = useMemo(() => {
    const m: Record<string, number> = {};
    for (const j of Object.values(db.jobs)) if (OPEN_STATUSES.includes(j.status)) m[j.vesselId] = (m[j.vesselId] ?? 0) + 1;
    return m;
  }, [db.jobs]);
  const lastRecord = useMemo(() => {
    const m: Record<string, { date: string; constants: number[] }> = {};
    for (const r of Object.values(db.vesselRecords)) {
      const e = (m[r.vesselId] ??= { date: r.date, constants: [] });
      if (r.date > e.date) e.date = r.date;
      if (r.constant !== undefined) e.constants.push(r.constant);
    }
    return m;
  }, [db.vesselRecords]);

  const all = Object.values(db.vessels);
  const rows = all
    .filter((v) => !type || v.type === type)
    .filter((v) => !status || v.navStatus === status)
    .filter((v) => !q || [v.name, v.imo, v.mmsi, v.callSign].some((s) => s.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (openJobs[b.id] ?? 0) - (openJobs[a.id] ?? 0) || a.name.localeCompare(b.name));
  const arriving24 = all.filter((v) => v.eta && Date.parse(v.eta) > now && Date.parse(v.eta) - now < 24 * HOUR).length;

  return (
    <div>
      <PageHeader eyebrow="A4 · Vessel Intelligence" title="Vessel Intelligence" subtitle="Particulars, live position, survey history and draft-survey constants for every vessel served." actions={<SimTag title="Positions come from a simulated AIS feed; IMO/MMSI numbers are synthetic demo values.">Simulated AIS</SimTag>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Vessels tracked" value={all.length} icon={<Ship />} />
        <Stat label="Arriving ≤ 24 h" value={arriving24} icon={<Navigation />} tone="ocean" onClick={() => setStatus('arriving')} />
        <Stat label="At anchor" value={all.filter((v) => v.navStatus === 'at_anchor').length} icon={<Anchor />} onClick={() => setStatus('at_anchor')} />
        <Stat label="With open jobs" value={Object.keys(openJobs).length} icon={<Briefcase />} tone="teal" />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Search name, IMO, MMSI, call sign" className="w-full sm:w-72" />
        <select className="select w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Vessel type">
          <option value="">All types</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <div className="flex flex-wrap gap-1.5">
          {(['', 'arriving', 'underway', 'at_anchor', 'moored'] as const).map((s) => (
            <button key={s || 'all'} className={clsx('chip', status === s && 'chip-active')} onClick={() => setStatus(s)}>
              {s ? NAV_LABEL[s] : 'All statuses'}
            </button>
          ))}
        </div>
      </div>
      <div className="card overflow-x-auto">
        {rows.length === 0 ? (
          <EmptyState title="No vessels match" />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Vessel</th>
                <th>Type</th>
                <th>AIS status</th>
                <th>Destination · ETA</th>
                <th className="text-right">DWT</th>
                <th className="text-right">Open jobs</th>
                <th>Last survey</th>
                <th className="text-right">Avg constant</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => {
                const lr = lastRecord[v.id];
                const avg = lr?.constants.length ? lr.constants.reduce((s, x) => s + x, 0) / lr.constants.length : undefined;
                return (
                  <tr key={v.id} className="row-click" onClick={() => nav(`/cc/vessels/${v.id}`)}>
                    <td>
                      <p className="font-medium text-ink">{v.name}</p>
                      <p className="num text-2xs text-ink-muted">
                        IMO {v.imo} · {v.flag}
                      </p>
                    </td>
                    <td className="text-xs">{v.type}</td>
                    <td>
                      <span className="inline-flex items-center gap-1.5 text-xs">
                        <span className="inline-block h-2 w-2 rounded-full" style={{ background: NAV_COLOR[v.navStatus] }} />
                        {NAV_LABEL[v.navStatus]}
                        {v.speed > 0 && <span className="num text-ink-muted">{v.speed.toFixed(1)} kn</span>}
                      </span>
                    </td>
                    <td className="text-xs">
                      <p className="max-w-[220px] truncate">{v.destinationLocationId ? db.locations[v.destinationLocationId]?.name : '—'}</p>
                      {v.eta && <p className="text-2xs text-ink-muted">ETA {fmtRelative(v.eta)}</p>}
                    </td>
                    <td className="num text-right text-xs">{fmtNum(v.dwt)}</td>
                    <td className="num text-right text-xs font-semibold">{openJobs[v.id] ?? 0}</td>
                    <td className="text-xs">{lr ? fmtDate(lr.date) : '—'}</td>
                    <td className="num text-right text-xs">{avg !== undefined ? `${fmtNum(avg)} t` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
