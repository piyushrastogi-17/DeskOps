import { useQuery } from "@tanstack/react-query";
import { Route, Routes } from "react-router-dom";

import { getHealth } from "./services/api";

function StatusPage() {
  const health = useQuery({ queryKey: ["health"], queryFn: getHealth });

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4">
      <h1 className="text-4xl font-bold">DeskOps</h1>
      <p className="mt-2 text-muted">Facilities Management Service Desk</p>

      <section className="mt-6 w-full max-w-xs rounded-xl bg-surface p-6 text-center shadow-sm">
        <h2 className="text-lg font-semibold">Backend Connection</h2>
        {health.isPending && <p className="mt-2 text-muted">Connecting to backend...</p>}
        {health.isError && (
          <p className="mt-2 text-danger">Unable to connect to the backend.</p>
        )}
        {health.isSuccess && <p className="mt-2 text-success">{health.data.message}</p>}
      </section>
    </main>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<StatusPage />} />
    </Routes>
  );
}

export default App;
