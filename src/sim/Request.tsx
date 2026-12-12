import { useNavigate } from 'react-router-dom';
import { Info } from 'lucide-react';
import { createOrder } from '@/api/jobs';
import { useDb } from '@/ui/hooks';
import { Callout, PageHeader } from '@/ui/kit';
import { OrderFormCore } from '@/ui/OrderFormCore';
import { act } from '@/ui/toast';
import { useCustomer, useSimActor, useSimUser } from './common';

export default function SimRequest() {
  const db = useDb();
  const nav = useNavigate();
  const user = useSimUser();
  const actor = useSimActor();
  const customer = useCustomer();
  const featuredFree = !db.jobs[db.meta.trackedJobId] && customer.id === 'CUS-NSL';
  return (
    <div>
      <PageHeader eyebrow="B2 · Request service" title="Request a marine survey" subtitle={`${customer.name} – the order goes straight to the Marine One Order Hub and receives a Job ID immediately.`} />
      <Callout tone="info" icon={<Info />} className="mb-4">
        One Job ID tracks the whole service: confirmation, surveyor assignment, inspection, laboratory, QA/QC, certificate and invoice. Prices shown are indicative ({customer.accountTier}{customer.accountTier === 'Key Account' ? ' – contract discount applied' : ''}); the confirmed price appears on the invoice.
      </Callout>
      <OrderFormCore
        db={db}
        mode="sim"
        customerId={customer.id}
        userId={user.id}
        showDemoFill={featuredFree}
        submitLabel="Submit request"
        onCancel={() => nav('/sim')}
        onSubmit={(input) => {
          const id = act(() => createOrder(actor, { ...input, customerId: customer.id }, 'sim_portal'), (jid) => `Request submitted – Job ID ${jid}`);
          if (id) nav(`/sim/jobs/${id}`);
        }}
      />
    </div>
  );
}
