// A hash router: /dashboard/#/watch works on any static host, and each sidebar item is its own URL.
import { useSyncExternalStore } from "react";

function subscribe(fn: () => void) {
  window.addEventListener("hashchange", fn);
  return () => window.removeEventListener("hashchange", fn);
}
const snapshot = () => window.location.hash.replace(/^#/, "") || "/";

export interface Route {
  path: string;
  segments: string[];
  query: URLSearchParams;
}

export function useRoute(): Route {
  const raw = useSyncExternalStore(subscribe, snapshot);
  const [p, q = ""] = raw.split("?");
  const path = p!.startsWith("/") ? p! : `/${p}`;
  return { path, segments: path.split("/").filter(Boolean), query: new URLSearchParams(q) };
}

export function go(to: string) {
  window.location.hash = to.startsWith("/") ? to : `/${to}`;
  window.scrollTo({ top: 0 });
}

export const href = (to: string) => `#${to.startsWith("/") ? to : `/${to}`}`;
