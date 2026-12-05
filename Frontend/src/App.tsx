import { Navigate, Route, Routes } from "react-router-dom";

import { AuthLayout } from "./layouts/AuthLayout";
import { DashboardLayout } from "./layouts/DashboardLayout";
import { LoginPage } from "./pages/auth/LoginPage";
import { StatusPage } from "./pages/StatusPage";
import { CreateTicketPage } from "./pages/tickets/CreateTicketPage";
import { TicketDetailPage } from "./pages/tickets/TicketDetailPage";
import { TicketListPage } from "./pages/tickets/TicketListPage";
import { PropertiesPage } from "./pages/admin/PropertiesPage";
import { TechniciansPage } from "./pages/admin/TechniciansPage";
import { AuditPage } from "./pages/admin/AuditPage";
import { RequireAuth, RequireGuest } from "./routes/guards";

function App() {
  return (
    <Routes>
      <Route path="/status" element={<StatusPage />} />

      <Route element={<RequireGuest />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
        </Route>
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<DashboardLayout />}>
          <Route path="/tickets" element={<TicketListPage />} />
          <Route path="/tickets/new" element={<CreateTicketPage />} />
          <Route path="/tickets/:ticketId" element={<TicketDetailPage />} />
          <Route path="/admin/properties" element={<PropertiesPage />} />
          <Route path="/admin/technicians" element={<TechniciansPage />} />
          <Route path="/admin/audit" element={<AuditPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/tickets" replace />} />
    </Routes>
  );
}

export default App;
