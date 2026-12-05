import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  createTicket,
  getCurrentUser,
  getTicket,
  getTickets,
  login,
  logout,
  refreshSession,
  setAccessToken,
  type Ticket,
  type User,
} from "./services/api";
function App() {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [loginError, setLoginError] = useState("");
  const [ticketError, setTicketError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        await refreshSession();
        const response = await getCurrentUser();
        if (active) {
          setUser(response.data.user);
        }
      } catch {
        setAccessToken(null);
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);
  const ticketsQuery = useQuery({
    queryKey: ["tickets"],
    queryFn: getTickets,
    enabled: Boolean(user),
  });
  const detailQuery = useQuery({
    queryKey: ["ticket", selectedTicketId],
    queryFn: () => getTicket(selectedTicketId!),
    enabled: Boolean(user && selectedTicketId),
  });
  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");
    setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await login({
        organizationId: String(form.get("organizationId")).trim(),
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
      });
      setAccessToken(response.data.accessToken);
      setUser(response.data.user);
      setSelectedTicketId(null);
    } catch (error) {
      setLoginError(
        error instanceof ApiError ? error.message : "Unable to sign in. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function handleCreateTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTicketError("");
    setBusy(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const response = await createTicket({
        title: String(form.get("title")).trim(),
        description: String(form.get("description")).trim(),
        priority: String(form.get("priority")) as Ticket["priority"],
      });
      await queryClient.invalidateQueries({ queryKey: ["tickets"] });
      setSelectedTicketId(response.data.id);
      formElement.reset();
    } catch (error) {
      setTicketError(
        error instanceof ApiError ? error.message : "Unable to create the ticket.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function handleLogout() {
    await logout();
    queryClient.clear();
    setUser(null);
    setSelectedTicketId(null);
  }
  if (checkingSession) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p className="text-muted">Restoring your session...</p>
      </main>
    );
  }
  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 py-10">
        <section className="w-full max-w-md rounded-2xl bg-surface p-8 shadow-sm">
          <h1 className="text-3xl font-bold">DeskOps</h1>
          <p className="mt-2 text-muted">Facilities Management Service Desk</p>
          <h2 className="mt-8 text-xl font-semibold">Sign in</h2>
          <form className="mt-5 space-y-4" onSubmit={handleLogin}>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="organizationId">
                Organization ID
              </label>
              <input
                id="organizationId"
                name="organizationId"
                type="text"
                required
                className="w-full rounded-lg border border-border bg-surface px-3 py-2"
                placeholder="Your organization UUID"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="username"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                required
                autoComplete="current-password"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2"
                placeholder="Enter your password"
              />
            </div>
            {loginError && (
              <p role="alert" className="text-sm text-danger">{loginError}</p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-primary-600 px-4 py-3 font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
            >
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </section>
      </main>
    );
  }
  return (
    <main className="min-h-screen">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <div>
            <h1 className="text-2xl font-bold">DeskOps</h1>
            <p className="text-sm text-muted">Facilities Management Service Desk</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-sm font-semibold">{user.name}</p>
              <p className="text-xs text-muted">{user.role.replaceAll("_", " ")}</p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-canvas"
            >
              Log out
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 lg:grid-cols-[1fr_360px]">
        <section>
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-xl font-semibold">Tickets</h2>
            <button
              type="button"
              onClick={() => setSelectedTicketId(null)}
              className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-canvas"
            >
              New ticket
            </button>
          </div>
          {ticketsQuery.isPending && <p className="text-muted">Loading tickets...</p>}
          {ticketsQuery.isError && (
            <p role="alert" className="text-danger">Unable to load tickets.</p>
          )}
          {ticketsQuery.data?.data.length === 0 && (
            <p className="rounded-xl bg-surface p-6 text-muted">
              No tickets yet. Create your first maintenance request.
            </p>
          )}
          <div className="space-y-3">
            {ticketsQuery.data?.data.map((ticket) => (
              <button
                key={ticket.id}
                type="button"
                onClick={() => setSelectedTicketId(ticket.id)}
                className={`block w-full rounded-xl border bg-surface p-4 text-left shadow-sm hover:border-primary-500 ${
                  selectedTicketId === ticket.id ? "border-primary-600" : "border-border"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">{ticket.title}</h3>
                  <span className="rounded-full bg-primary-50 px-3 py-1 text-xs font-medium text-primary-700">
                    {ticket.status.replaceAll("_", " ")}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-muted">{ticket.description}</p>
                <p className="mt-3 text-xs text-muted">
                  Priority: {ticket.priority} ï¿½ {ticket.id}
                </p>
              </button>
            ))}
          </div>
        </section>
        <aside className="h-fit rounded-xl bg-surface p-5 shadow-sm">
          {selectedTicketId ? (
            <>
              <h2 className="text-lg font-semibold">Ticket details</h2>
              {detailQuery.isPending && (
                <p className="mt-3 text-muted">Loading ticket details...</p>
              )}
              {detailQuery.isError && (
                <p role="alert" className="mt-3 text-danger">
                  Unable to load this ticket.
                </p>
              )}
              {detailQuery.data && (
                <div className="mt-4 space-y-4">
                  <div>
                    <h3 className="font-semibold">{detailQuery.data.data.title}</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-muted">
                      {detailQuery.data.data.description}
                    </p>
                  </div>
                  <p className="text-sm">
                    <strong>Status:</strong> {detailQuery.data.data.status}
                  </p>
                  <p className="text-sm">
                    <strong>Priority:</strong> {detailQuery.data.data.priority}
                  </p>
                  <div>
                    <h3 className="font-semibold">Activity history</h3>
                    {detailQuery.data.data.events.length === 0 ? (
                      <p className="mt-2 text-sm text-muted">No activity recorded.</p>
                    ) : (
                      <ul className="mt-2 space-y-3">
                        {detailQuery.data.data.events.map((event) => (
                          <li key={event.id} className="border-l-2 border-primary-500 pl-3">
                            <p className="text-sm font-medium">
                              {event.eventType.replaceAll("_", " ")}
                            </p>
                            <p className="text-xs text-muted">
                              {new Date(event.createdAt).toLocaleString()}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTicketId(null)}
                    className="text-sm font-medium text-primary-700 hover:underline"
                  >
                    Create another ticket
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold">Create a ticket</h2>
              <p className="mt-1 text-sm text-muted">
                Describe the maintenance issue you need help with.
              </p>
              <form className="mt-4 space-y-4" onSubmit={handleCreateTicket}>
                <div>
                  <label className="mb-1 block text-sm font-medium" htmlFor="title">
                    Title
                  </label>
                  <input
                    id="title"
                    name="title"
                    required
                    minLength={3}
                    maxLength={150}
                    className="w-full rounded-lg border border-border px-3 py-2"
                    placeholder="e.g. Water leakage in kitchen"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium" htmlFor="description">
                    Description
                  </label>
                  <textarea
                    id="description"
                    name="description"
                    required
                    maxLength={5000}
                    rows={5}
                    className="w-full rounded-lg border border-border px-3 py-2"
                    placeholder="Describe the issue..."
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium" htmlFor="priority">
                    Priority
                  </label>
                  <select
                    id="priority"
                    name="priority"
                    defaultValue="MEDIUM"
                    className="w-full rounded-lg border border-border bg-surface px-3 py-2"
                  >
                    <option value="LOW">Low</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </div>
                {ticketError && (
                  <p role="alert" className="text-sm text-danger">{ticketError}</p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-primary-600 px-4 py-3 font-semibold text-white hover:bg-primary-700 disabled:opacity-60"
                >
                  {busy ? "Creating..." : "Create ticket"}
                </button>
              </form>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}
export default App;
