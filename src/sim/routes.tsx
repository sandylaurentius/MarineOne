import { Navigate, Route, Routes } from 'react-router-dom';
import SimLayout from './Layout';
import SimHome from './Home';
import SimRequest from './Request';
import SimJobs from './Jobs';
import JobTrack from './JobTrack';
import SimDocuments from './Documents';
import SimComplaints from './Complaints';

export default function SimRoutes() {
  return (
    <Routes>
      <Route element={<SimLayout />}>
        <Route index element={<SimHome />} />
        <Route path="request" element={<SimRequest />} />
        <Route path="jobs" element={<SimJobs />} />
        <Route path="jobs/:id" element={<JobTrack />} />
        <Route path="documents" element={<SimDocuments />} />
        <Route path="complaints" element={<SimComplaints />} />
        <Route path="complaints/:id" element={<SimComplaints />} />
        <Route path="*" element={<Navigate to="/sim" replace />} />
      </Route>
    </Routes>
  );
}
