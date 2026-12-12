import { Navigate, Route, Routes } from 'react-router-dom';
import DevLayout from './Layout';
import DevHome from './Home';
import DevJobs from './Jobs';
import WorkOrder from './WorkOrder';
import Safety from './Safety';
import Eir from './Eir';
import DraftSurveyScreen from './DraftSurvey';
import ServiceForm from './ServiceForm';
import EvidenceScreen from './Evidence';
import Capture from './Capture';
import Submit from './Submit';
import Calculator from './Calculator';
import VesselHistory from './History';
import SyncCenter from './Sync';
import Sos from './Sos';

export default function DevRoutes() {
  return (
    <Routes>
      <Route element={<DevLayout />}>
        <Route index element={<DevHome />} />
        <Route path="jobs" element={<DevJobs />} />
        <Route path="jobs/:id" element={<WorkOrder />} />
        <Route path="jobs/:id/safety" element={<Safety />} />
        <Route path="jobs/:id/eir" element={<Eir />} />
        <Route path="jobs/:id/draft" element={<DraftSurveyScreen />} />
        <Route path="jobs/:id/form/:code" element={<ServiceForm />} />
        <Route path="jobs/:id/evidence" element={<EvidenceScreen />} />
        <Route path="jobs/:id/submit" element={<Submit />} />
        <Route path="capture" element={<Capture />} />
        <Route path="calculator" element={<Calculator />} />
        <Route path="history" element={<VesselHistory />} />
        <Route path="sync" element={<SyncCenter />} />
        <Route path="sos" element={<Sos />} />
        <Route path="*" element={<Navigate to="/dev" replace />} />
      </Route>
    </Routes>
  );
}
