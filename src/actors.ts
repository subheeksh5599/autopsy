// What each wallet did in a set of swaps: how much it bought and sold, at what
// average price, and what it made. Profit uses average cost: each sale is charged
// the average price of the tokens bought before it.
import type { Swap } from "./swaps.js";

export interface WalletStats {
  wallet: string;
  buys: number;
  sells: number;
  boughtUsd: number;
  soldUsd: number;
  boughtTokens: number;
  soldTokens: number;
  /** Average USD paid per token bought. */
  avgBuy: number | null;
  /** Average USD received per token sold. */
  avgSell: number | null;
  /** Sale proceeds minus the average cost of the tokens sold. */
  realized: number;
  firstTs: number;
  lastTs: number;
  firstBuyTs: number | null;
  /**
   * True when the wallet sold more tokens than these swaps show it buying: it bought
   * before the window (or received tokens), so its cost, and its profit, are partial.
   */
  partial: boolean;
}

export function walletStats(swaps: Swap[]): Map<string, WalletStats> {
  const out = new Map<string, WalletStats>();
  const holding = new Map<string, { tokens: number; cost: number }>();
  for (const s of [...swaps].sort((a, b) => a.ts - b.ts)) {
    const w =
      out.get(s.maker) ??
      ({ wallet: s.maker, buys: 0, sells: 0, boughtUsd: 0, soldUsd: 0, boughtTokens: 0, soldTokens: 0, avgBuy: null, avgSell: null, realized: 0, firstTs: s.ts, lastTs: s.ts, firstBuyTs: null, partial: false } satisfies WalletStats);
    const h = holding.get(s.maker) ?? { tokens: 0, cost: 0 };
    w.lastTs = s.ts;
    if (s.side === "buy") {
      w.buys++;
      w.boughtUsd += s.usd;
      w.boughtTokens += s.amount;
      w.firstBuyTs ??= s.ts;
      h.tokens += s.amount;
      h.cost += s.usd;
    } else {
      w.sells++;
      w.soldUsd += s.usd;
      w.soldTokens += s.amount;
      const covered = Math.min(s.amount, h.tokens);
      const avg = h.tokens > 0 ? h.cost / h.tokens : 0;
      if (covered < s.amount * 0.999) w.partial = true;
      // Only the tokens whose cost is known count towards profit.
      w.realized += (s.usd * covered) / (s.amount || 1) - avg * covered;
      h.cost -= avg * covered;
      h.tokens -= covered;
    }
    w.avgBuy = w.boughtTokens > 0 ? w.boughtUsd / w.boughtTokens : null;
    w.avgSell = w.soldTokens > 0 ? w.soldUsd / w.soldTokens : null;
    out.set(s.maker, w);
    holding.set(s.maker, h);
  }
  return out;
}

/** Sums several wallets into one, as a group. */
export function sumStats(ws: WalletStats[]): Omit<WalletStats, "wallet" | "firstBuyTs"> & { wallets: number } {
  const t = ws.reduce(
    (a, w) => ({
      buys: a.buys + w.buys,
      sells: a.sells + w.sells,
      boughtUsd: a.boughtUsd + w.boughtUsd,
      soldUsd: a.soldUsd + w.soldUsd,
      boughtTokens: a.boughtTokens + w.boughtTokens,
      soldTokens: a.soldTokens + w.soldTokens,
      realized: a.realized + w.realized,
      firstTs: Math.min(a.firstTs, w.firstTs),
      lastTs: Math.max(a.lastTs, w.lastTs),
      partial: a.partial || w.partial,
    }),
    { buys: 0, sells: 0, boughtUsd: 0, soldUsd: 0, boughtTokens: 0, soldTokens: 0, realized: 0, firstTs: Infinity, lastTs: 0, partial: false },
  );
  return { ...t, wallets: ws.length, avgBuy: t.boughtTokens > 0 ? t.boughtUsd / t.boughtTokens : null, avgSell: t.soldTokens > 0 ? t.soldUsd / t.soldTokens : null };
}
