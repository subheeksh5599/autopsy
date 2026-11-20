// Finds real losing trades to examine: busy coins from CoinMarketCap's new-token list
// whose price has since fallen hard, and the wallets that paid real money near the top.
// The top is read from CoinMarketCap's 5-minute candles, not single swaps, so one
// outlier trade cannot fake a crash.
//
//   npx tsx scripts/find-cases.ts [solana|bsc|base] [coins=25] [minFall=0.7]
import { Cmc } from "../src/cmc.js";
import { CHAINS, loadEnv, modeFromArgs } from "../src/env.js";
import { walletStats } from "../src/actors.js";
import { fetchSwaps } from "../src/swaps.js";
import { tokenInfo } from "../src/sources.js";

loadEnv();
const { mode, rest } = modeFromArgs(process.argv.slice(2));
const chain = CHAINS[rest[0] ?? "solana"]!;
const limit = Number(rest[1] ?? 25);
const minFall = Number(rest[2] ?? 0.7);
const minCandles = Number(rest[3] ?? 6);
const cmc = new Cmc({ key: process.env.CMC_API_KEY, mode });
const now = Date.now();

const data = (await cmc.post("/v1/dex/new/list", { platformIds: String(chain.platformId), interval: "24h", pageSize: 50, sortBy: "v24h", sortType: "desc" })) as unknown;
const rows = (Array.isArray(data) ? data : Object.values((data ?? {}) as object).find(Array.isArray) ?? []) as Record<string, unknown>[];

type Candle = { t: number; h: number; c: number; v: number };
async function candles(token: string, from: number): Promise<Candle[]> {
  // A from/to range is refused on the Startup plan (code 1014); a bare limit returns the most recent candles.
  const d = (await cmc.get("/v1/k-line/candles", { platform: chain.platform, address: token, interval: "15min", unit: "usd", pm: "p", limit: 500 })) as unknown;
  const list = (Array.isArray(d) ? d : Object.values((d ?? {}) as object).find(Array.isArray) ?? []) as unknown[];
  return list
    .map((x) => (Array.isArray(x) ? { t: Number(x[5] ?? x[0]), h: Number(x[1]), c: Number(x[3]), v: Number(x[4]) } : { t: Number((x as Record<string, unknown>).ot ?? (x as Record<string, unknown>).t), h: Number((x as Record<string, unknown>).h), c: Number((x as Record<string, unknown>).c), v: Number((x as Record<string, unknown>).vu ?? (x as Record<string, unknown>).v) }))
    .filter((c) => Number.isFinite(c.h) && Number.isFinite(c.c));
}

let shown = 0;
for (const r of rows.slice(0, limit)) {
  const addr = String(r.addr);
  const info = await tokenInfo(cmc, chain.platform, addr);
  if (!info.firstTradeAt || now - info.firstTradeAt < 2 * 3_600_000 || now - info.firstTradeAt > 6.5 * 86_400_000) continue;
  const cs = (await candles(addr, info.firstTradeAt)).filter((c) => c.t >= info.firstTradeAt! - 900_000);
  if (process.env.DEBUG) console.error(`  ${String(r.sym)} age ${((now - info.firstTradeAt) / 3_600_000).toFixed(1)}h candles ${cs.length} fall ${cs.length ? (1 - cs[cs.length - 1]!.c / Math.max(...cs.map((c) => c.h))).toFixed(2) : "-"}`);
  if (cs.length < minCandles) {
    if (!shown++) console.error("candle sample", JSON.stringify(cs.slice(0, 2)));
    continue;
  }
  const peak = cs.reduce((m, c) => (c.h > m.h ? c : m), cs[0]!);
  const last = cs[cs.length - 1]!.c;
  const fall = 1 - last / peak.h;
  if (fall < minFall) continue;
  const t = peak.t < 1e12 ? peak.t * 1000 : peak.t;
  const near = await fetchSwaps(cmc, { platform: chain.platform, token: addr, start: t - 300_000, end: t + 600_000, maxPages: 10 });
  const bigBuyers = [...new Set(near.swaps.filter((s) => s.side === "buy" && !s.excluded && s.usd > 20).map((s) => s.maker))].slice(0, 25);
  // Each buyer's whole position over the readable week: bought, sold, and what it still holds now.
  const all = await fetchSwaps(cmc, { platform: chain.platform, token: addr, makers: bigBuyers, start: now - 7 * 86_400_000, end: now, maxPages: 10 });
  const st = walletStats(all.swaps);
  const price = info.priceUsd ?? 0;
  const losers = bigBuyers
    .map((w) => st.get(w))
    .filter((w): w is NonNullable<typeof w> => !!w && !w.partial)
    .map((w) => ({ w, loss: w.boughtUsd - w.soldUsd - Math.max(0, w.boughtTokens - w.soldTokens) * price }))
    .filter((x) => x.loss > 50)
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 4);
  if (!losers.length) continue;
  console.log(`${String(r.sym).padEnd(12)} ${addr}  fell ${(fall * 100).toFixed(0)}%  peak ${new Date(t).toISOString().slice(0, 16)}`);
  for (const { w, loss } of losers) console.log(`   lost $${loss.toFixed(0)}: ${w.wallet}  (bought $${w.boughtUsd.toFixed(0)}, sold $${w.soldUsd.toFixed(0)})`);
}
console.error(`${cmc.calls.length} calls, ${cmc.creditsUsed} credits`);
