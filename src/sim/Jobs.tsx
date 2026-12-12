import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ListChecks } from 'lucide-react';
import type { JobStatus } from '@/data/types';
import { customerJobs, customerTimeline, timelineProgress } from '@/api/access';
import { useDb } from '@/ui/hooks';
import { fmtDate } from '@/lib/format';
import { EmptyState, PageHeader, ProgressBar, SearchInput, StatusBadge } from '@/ui/kit';
import { svcNames } from '@/ui/jobBits';
import { useCustomer } from './common';

const FILTERS: { key: string; label: string; statuses?: JobStatus[] }[] = [
  { key: 'all', label: 'All' },
  { key: 'progress', label: 'In progress', statuses: ['new', 'confirmed', 'assigned', 'accepted', 'in_progress', 'lab_testing', 'qa_review', 'revision'] },
  { key: 'certified', label: 'Certified', statuses: ['certified'] },
  { key: 'closed', label: 'Completed', statuses: ['closed'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
];

export default function SimJobs() {
  const db = useDb();
  const customer = useCustomer();
  const nav = useNavigate();
  const [f, setF] = useState('all');
  const [q, setQ] = useState('');
  const all = useMemo(() => customerJobs(db, customer.id), [db, customer.id]);
  const filter = FILTERS.find((x) => x.key === f)!;
  const list = all.filter((j) => (!filter.statuses || filter.statuses.includes(j.status)) && (!q || `${j.id} ${db.vessels[j.vesselId]?.name} ${j.customerRef ?? ''} ${j.containers?.map((c) => c.number).join(' ') ?? ''}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <PageHeader eyebrow="B3 · Track my jobs" title="My jobs" subtitle="Live status of every order – one Job ID from request to invoice." actions={<Link to="/sim/request" className="btn-primary">Request service</Link>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {FILTERS.map((x) => (
          <button key={x.key} className={`chip ${f === x.key ? 'chip-active' : ''}`} onClick={() => setF(x.key)}>
            {x.label} <span className="num ml-1 text-2xs opacity-70">{x.statuses ? all.filter((j) => x.statuses!.includes(j.status)).length : all.length}</span>
          </button>
        ))}
        <SearchInput className="ml-auto w-full sm:w-72" value={q} onChange={setQ} placeholder="Job ID, vessel, container, your ref…" />
      </div>
      <div className="card overflow-hidden">
        {list.length === 0 ? (
          <EmptyState icon={<ListChecks />} title="No jobs found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Job ID</th>
                  <th>Service</th>
                  <th>Vessel / location</th>
                  <th>Your ref.</th>
                  <th>Requested</th>
                  <th className="w-[180px]">Progress</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list.map((j) => {
                  const steps = customerTimeline(db, j);
                  return (
                    <tr key={j.id} className="cursor-pointer hover:bg-canvas" onClick={() => nav(`/sim/jobs/${j.id}`)}>
                      <td className="num font-semibold text-ocean">{j.id}</td>
                      <td className="max-w-[220px] truncate">{svcNames(db, j, true)}</td>
                      <td>
                        <span className="block max-w-[220px] truncate">{db.vessels[j.vesselId]?.name}</span>
                        <span className="block max-w-[220px] truncate text-2xs text-ink-muted">{db.locations[j.locationId]?.name}</span>
                      </td>
                      <td className="num text-xs">{j.customerRef ?? '—'}</td>
                      <td className="whitespace-nowrap text-xs">{fmtDate(j.createdAt)}</td>
                      <td>
                        <ProgressBar value={j.status === 'cancelled' ? 0 : timelineProgress(steps)} tone={j.status === 'closed' ? 'teal' : 'ocean'} />
                      </td>
                      <td>
                        <StatusBadge status={j.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
