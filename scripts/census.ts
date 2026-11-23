// The census: for every coin CoinMarketCap lists as launched in the last day, who did
// the selling in its first hours, and was the pool emptied by the people who made it.
//
//   npx tsx scripts/census.ts [chains=solana,bsc] [coins per chain=60] [hours=2]
//
// The sample: coins aged 2 to 48 hours with at least $5,000 of 24h volume, taken
// evenly from four age bands so it is not just the newest launches.
//
// Writes docs/census/<date>.json (every coin, with its evidence) and prints the summary.
// CENSUS_NAME=base-check writes docs/census/base-check.json instead and leaves latest.json alone.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { groupWallets, type HolderFacts } from "../src/cluster.js";
import { CHAINS, ROOT, loadEnv, sameAddress } from "../src/env.js";
import { exchangeWallets, holderDetail, liquidityChanges, tokenInfo, topHolders } from "../src/sources.js";
import { fetchSwaps } from "../src/swaps.js";
import { walletStats, sumStats } from "../src/actors.js";

loadEnv();
const chains = (process.argv[2] ?? "solana,bsc").split(",");
const perChain = Number(process.argv[3] ?? 60);
const hours = Number(process.argv[4] ?? 2);
const cmc = new Cmc({ key: process.env.CMC_API_KEY });
const now = Date.now();
const exchanges = await exchangeWallets(cmc);

/** A linked group that sold at least this share of a coin's early selling "dumped" it. */
const DUMP_SHARE = 0.3;
/** Coins with less early selling than this are too small to say anything about. */
const MIN_SELL_USD = 1_000;

interface CoinRow {
  chain: string;
  token: string;
  symbol: string;
  creator: string | null;
  /** The wallet behind the first insider pull. */
  pullWallet: string | null;
  launchedAt: string;
  swaps: number;
  truncated: boolean;
  sellUsd: number;
  /** Share of the early selling done by the biggest linked group (strong links only). */
  topGroupShare: number;
  topGroupWallets: number;
  topGroupReasons: string[];
  topGroupProfitUsd: number;
  topGroupHasCreator: boolean;
  creatorSoldUsd: number;
  /** Liquidity removed by the creator or a linked group, at any time in the readable week. */
  insiderPullUsd: number;
  /** Liquidity the creator or a linked group put in. */
  insiderAddUsd: number;
  /** Minutes from launch to the first insider removal. */
  minutesToPull: number | null;
  /** What insiders took out of the pool beyond what they put in: buyers' money. */
  netFromPoolUsd: number;
  pullTx: string | null;
  peakToNow: number | null;
  error?: string;
}

const rows: CoinRow[] = [];
for (const c of chains) {
  const chain = CHAINS[c]!;
  const list: Record<string, unknown>[] = [];
  const bands: [number, number][] = [[hours * 60, 6 * 60], [6 * 60, 12 * 60], [12 * 60, 24 * 60], [24 * 60, 48 * 60]];
  for (const [minAge, maxAge] of bands) {
    const d = (await cmc.post("/v1/dex/new/list", { platformIds: String(chain.platformId), interval: "24h", pageSize: Math.ceil(perChain / bands.length), filter: { minAge, maxAge, volume: [{ min: "5000", type: "24h" }] } })) as { leaderboardList?: Record<string, unknown>[] } | null;
    list.push(...(d?.leaderboardList ?? []));
  }
  const queue = list.slice(0, perChain);
  const one = async (r: Record<string, unknown>) => {
    const token = String(r.addr);
    try {
      const info = await tokenInfo(cmc, chain.platform, token);
      if (!info.firstTradeAt || now - info.firstTradeAt > 6.5 * 86_400_000 || now - info.firstTradeAt < hours * 3_600_000) return;
      const end = info.firstTradeAt + hours * 3_600_000;
      const { swaps, truncated } = await fetchSwaps(cmc, { platform: chain.platform, token, start: info.firstTradeAt, end, maxPages: 20 });
      const sells = swaps.filter((s) => s.side === "sell" && !s.excluded);
      const sellUsd = sells.reduce((n, s) => n + s.usd, 0);
      const firstBlock = swaps.reduce<number | null>((m, s) => (s.block !== null && (m === null || s.block < m) ? s.block : m), null);
      const soldBy = new Map<string, number>();
      for (const s of sells) soldBy.set(s.maker, (soldBy.get(s.maker) ?? 0) + s.usd);
      const bigSellers = [...soldBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w]) => w);
      const holders = await topHolders(cmc, chain.platform, token);
      const facts = new Map<string, HolderFacts>(holders.map((h) => [h.wallet, h]));
      for (const w of bigSellers) {
        if (facts.has(w)) continue;
        const d = await holderDetail(cmc, chain.platform, token, w);
        if (d) facts.set(w, d);
      }
      const liq = await liquidityChanges(cmc, chain.platform, token);
      const wallets = new Set([...holders.map((h) => h.wallet), ...bigSellers, ...swaps.filter((s) => s.block === firstBlock).map((s) => s.maker), ...liq.map((l) => l.wallet)]);
      if (info.creator) wallets.add(info.creator);
      // The census counts strong links only: same funder in one sitting, funded by a member, CoinMarketCap's bundle tag, the creator.
      const groups = groupWallets({ wallets, facts, creator: info.creator, exchangeWallets: exchanges, swaps: [], firstBlock: null });
      const scored = groups.map((g) => ({ g, sold: g.wallets.reduce((n, w) => n + (soldBy.get(w) ?? 0), 0) })).sort((a, b) => b.sold - a.sold);
      const top = scored[0];
      const stats = walletStats(swaps);
      const topStats = top ? sumStats(top.g.wallets.map((w) => stats.get(w)).filter((x): x is NonNullable<typeof x> => !!x)) : null;
      const insiders = new Set([...(info.creator ? [info.creator] : []), ...groups.flatMap((g) => g.wallets)].map((w) => w.toLowerCase()));
      const prices = swaps.map((s) => s.price).filter((p) => p > 0);
      rows.push({
        chain: chain.platform,
        token,
        symbol: info.symbol,
        creator: info.creator,
        launchedAt: new Date(info.firstTradeAt).toISOString(),
        swaps: swaps.length,
        truncated,
        sellUsd,
        topGroupShare: top && sellUsd > 0 ? top.sold / sellUsd : 0,
        topGroupWallets: top?.g.wallets.length ?? 0,
        topGroupReasons: top ? [...new Set(top.g.links.map((l) => l.kind))] : [],
        topGroupProfitUsd: topStats?.realized ?? 0,
        topGroupHasCreator: top?.g.hasCreator ?? false,
        creatorSoldUsd: info.creator ? soldBy.get(info.creator) ?? [...soldBy.entries()].find(([w]) => sameAddress(w, info.creator))?.[1] ?? 0 : 0,
        ...(() => {
          const mine = liq.filter((l) => insiders.has(l.wallet.toLowerCase()));
          const removes = mine.filter((l) => l.side === "remove").sort((a, b) => a.ts - b.ts);
          const pull = removes.reduce((n, l) => n + l.usd, 0);
          const add = mine.filter((l) => l.side === "add").reduce((n, l) => n + l.usd, 0);
          return { insiderPullUsd: pull, insiderAddUsd: add, minutesToPull: removes[0] ? (removes[0].ts - info.firstTradeAt!) / 60_000 : null, netFromPoolUsd: pull - add, pullTx: removes[0]?.tx ?? null, pullWallet: removes[0]?.wallet ?? null };
        })(),
        peakToNow: prices.length && info.priceUsd ? 1 - info.priceUsd / Math.max(...prices) : null,
      });
      const x = rows[rows.length - 1]!;
      console.error(`${chain.platform} ${x.symbol.padEnd(10)} sold $${Math.round(x.sellUsd)} · top group ${Math.round(x.topGroupShare * 100)}% (${x.topGroupWallets}) · insiders added $${Math.round(x.insiderAddUsd)} took $${Math.round(x.insiderPullUsd)}${x.minutesToPull !== null ? ` after ${x.minutesToPull.toFixed(0)} min` : ""} · ${cmc.creditsUsed} cr`);
    } catch (e) {
      rows.push({ chain: chain.platform, token, symbol: String(r.sym ?? ""), creator: null, pullWallet: null, launchedAt: "", swaps: 0, truncated: false, sellUsd: 0, topGroupShare: 0, topGroupWallets: 0, topGroupReasons: [], topGroupProfitUsd: 0, topGroupHasCreator: false, creatorSoldUsd: 0, insiderPullUsd: 0, insiderAddUsd: 0, minutesToPull: null, netFromPoolUsd: 0, pullTx: null, peakToNow: null, error: (e as Error).message });
    }
    // Progress survives a crash: every finished coin is on disk.
    writeFileSync(path.join(ROOT, "docs", "census", process.env.CENSUS_NAME ? `${process.env.CENSUS_NAME}.partial.json` : "partial.json"), JSON.stringify(rows));
  };
  // Four coins at a time; the client keeps calls spaced for the plan's rate limit.
  mkdirSync(path.join(ROOT, "docs", "census"), { recursive: true });
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) await one(r);
  }));
}

const counted = rows.filter((r) => !r.error && r.sellUsd >= MIN_SELL_USD);
const dumped = counted.filter((r) => r.topGroupShare >= DUMP_SHARE);
/** "Emptied": insiders took out at least $200 and at least as much as they put in. */
const isPulled = (r: CoinRow) => r.insiderPullUsd >= 200 && r.netFromPoolUsd >= 0;
const pulled = counted.filter(isPulled);
const either = counted.filter((r) => r.topGroupShare >= DUMP_SHARE || isPulled(r));
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : 0);
const summary = {
  ranAt: new Date(now).toISOString(),
  chains,
  windowHours: hours,
  coinsListed: rows.length,
  coinsCounted: counted.length,
  sample: "Coins CoinMarketCap lists as new, aged 2 to 48 hours, with at least $5,000 of 24h volume, taken evenly from four age bands.",
  rule: `A coin counts when its first ${hours}h had at least $${MIN_SELL_USD} of selling. "Dumped by one group" = one group of wallets tied by strong evidence (same funder within 6 h, funded by a member, CoinMarketCap's launch-bundle tag on 20 or fewer wallets, or the creator) made at least ${DUMP_SHARE * 100}% of that selling. "Pool emptied by insiders" = the creator or such a group removed at least $200 of liquidity and at least as much as it had added.`,
  dumpedByOneGroup: { coins: dumped.length, share: counted.length ? dumped.length / counted.length : 0 },
  poolPulledByInsiders: {
    coins: pulled.length,
    share: counted.length ? pulled.length / counted.length : 0,
    medianMinutesToPull: median(pulled.map((r) => r.minutesToPull ?? 0)),
    takenFromBuyersUsd: Math.round(pulled.reduce((n, r) => n + r.netFromPoolUsd, 0)),
    medianTakenUsd: Math.round(median(pulled.map((r) => r.netFromPoolUsd))),
  },
  either: { coins: either.length, share: counted.length ? either.length / counted.length : 0 },
  medianTopGroupShare: median(counted.map((r) => r.topGroupShare)),
  groupProfitUsd: Math.round(dumped.reduce((n, r) => n + Math.max(0, r.topGroupProfitUsd), 0)),
  credits: cmc.creditsUsed,
  calls: cmc.calls.length,
};
const dir = path.join(ROOT, "docs", "census");
mkdirSync(dir, { recursive: true });
const named = process.env.CENSUS_NAME;
const file = path.join(dir, `${named ?? summary.ranAt.slice(0, 10)}.json`);
writeFileSync(file, JSON.stringify({ summary, coins: rows }, null, 2) + "\n");
if (!named) writeFileSync(path.join(dir, "latest.json"), JSON.stringify({ summary, coins: rows }, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
console.log(`written ${path.relative(ROOT, file)}`);
