// Builds data/pullers.json from the census: every coin whose pool the creator emptied,
// with the pull transaction, so a later coin by the same wallet is recognised.
//   npx tsx scripts/pullers.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../src/env.js";
import { PULLERS_FILE, type PastPull } from "../src/pullers.js";
import { isEmptied, type CensusRow } from "../src/census-rule.js";

interface Row {
  chain: string;
  token: string;
  symbol: string;
  launchedAt: string;
  sellUsd: number;
  insiderPullUsd: number;
  insiderAddUsd: number;
  netFromPoolUsd: number;
  minutesToPull: number | null;
  pullTx: string | null;
  pullWallet?: string | null;
  creator?: string | null;
  onchain?: { signedByWallet: boolean; succeeded: boolean; removesLiquidity: boolean };
  error?: string;
}

const census = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "latest.json"), "utf8")) as { summary: { ranAt: string }; coins: Row[] };
// The census rule for "emptied", and only pulls the chain itself confirmed.
const pulls: PastPull[] = census.coins
  .filter((r) => isEmptied(r as unknown as CensusRow) && r.pullTx && r.pullWallet)
  .filter((r) => r.onchain?.signedByWallet && r.onchain.succeeded && r.onchain.removesLiquidity)
  .map((r) => ({
    platform: r.chain,
    wallet: r.pullWallet!,
    token: r.token,
    symbol: r.symbol,
    usd: Math.round(r.insiderPullUsd),
    addedUsd: Math.round(r.insiderAddUsd),
    ts: Date.parse(r.launchedAt) + (r.minutesToPull ?? 0) * 60_000,
    minutesAfterLaunch: r.minutesToPull,
    tx: r.pullTx!,
    source: "census" as const,
  }))
  .sort((a, b) => a.ts - b.ts);

// The Base check (scripts/base-factory.ts): coins whose buyers held while the creator emptied the
// pool, each pull confirmed on Base's own node, with the wallet that funded the creator.
const factoryFile = path.join(ROOT, "docs", "census", "base-factory.json");
if (existsSync(factoryFile)) {
  const f = JSON.parse(readFileSync(factoryFile, "utf8")) as { rows: { symbol: string; token: string; creator: string; putInUsd: number; tookUsd: number; minutesToPull: number; launchedAt: string; pullTx: string | null; funder: string | null; onchain: { signedByWallet: boolean; succeeded: boolean; removesLiquidity: boolean } | null }[] };
  for (const r of f.rows) {
    if (!r.pullTx || !r.onchain?.signedByWallet || !r.onchain.succeeded || !r.onchain.removesLiquidity || r.tookUsd < r.putInUsd) continue;
    pulls.push({ platform: "base", wallet: r.creator, funder: r.funder, token: r.token, symbol: r.symbol, usd: r.tookUsd, addedUsd: r.putInUsd, ts: Date.parse(r.launchedAt) + r.minutesToPull * 60_000, minutesAfterLaunch: r.minutesToPull, tx: r.pullTx, source: "census" });
  }
  pulls.sort((a, b) => a.ts - b.ts);
}

const wallets = new Map<string, number>();
for (const p of pulls) wallets.set(`${p.platform}:${p.wallet}`, (wallets.get(`${p.platform}:${p.wallet}`) ?? 0) + 1);
const repeat = [...wallets.values()].filter((n) => n > 1).length;
const funders = new Map<string, number>();
for (const p of pulls) if (p.funder) funders.set(`${p.platform}:${p.funder}`, (funders.get(`${p.platform}:${p.funder}`) ?? 0) + 1);
const sharedFunders = [...funders.values()].filter((n) => n > 1).length;
writeFileSync(PULLERS_FILE, JSON.stringify({ from: ["docs/census/latest.json", "docs/census/base-factory.json"], censusRanAt: census.summary.ranAt, wallets: wallets.size, walletsWithMoreThanOne: repeat, fundersBehindMoreThanOne: sharedFunders, pulls }, null, 2) + "\n");
console.log(`${pulls.length} confirmed pulls by ${wallets.size} wallets; ${repeat} wallets emptied more than one coin; ${sharedFunders} funders set up more than one`);
