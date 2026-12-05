import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";

import { Button } from "../components/ui/Button";
import { Logo } from "../components/ui/Logo";
import { useAuth } from "../context/auth";
import type { UserRole } from "../services/auth.api";

const roleLabels: Record<UserRole, string> = {
  ORGANIZATION_ADMIN: "Organisation admin",
  SERVICE_DESK: "Service desk",
  TECHNICIAN: "Technician",
  RESIDENT: "Resident",
};

export function DashboardLayout() {
  const { user, signOut } = useAuth();
  const [signOutFailed, setSignOutFailed] = useState(false);

  async function handleSignOut() {
    setSignOutFailed(false);

    try {
      await signOut();
    } catch {
      setSignOutFailed(true);
    }
  }

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="flex items-center justify-between gap-6 bg-primary-700 px-4 py-3 lg:w-60 lg:shrink-0 lg:flex-col lg:items-stretch lg:justify-start lg:px-5 lg:py-6">
        <Logo />
        <nav aria-label="Main">
          <NavLink
            to="/tickets"
            className={({ isActive }) =>
              `block rounded-lg px-3 py-2 text-surface focus-visible:outline-2 focus-visible:outline-surface ${isActive ? "bg-primary-600 font-semibold" : "hover:bg-primary-600"}`
            }
          >
            Tickets
          </NavLink>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-end gap-4 border-b border-border bg-surface px-4 py-3 lg:px-8">
          {signOutFailed && (
            <p role="alert" className="text-sm text-danger">
              Could not sign out. Try again.
            </p>
          )}
          <div className="min-w-0 text-right text-sm">
            <p className="truncate font-semibold">{user?.name}</p>
            <p className="text-muted">{user && roleLabels[user.role]}</p>
          </div>
          <Button variant="secondary" onClick={handleSignOut}>
            Sign out
          </Button>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
