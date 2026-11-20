import { useEffect, useState, type ReactNode } from "react";
import { get, type Health } from "./api";
import { AutopsyPage } from "./pages/AutopsyPage";
import { WatchPage } from "./pages/WatchPage";
import { CensusPage } from "./pages/CensusPage";

/** Client-side navigation: every section has its own URL. */
export function navigate(to: string) {
  if (to === location.pathname + location.search) return;
  history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo({ top: 0 });
}

export function A({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a
      href={href}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}

function usePath() {
  const [path, setPath] = useState(location.pathname + location.search);
  useEffect(() => {
    const on = () => setPath(location.pathname + location.search);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

const NAV = [
  { href: "/", label: "Autopsy" },
  { href: "/watch", label: "Watch" },
  { href: "/census", label: "Census" },
];

export function App() {
  const path = usePath();
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    get<Health>("/api/health").then(setHealth, () => setHealth(null));
  }, []);
  const route = path.split("?")[0]!;
  const page = route.startsWith("/watch") ? <WatchPage health={health} /> : route.startsWith("/census") ? <CensusPage /> : <AutopsyPage health={health} />;
  return (
    <div className="grain min-h-screen">
      <header className="border-b border-line">
        <div className="shell flex h-16 items-center justify-between">
          <A href="/" className="display text-[26px] tracking-tight">
            Autopsy
          </A>
          <nav className="flex items-center gap-1">
            {NAV.map((n) => {
              const active = n.href === "/" ? route === "/" || route.startsWith("/case") : route.startsWith(n.href);
              return (
                <A key={n.href} href={n.href} className={`rounded-full px-4 py-2 text-[12px] uppercase tracking-[0.1em] transition-colors ${active ? "bg-ink text-volt" : "text-ink-2 hover:bg-paper"}`}>
                  {n.label}
                </A>
              );
            })}
          </nav>
        </div>
      </header>
      <main>{page}</main>
      <footer className="mt-24 border-t border-line">
        <div className="shell flex flex-wrap items-center justify-between gap-3 py-8 text-[12px] text-ink-3">
          <span>Every number on this site comes from CoinMarketCap's on-chain data and links to the transaction behind it.</span>
          <span className="flex items-center gap-2">
            <span className={`inline-block h-2 w-2 rounded-full ${health?.mode === "live" ? "bg-calm" : "bg-ink-3"}`} />
            {health ? (health.mode === "live" ? "Live CoinMarketCap data" : "Recorded cases only (server has no key)") : "Connecting"}
          </span>
        </div>
      </footer>
    </div>
  );
}
