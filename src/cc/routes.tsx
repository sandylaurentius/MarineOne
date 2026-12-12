import { Navigate, Route, Routes } from 'react-router-dom';
import CCLayout from './Layout';
import Dashboard from './Dashboard';
import OpsMap from './OpsMap';
import Orders from './Orders';
import OrderForm from './OrderForm';
import OrderDetail from './OrderDetail';
import Vessels from './Vessels';
import VesselDetail from './VesselDetail';
import Dispatch from './Dispatch';
import Operations from './Operations';
import Lab from './Lab';
import QaList from './QaList';
import QaReview from './QaReview';
import Billing from './Billing';
import InvoiceDetail from './InvoiceDetail';
import Excellence from './Excellence';
import Complaints from './Complaints';
import Integrations from './Integrations';
import SettingsPage from './Settings';

export default function CCRoutes() {
  return (
    <Routes>
      <Route element={<CCLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="map" element={<OpsMap />} />
        <Route path="orders" element={<Orders />} />
        <Route path="orders/new" element={<OrderForm />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="orders/:id/edit" element={<OrderForm />} />
        <Route path="vessels" element={<Vessels />} />
        <Route path="vessels/:id" element={<VesselDetail />} />
        <Route path="dispatch" element={<Dispatch />} />
        <Route path="operations" element={<Operations />} />
        <Route path="operations/:id" element={<OrderDetail tabDefault="operations" />} />
        <Route path="lab" element={<Lab />} />
        <Route path="qa" element={<QaList />} />
        <Route path="qa/:id" element={<QaReview />} />
        <Route path="billing" element={<Billing />} />
        <Route path="billing/:id" element={<InvoiceDetail />} />
        <Route path="excellence" element={<Excellence />} />
        <Route path="complaints" element={<Complaints />} />
        <Route path="complaints/:id" element={<Complaints />} />
        <Route path="integrations" element={<Integrations />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/cc/dashboard" replace />} />
      </Route>
    </Routes>
  );
}
