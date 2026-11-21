// Facts about a token and its holders, from CoinMarketCap, plus the holder facts the
// watcher recorded earlier. CoinMarketCap drops a wallet's funding source once the
// wallet sells out, so what the watcher saved while the wallet still held is often
// the only record left of who funded it.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Cmc } from "./cmc.js";
import type { HolderFacts } from "./cluster.js";
import { DATA_DIR, ROOT } from "./env.js";

export interface TokenInfo {
  address: string;
  name: string;
  symbol: string;
  creator: string | null;
  /** First trade, epoch ms. */
  firstTradeAt: number | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  logo: string | null;
}

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export async function tokenInfo(cmc: Cmc, platform: string, address: string): Promise<TokenInfo> {
  const d = ((await cmc.get("/v1/dex/token", { platform, address })) ?? {}) as Record<string, unknown>;
  const fpt = num(d.fpt);
  return {
    address,
    name: str(d.n) ?? "",
    symbol: str(d.sym) ?? "",
    creator: str(d.crt),
    firstTradeAt: fpt !== null ? (fpt < 1e12 ? fpt * 1000 : fpt) : null,
    priceUsd: num(d.p),
    liquidityUsd: num(d.liqUsd),
    marketCapUsd: num(d.mcap),
    logo: str(d.lg),
  };
}

export interface HolderRow extends HolderFacts {
  wallet: string;
  balance: number | null;
  percent: number | null;
}

function parseTags(v: unknown): string[] {
  if (typeof v !== "string" || !v) return [];
  try {
    return Object.keys(JSON.parse(v) as Record<string, unknown>).filter((t) => t !== "tag_smart_contract");
  } catch {
    return [];
  }
}

function toRow(h: Record<string, unknown>): HolderRow | null {
  const wallet = str(h.walletAddress);
  if (!wallet) return null;
  const ft = num(h.fundingTime);
  return { wallet, fundingSource: str(h.fundingSource), fundingTime: ft !== null ? ft * 1000 : null, tags: parseTags(h.tags), balance: num(h.balance), percent: num(h.percent) };
}

/** The top 100 holders, with funding source and CoinMarketCap's tags. */
export async function topHolders(cmc: Cmc, platform: string, token: string): Promise<HolderRow[]> {
  const d = (await cmc.post("/v1/dex/holders/list", { tokenAddress: token, platform, tag: "tag_all" })) as { holders?: Record<string, unknown>[] } | null;
  return (d?.holders ?? []).map(toRow).filter((r): r is HolderRow => r !== null);
}

/** One wallet's holder record. CoinMarketCap returns nothing for a wallet that has sold out. */
export async function holderDetail(cmc: Cmc, platform: string, token: string, wallet: string): Promise<HolderRow | null> {
  const d = (await cmc.post("/v1/dex/holders/detail", { tokenAddress: token, walletAddress: wallet, platform, tag: "tag_all" })) as Record<string, unknown> | null;
  if (!d || !str(d.walletAddress)) return null;
  return toRow(d);
}

// --- what the watcher saw -------------------------------------------------

const factsFile = (platform: string, token: string, dir = DATA_DIR) => path.join(dir, "holders", platform, `${token}.jsonl`);

/** Appends holder facts seen now, so they outlive the wallet's exit. */
export function saveFacts(platform: string, token: string, rows: HolderRow[], seenAt = Date.now(), dir = DATA_DIR): void {
  const file = factsFile(platform, token, dir);
  mkdirSync(path.dirname(file), { recursive: true });
  const lines = rows.filter((r) => r.fundingSource || r.tags.length).map((r) => JSON.stringify({ ...r, seenAt }));
  if (lines.length) appendFileSync(file, lines.join("\n") + "\n");
}

/** Every holder fact ever recorded for this token, newest per wallet. */
export function savedFacts(platform: string, token: string, dir = DATA_DIR): Map<string, HolderFacts & { seenAt: number }> {
  const out = new Map<string, HolderFacts & { seenAt: number }>();
  const file = factsFile(platform, token, dir);
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as HolderRow & { seenAt: number };
      const prev = out.get(r.wallet);
      out.set(r.wallet, { fundingSource: r.fundingSource ?? prev?.fundingSource ?? null, fundingTime: r.fundingTime ?? prev?.fundingTime ?? null, tags: [...new Set([...(prev?.tags ?? []), ...r.tags])], seenAt: r.seenAt });
    } catch {
      // A torn last line from a crash is skipped; earlier lines stand.
    }
  }
  return out;
}

// --- exchange wallets -----------------------------------------------------

/** The largest exchanges by CoinMarketCap id. Their wallets fund strangers, so they never link anyone. */
export const EXCHANGE_IDS = [270, 89, 294, 521, 24, 311, 302, 513, 544, 102];
const EXCHANGE_FILE = path.join(DATA_DIR, "exchange-wallets.json");
/** A committed copy of the exchange wallets, for runs with no key. */
export const EXCHANGE_SNAPSHOT = path.join(ROOT, "data", "exchange-wallets.json");
const DAY = 86_400_000;

/** Exchange wallet addresses from CoinMarketCap's proof-of-reserves endpoint, cached for a day. */
export async function exchangeWallets(cmc: Cmc, now = Date.now()): Promise<Set<string>> {
  // The exchange endpoint needs a key; without one, the committed snapshot of the same answer stands in.
  if (cmc.keyless && cmc.cacheDir === null) return new Set((JSON.parse(readFileSync(EXCHANGE_SNAPSHOT, "utf8")) as { wallets: string[] }).wallets);
  // Recording and replay always go through the API so the recording holds every answer.
  const cached = cmc.cacheDir === null;
  if (cached && existsSync(EXCHANGE_FILE)) {
    const c = JSON.parse(readFileSync(EXCHANGE_FILE, "utf8")) as { at: number; wallets: string[] };
    if (now - c.at < DAY) return new Set(c.wallets);
  }
  const wallets = new Set<string>();
  for (const id of EXCHANGE_IDS) {
    try {
      const rows = (await cmc.get("/v1/exchange/assets", { id })) as { wallet_address?: string }[] | null;
      for (const r of rows ?? []) if (r.wallet_address) wallets.add(r.wallet_address.toLowerCase());
    } catch {
      // One exchange missing from the list only weakens the filter; it does not stop the analysis.
    }
  }
  if (!cached) return wallets;
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(EXCHANGE_FILE, JSON.stringify({ at: now, wallets: [...wallets] }));
  return wallets;
}

// --- pool liquidity ---------------------------------------------------------

export interface LiquidityChange {
  ts: number;
  side: "add" | "remove";
  /** The wallet that added or removed. */
  wallet: string;
  /** USD value moved; positive for both sides. */
  usd: number;
  exchange: string;
  pool: string;
  tx: string;
  block: number | null;
}

/** Liquidity added to and removed from the coin's pools, newest first. */
export async function liquidityChanges(cmc: Cmc, platform: string, token: string): Promise<LiquidityChange[]> {
  return (await liquidityList(cmc, platform, token)).changes;
}

/** Every liquidity change on the coin's pools (newest first), plus what all its pools hold now. One call. */
export async function liquidityList(cmc: Cmc, platform: string, token: string): Promise<{ changes: LiquidityChange[]; totalUsd: number | null; truncated: boolean }> {
  const d = (await cmc.get("/v1/dex/liquidity-change/list", { platform, address: token, limit: LIQUIDITY_LIMIT })) as { lcs?: Record<string, unknown>[]; tlu?: unknown } | null;
  const rows = d?.lcs ?? [];
  return { changes: parseLiquidity(rows), totalUsd: num(d?.tlu), truncated: rows.length >= LIQUIDITY_LIMIT };
}

/** The most rows the liquidity list returns in one call. */
export const LIQUIDITY_LIMIT = 100;

function parseLiquidity(rows: Record<string, unknown>[]): LiquidityChange[] {
  return rows
    .map((x) => {
      const tp = str(x.tp);
      const wallet = str(x.m);
      const ts = num(x.ts);
      if ((tp !== "add" && tp !== "remove") || !wallet || ts === null) return null;
      return { ts, side: tp, wallet, usd: Math.abs(num(x.tu) ?? 0), exchange: str(x.en) ?? "", pool: str(x.f) ?? "", tx: str(x.txn) ?? "", block: num(x.h) } satisfies LiquidityChange;
    })
    .filter((x): x is LiquidityChange => x !== null);
}
