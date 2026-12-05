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

type NavItem = {
  to: string;
  label: string;
  roles?: UserRole[];
};

const navItems: NavItem[] = [
  { to: "/tickets", label: "Tickets" },
  {
    to: "/admin/properties",
    label: "Properties & Units",
    roles: ["ORGANIZATION_ADMIN", "SERVICE_DESK"],
  },
  {
    to: "/admin/technicians",
    label: "Technicians & Users",
    roles: ["ORGANIZATION_ADMIN", "SERVICE_DESK"],
  },
  {
    to: "/admin/audit",
    label: "Audit & Jobs",
    roles: ["ORGANIZATION_ADMIN"],
  },
];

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

  const visibleNav = navItems.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role)),
  );

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="flex flex-wrap items-center justify-between gap-4 bg-primary-700 px-4 py-3 lg:w-64 lg:shrink-0 lg:flex-col lg:items-stretch lg:justify-start lg:gap-6 lg:px-5 lg:py-6">
        <Logo />
        <nav aria-label="Main" className="flex flex-wrap gap-1 lg:flex-col">
          {visibleNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `block rounded-lg px-3 py-2 text-sm text-surface transition-colors focus-visible:outline-2 focus-visible:outline-surface ${
                  isActive ? "bg-primary-600 font-semibold" : "hover:bg-primary-600/80"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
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
