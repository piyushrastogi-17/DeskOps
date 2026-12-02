import { Outlet } from "react-router-dom";

import checkCircle from "../assets/check-circle.svg";
import { Logo } from "../components/ui/Logo";

const features = [
  "Each company sees only its own buildings and tickets",
  "A strict ticket lifecycle with a full, unchangeable history",
  "The right technician assigned, even under heavy load",
];

export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-surface lg:flex-row">
      <header className="flex flex-col gap-3 bg-primary-700 px-6 pt-14 pb-6 lg:hidden">
        <Logo />
        <p className="leading-[1.4] text-primary-100">
          Every repair request, from reported to resolved.
        </p>
      </header>

      <aside className="hidden w-[560px] shrink-0 flex-col justify-between gap-10 bg-primary-700 p-14 lg:flex">
        <Logo />
        <div className="flex flex-col gap-6 leading-[1.4]">
          <p className="text-5xl leading-[1.2] font-bold tracking-[-0.02em] text-surface">
            Every repair request, from reported to resolved.
          </p>
          <p className="text-primary-100">
            DeskOps gives facilities teams one place to log, assign and close maintenance
            tickets across every building.
          </p>
          <ul className="flex flex-col gap-3.5">
            {features.map((feature) => (
              <li key={feature} className="flex items-center gap-3 text-surface">
                <img src={checkCircle} alt="" className="shrink-0" />
                {feature}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-1 rounded-xl bg-primary-600 p-5 text-sm leading-[1.4]">
          <p className="font-semibold text-surface">Haldora Suites</p>
          <p className="text-primary-100">4 buildings · about 620 apartments (sample data)</p>
        </div>
      </aside>

      <main className="flex flex-1 justify-center px-6 pt-8 pb-10 lg:items-center lg:py-8">
        <div className="w-full lg:max-w-[400px]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
