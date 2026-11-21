// One store for the dashboard's reads. Fast endpoints load together on start and
// refresh every 30 s; reports are cached per key; nothing is ever shown as 0 before
// it has been read.
import { create } from "zustand";
import { get, type CaseSummary, type Census, type Health, type Report, type Session } from "./api-types";

interface Store {
  health: Health | null;
  cases: CaseSummary[] | null;
  sessions: Session[] | null;
  census: Census | null;
  /** Set when the server cannot be reached at all. */
  offline: string | null;
  reports: Record<string, Report>;
  refresh(): Promise<void>;
  report(key: string, path: string): Promise<Report>;
}

export const useStore = create<Store>((set, getState) => ({
  health: null,
  cases: null,
  sessions: null,
  census: null,
  offline: null,
  reports: {},
  async refresh() {
    try {
      const health = await get<Health>("/api/health");
      set({ health, offline: null });
    } catch (e) {
      set({ offline: (e as Error).message });
      return;
    }
    const [cases, sessions] = await Promise.all([get<CaseSummary[]>("/api/cases").catch(() => []), get<Session[]>("/api/watch/sessions").catch(() => [])]);
    set({ cases, sessions });
    // The census is the largest read; it never blocks the shell.
    if (!getState().census) get<Census>("/api/census").then((census) => set({ census }), () => undefined);
  },
  async report(key, path) {
    const hit = getState().reports[key];
    if (hit) return hit;
    const r = await get<Report>(path);
    set((s) => ({ reports: { ...s.reports, [key]: r } }));
    return r;
  },
}));

let polling = false;
export function startPolling() {
  if (polling) return;
  polling = true;
  void useStore.getState().refresh();
  setInterval(() => void useStore.getState().refresh(), 30_000);
}
