import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDb } from '@/ui/hooks';
import { PageHeader } from '@/ui/kit';
import { OrderFormCore } from '@/ui/OrderFormCore';
import { act, ok } from '@/ui/toast';
import { createOrder, updateOrder } from '@/api/jobs';
import { useCan, useCCActor, useCCUser, SwitchRoleHint } from './common';

export default function OrderForm() {
  const { id } = useParams();
  const db = useDb();
  const nav = useNavigate();
  const user = useCCUser();
  const actor = useCCActor();
  const canOrders = useCan('orders');
  const job = id ? db.jobs[id] : undefined;
  const [sp] = useSearchParams();
  const pv = sp.get('vessel');
  const pc = sp.get('customer');
  const prefill = { ...(pv && db.vessels[pv] ? { vesselId: pv, eta: db.vessels[pv].eta } : {}), ...(pc && db.customers[pc] ? { customerId: pc } : {}) };
  if (id && !job) return <Navigate to="/cc/orders" replace />;
  if (job && !['new', 'confirmed'].includes(job.status)) return <Navigate to={`/cc/orders/${job.id}`} replace />;

  return (
    <div>
      <PageHeader back eyebrow="A3 · Order Hub" title={job ? `Edit order ${job.id}` : 'New order'} subtitle={job ? 'Changes re-price the order with the current tariff.' : 'The order receives the next Job ID when saved.'} actions={!canOrders && <SwitchRoleHint perm="orders" />} />
      <OrderFormCore
        key={job?.id ?? 'new'}
        db={db}
        mode="cc"
        initial={job}
        prefill={prefill}
        userId={user.id}
        showDemoFill={!job && !db.jobs[db.meta.trackedJobId]}
        submitLabel={job ? 'Save changes' : 'Create order'}
        onCancel={() => nav(-1)}
        onSubmit={(input) => {
          if (job) {
            if (ok(() => updateOrder(actor, job.id, input), `Order ${job.id} updated`)) nav(`/cc/orders/${job.id}`);
          } else {
            const newId = act(() => createOrder(actor, input, 'order_hub'), (jid) => `Order ${jid} created`);
            if (newId) nav(`/cc/orders/${newId}`);
          }
        }}
      />
    </div>
  );
}
