import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Plus, Star } from 'lucide-react';
import { useDb, useNow } from '@/ui/hooks';
import { Card, EmptyState, PageHeader, SearchInput, ServiceTags, SlaChip, StatusBadge, Money } from '@/ui/kit';
import { NEXT_ACTION, STATUS_GROUPS, svcNames } from '@/ui/jobBits';
import { dispatchSlaLeft } from '@/api/jobs';
import { fmtDateTime, fmtRelative } from '@/lib/format';
import { useCan, SwitchRoleHint } from './common';

const PAGE = 30;

export default function Orders() {
  const db = useDb();
  const nav = useNavigate();
  const now = useNow(30_000);
  const [params, setParams] = useSearchParams();
  const group = params.get('status') ?? 'all';
  const [q, setQ] = useState('');
  const [branch, setBranch] = useState('');
  const [service, setService] = useState('');
  const [source, setSource] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const canOrders = useCan('orders');

  const base = useMemo(() => {
    const s = q.trim().toLowerCase();
    return Object.values(db.jobs)
      .filter((j) => !branch || j.branchId === branch)
      .filter((j) => !service || j.serviceCodes.includes(service as never))
      .filter((j) => !source || j.source === source)
      .filter((j) => {
        if (!s) return true;
        const v = db.vessels[j.vesselId];
        const c = db.customers[j.customerId];
        return [j.id, v?.name, c?.name, j.customerRef, ...(j.containers ?? []).map((x) => x.number)].some((t) => t?.toLowerCase().includes(s));
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [db, q, branch, service, source]);

  const counts = Object.fromEntries(STATUS_GROUPS.map((g) => [g.key, g.statuses.length ? base.filter((j) => g.statuses.includes(j.status)).length : base.length]));
  const grp = STATUS_GROUPS.find((g) => g.key === group) ?? STATUS_GROUPS[0];
  const rows = grp.statuses.length ? base.filter((j) => grp.statuses.includes(j.status)) : base;

  return (
    <div>
      <PageHeader
        eyebrow="A3 · Order Hub"
        title="Order Hub"
        subtitle="Every request – SIM portal or Order Hub – becomes one Job ID with tariff-based pricing and a digital work order."
        actions={
          canOrders ? (
            <Link to="/cc/orders/new" className="btn btn-primary">
              <Plus className="h-4 w-4" /> New order
            </Link>
          ) : (
            <SwitchRoleHint perm="orders" />
          )
        }
      />

      <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto pb-1">
        {STATUS_GROUPS.map((g) => (
          <button key={g.key} className={clsx('chip shrink-0', group === g.key && 'chip-active')} onClick={() => setParams(g.key === 'all' ? {} : { status: g.key })}>
            {g.label} <span className="num text-2xs opacity-70">{counts[g.key]}</span>
          </button>
        ))}
      </div>

      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchInput value={q} onChange={setQ} placeholder="Job ID, vessel, customer, container…" className="w-full sm:w-72" />
          <select className="select w-auto" value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="Branch">
            <option value="">All branches</option>
            {Object.values(db.branches).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <select className="select w-auto" value={service} onChange={(e) => setService(e.target.value)} aria-label="Service">
            <option value="">All services</option>
            {Object.values(db.services).map((s) => (
              <option key={s.code} value={s.code}>
                {s.shortName}
              </option>
            ))}
          </select>
          <select className="select w-auto" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Source">
            <option value="">All sources</option>
            <option value="sim_portal">SIM portal</option>
            <option value="order_hub">Order Hub</option>
          </select>
          <span className="ml-auto text-xs text-ink-muted">{rows.length} jobs</span>
        </div>
        <div className="scroll-thin overflow-x-auto">
          <table className="table min-w-[980px]">
            <thead>
              <tr>
                <th>Job ID</th>
                <th>Customer</th>
                <th>Service</th>
                <th>Vessel · Location</th>
                <th>Status</th>
                <th>Next action</th>
                <th className="text-right">Value (incl. VAT)</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((j) => {
                const v = db.vessels[j.vesselId];
                const sla = j.status === 'confirmed' ? dispatchSlaLeft(j, now) : undefined;
                return (
                  <tr key={j.id} className={clsx('row-click', j.demoTag && 'bg-teal-50/40')} onClick={() => nav(`/cc/orders/${j.id}`)}>
                    <td>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="num whitespace-nowrap font-semibold text-ocean">{j.id}</span>
                        {j.demoTag && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-label="Demo job" />}
                        {j.priority === 'urgent' && <span className="badge bg-red-50 text-red-700">Urgent</span>}
                      </div>
                      <div className="text-2xs text-ink-muted" title={fmtDateTime(j.createdAt)}>
                        {fmtRelative(j.createdAt)} · {j.source === 'sim_portal' ? 'SIM portal' : 'Order Hub'}
                      </div>
                    </td>
                    <td className="max-w-[200px]">
                      <div className="truncate font-medium">{db.customers[j.customerId]?.name}</div>
                      {j.customerRef && <div className="truncate text-2xs text-ink-muted">Ref {j.customerRef}</div>}
                    </td>
                    <td>
                      <ServiceTags codes={j.serviceCodes} />
                      <div className="mt-0.5 max-w-[180px] truncate text-2xs text-ink-muted">{svcNames(db, j, true)}</div>
                    </td>
                    <td className="max-w-[230px]">
                      <div className="truncate font-medium">{v?.name}</div>
                      <div className="truncate text-2xs text-ink-muted">{db.locations[j.locationId]?.name}</div>
                    </td>
                    <td>
                      <StatusBadge status={j.status} />
                    </td>
                    <td>
                      <div className="text-xs text-ink-soft">{NEXT_ACTION[j.status]}</div>
                      {sla !== undefined && <SlaChip minutesLeft={sla} />}
                    </td>
                    <td className="text-right">
                      <Money value={j.pricing.total} className="font-medium" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <EmptyState title="No jobs match the filters" body="Change the status chip or clear the search." />}
        </div>
        {rows.length > limit && (
          <div className="border-t border-line p-3 text-center">
            <button className="btn btn-secondary btn-sm" onClick={() => setLimit((l) => l + PAGE)}>
              Show more ({rows.length - limit} remaining)
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}
