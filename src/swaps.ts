// Swaps on one token, as CoinMarketCap's /v1/dex/tokens/transactions returns them,
// turned into one row per trade from the token's side: who, buy or sell, how many
// tokens, for how many dollars, in which block.
import type { Cmc } from "./cmc.js";
import { sameAddress } from "./env.js";

export interface Swap {
  /** Unique within a token: tx hash + log index. */
  id: string;
  ts: number;
  tx: string;
  block: number | null;
  maker: string;
  side: "buy" | "sell";
  /** Token amount moved. */
  amount: number;
  /** Trade value in USD. */
  usd: number;
  /** USD per token at this trade. */
  price: number;
  exchange: string;
  pool: string;
  /** CoinMarketCap excludes some swaps from its price aggregates (e.g. outliers). */
  excluded: boolean;
}

type Raw = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);
const str = (v: unknown) => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));

/**
 * One raw swap, from the token's side, as either the REST list or the WebSocket
 * pushes it. The token can be either leg of the pair. Direction comes from the
 * token leg's position flag when present (REST: open/add = bought, close/reduce =
 * sold); otherwise from the pair's buy/sell flag, which describes the target leg
 * (`tii`, or the leg that is not the quote `qi`) and is flipped for the other leg.
 */
export function normalize(raw: Raw, token: string): Swap | null {
  const leg = sameAddress(str(raw.t0a), token) ? 0 : sameAddress(str(raw.t1a), token) ? 1 : null;
  if (leg === null) return null;
  const pt = str(raw[`t${leg}pt`]);
  let side: "buy" | "sell" | null = pt === "open" || pt === "add" ? "buy" : pt === "close" || pt === "reduce" ? "sell" : null;
  if (!side) {
    const tp = str(raw.tp);
    if (tp !== "buy" && tp !== "sell") return null;
    const tii = num(raw.tii);
    const qi = num(raw.qi);
    const target = Number.isFinite(tii) ? tii : Number.isFinite(qi) ? 1 - qi : 0;
    side = leg === target ? tp : tp === "buy" ? "sell" : "buy";
  }
  const amount = Math.abs(num(raw[`a${leg}`]));
  const price = num(raw[`t${leg}pu`]);
  const usd = Math.abs(num(raw.v ?? raw.vu));
  const ts = num(raw.ts);
  const maker = str(raw.ma);
  if (!maker || !Number.isFinite(ts) || !Number.isFinite(amount)) return null;
  const block = num(raw.h ?? raw.bh);
  return {
    id: `${str(raw.tx)}:${str(raw.lgid || raw.iix)}`,
    ts,
    tx: str(raw.tx),
    block: Number.isFinite(block) ? block : null,
    maker,
    side,
    amount,
    usd: Number.isFinite(usd) ? usd : Number.isFinite(price) ? amount * price : 0,
    price: Number.isFinite(price) ? price : amount > 0 && Number.isFinite(usd) ? usd / amount : 0,
    exchange: str(raw.en),
    pool: str(raw.f),
    excluded: raw.ex === true,
  };
}

export interface SwapQuery {
  platform: string;
  token: string;
  /** Epoch ms, inclusive. */
  start?: number;
  end?: number;
  /** One maker, or several. CoinMarketCap takes a comma-separated list. */
  makers?: string[];
  /** Pages of 100 to read at most. Each page costs one credit. */
  maxPages?: number;
}

export interface SwapPage {
  swaps: Swap[];
  /** True when the page limit stopped the read before the window ended. */
  truncated: boolean;
  pages: number;
}

/** CoinMarketCap keeps about a week of swaps. */
const WEEK_MS = 7 * 86_400_000;

/** Reads every swap in the window, oldest first, following CoinMarketCap's own cursor. */
export async function fetchSwaps(cmc: Cmc, q: SwapQuery): Promise<SwapPage> {
  if (cmc.keyless && (q.start !== undefined || q.end !== undefined)) return walkSwaps(cmc, q);
  const maxPages = q.maxPages ?? 40;
  const out = new Map<string, Swap>();
  let cursor: string | undefined;
  let pages = 0;
  for (; pages < maxPages; pages++) {
    const data = (await cmc.get("/v1/dex/tokens/transactions", {
      platform: q.platform,
      address: q.token,
      limit: 100,
      sortType: "asc",
      startTime: q.start,
      endTime: q.end,
      maker: q.makers?.length ? q.makers.join(",") : undefined,
      lastId: cursor,
    })) as { swaps?: Raw[]; lastId?: string } | null;
    const rows = data?.swaps ?? [];
    for (const r of rows) {
      const s = normalize(r, q.token);
      if (s) out.set(s.id, s);
    }
    cursor = data?.lastId;
    if (rows.length < 100 || !cursor) return { swaps: [...out.values()].sort((a, b) => a.ts - b.ts), truncated: false, pages: pages + 1 };
  }
  return { swaps: [...out.values()].sort((a, b) => a.ts - b.ts), truncated: true, pages };
}

/**
 * The keyless surface refuses startTime and endTime ("historical data access", 1013) but
 * pages with the cursor in either order. So walk from whichever end of the readable week is
 * nearer the window, and keep only the swaps inside it.
 */
async function walkSwaps(cmc: Cmc, q: SwapQuery, now = Date.now()): Promise<SwapPage> {
  const start = q.start ?? now - WEEK_MS;
  const end = q.end ?? now;
  const asc = start - (now - WEEK_MS) <= now - end;
  // Walking to the window costs pages a dated query would not, so allow for them.
  const maxPages = (q.maxPages ?? 40) * 3;
  const out = new Map<string, Swap>();
  let cursor: string | undefined;
  for (let pages = 0; pages < maxPages; pages++) {
    const data = (await cmc.get("/v1/dex/tokens/transactions", {
      platform: q.platform,
      address: q.token,
      limit: 100,
      sortType: asc ? "asc" : "desc",
      maker: q.makers?.length ? q.makers.join(",") : undefined,
      lastId: cursor,
    })) as { swaps?: Raw[]; lastId?: string } | null;
    const rows = data?.swaps ?? [];
    let past = false;
    for (const r of rows) {
      const s = normalize(r, q.token);
      if (!s) continue;
      if (s.ts >= start && s.ts <= end) out.set(s.id, s);
      if (asc ? s.ts > end : s.ts < start) past = true;
    }
    cursor = data?.lastId;
    if (past || rows.length < 100 || !cursor) return { swaps: [...out.values()].sort((a, b) => a.ts - b.ts), truncated: false, pages: pages + 1 };
  }
  return { swaps: [...out.values()].sort((a, b) => a.ts - b.ts), truncated: true, pages: maxPages };
}
