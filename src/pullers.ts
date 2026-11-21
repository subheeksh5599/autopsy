// Wallets Autopsy has seen empty a pool. The census seeds the list (data/pullers.json,
// committed, every row with its on-chain transaction); live autopsies add what they find
// to .autopsy/pullers.jsonl. A coin whose creator is on the list says so up front.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR, ROOT } from "./env.js";

/** EVM addresses compare without case; Solana addresses are case-sensitive. */
const norm = (a: string) => (a.startsWith("0x") ? a.toLowerCase() : a);

export interface PastPull {
  platform: string;
  /** The wallet that removed the liquidity: on every census row, the coin's creator. */
  wallet: string;
  token: string;
  symbol: string;
  /** Liquidity it took out, in USD. */
  usd: number;
  /** What it had put in before; the difference was buyers' money. */
  addedUsd: number;
  /** When the first removal happened. */
  ts: number;
  /** Minutes from the coin's first trade to that removal. */
  minutesAfterLaunch: number | null;
  tx: string;
  /** Where Autopsy saw it. */
  source: "census" | "autopsy";
}

export const PULLERS_FILE = path.join(ROOT, "data", "pullers.json");
const LEARNED_FILE = path.join(DATA_DIR, "pullers.jsonl");

const key = (platform: string, wallet: string) => `${platform}:${norm(wallet)}`;

function read(): PastPull[] {
  const rows: PastPull[] = existsSync(PULLERS_FILE) ? (JSON.parse(readFileSync(PULLERS_FILE, "utf8")) as { pulls: PastPull[] }).pulls : [];
  if (existsSync(LEARNED_FILE)) {
    for (const line of readFileSync(LEARNED_FILE, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        rows.push(JSON.parse(line) as PastPull);
      } catch {
        // A torn last line is skipped.
      }
    }
  }
  return rows;
}

/** Every pull on record by this wallet, oldest first, one row per coin. */
export function pastPulls(platform: string, wallet: string | null | undefined, rows = read()): PastPull[] {
  if (!wallet) return [];
  const k = key(platform, wallet);
  const byToken = new Map<string, PastPull>();
  for (const r of rows) if (key(r.platform, r.wallet) === k && !byToken.has(norm(r.token))) byToken.set(norm(r.token), r);
  return [...byToken.values()].sort((a, b) => a.ts - b.ts);
}

/** Remembers a pull a live autopsy found, so the next coin by the same wallet is flagged. */
export function learnPull(p: Omit<PastPull, "source">): void {
  if (pastPulls(p.platform, p.wallet).some((x) => norm(x.token) === norm(p.token))) return;
  mkdirSync(path.dirname(LEARNED_FILE), { recursive: true });
  appendFileSync(LEARNED_FILE, JSON.stringify({ ...p, source: "autopsy" }) + "\n");
}
