// Builds data/pullers.json from the census: every coin whose pool the creator emptied,
// with the pull transaction, so a later coin by the same wallet is recognised.
//   npx tsx scripts/pullers.ts
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../src/env.js";
import { PULLERS_FILE, type PastPull } from "../src/pullers.js";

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
  .filter((r) => !r.error && r.sellUsd >= 1000 && r.insiderPullUsd >= 200 && r.netFromPoolUsd >= 0 && r.pullTx && r.pullWallet)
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

const wallets = new Map<string, number>();
for (const p of pulls) wallets.set(`${p.platform}:${p.wallet}`, (wallets.get(`${p.platform}:${p.wallet}`) ?? 0) + 1);
const repeat = [...wallets.values()].filter((n) => n > 1).length;
writeFileSync(PULLERS_FILE, JSON.stringify({ from: "docs/census/latest.json", censusRanAt: census.summary.ranAt, wallets: wallets.size, walletsWithMoreThanOne: repeat, pulls }, null, 2) + "\n");
console.log(`${pulls.length} confirmed pulls by ${wallets.size} wallets; ${repeat} wallets emptied more than one coin`);
