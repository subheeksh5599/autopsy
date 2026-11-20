// Finds real buyers caught by a pull: wallets that bought in the minutes before the
// creator emptied the pool and never sold. Reads the census for pulled coins.
//
//   npx tsx scripts/find-victims.ts [how many coins=5]
import { readFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { walletStats } from "../src/actors.js";
import { ROOT, loadEnv } from "../src/env.js";
import { fetchSwaps } from "../src/swaps.js";

loadEnv();
const take = Number(process.argv[2] ?? 5);
const file = path.join(ROOT, "docs", "census", process.argv[3] ?? "partial.json");
const raw = JSON.parse(readFileSync(file, "utf8"));
const rows = (Array.isArray(raw) ? raw : raw.coins) as { chain: string; token: string; symbol: string; launchedAt: string; minutesToPull: number | null; netFromPoolUsd: number; insiderPullUsd: number }[];
const pulled = rows.filter((r) => r.minutesToPull !== null && r.insiderPullUsd >= 200 && r.netFromPoolUsd > 0).sort((a, b) => b.netFromPoolUsd - a.netFromPoolUsd).slice(0, take);
const cmc = new Cmc({ key: process.env.CMC_API_KEY });

for (const r of pulled) {
  const pullAt = new Date(r.launchedAt).getTime() + r.minutesToPull! * 60_000;
  const { swaps } = await fetchSwaps(cmc, { platform: r.chain, token: r.token, start: pullAt - 10 * 60_000, end: pullAt + 30 * 60_000, maxPages: 20 });
  const before = swaps.filter((s) => s.ts < pullAt);
  const st = walletStats(swaps);
  const victims = [...new Set(before.filter((s) => s.side === "buy" && s.usd >= 100).map((s) => s.maker))]
    .map((w) => st.get(w)!)
    .filter((w) => w.soldUsd < w.boughtUsd * 0.2)
    .sort((a, b) => b.boughtUsd - a.boughtUsd)
    .slice(0, 3);
  console.log(`${r.chain} ${r.symbol} ${r.token}  pulled ${r.minutesToPull!.toFixed(0)} min after launch, took $${Math.round(r.netFromPoolUsd)} beyond what was put in`);
  for (const v of victims) console.log(`   ${v.wallet}  bought $${v.boughtUsd.toFixed(0)}, sold $${v.soldUsd.toFixed(0)}, last buy ${Math.round((pullAt - v.lastTs) / 1000)} s before the pull`);
}
console.error(`${cmc.creditsUsed} credits`);
