
import { Navigate, Route, Routes } from "react-router-dom";

import { AuthLayout } from "./layouts/AuthLayout";
import { DashboardLayout } from "./layouts/DashboardLayout";
import { LoginPage } from "./pages/auth/LoginPage";
import { StatusPage } from "./pages/StatusPage";
import { CreateTicketPage } from "./pages/tickets/CreateTicketPage";
import { TicketListPage } from "./pages/tickets/TicketListPage";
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
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/tickets" replace />} />
    </Routes>
  );
}

export default App;
