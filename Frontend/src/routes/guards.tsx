import { Navigate, Outlet, useLocation } from "react-router-dom";

import { Button } from "../components/ui/Button";
import { useAuth } from "../context/auth";

function SessionCheck() {
  const { status, retry } = useAuth();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-4">
      {status === "loading" ? (
        <p role="status" className="text-muted">
          Loading DeskOps...
        </p>
      ) : (
        <>
          <p role="alert" className="text-danger">
            We could not reach the DeskOps server.
          </p>
          <Button onClick={retry}>Try again</Button>
        </>
      )}
    </main>
  );
}

/** Sends signed-out visitors to the login page. The API enforces real access. */
export function RequireAuth() {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status !== "ready") return <SessionCheck />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return <Outlet />;
}

/** Sends people who are already signed in away from the login page. */
export function RequireGuest() {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status !== "ready") return <SessionCheck />;
  if (user) return <Navigate to={location.state?.from ?? "/tickets"} replace />;

  return <Outlet />;
}
