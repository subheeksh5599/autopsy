// Re-applies the census rule (src/census-rule.ts) to a committed census file. Rows written before
// the rule counted buying get their window's buying filled in from CoinMarketCap first, read the
// same way the census reads it: every swap from the coin's first trade to `windowHours` later.
//
//   npx tsx scripts/census-recount.ts [file=latest.json]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { ROOT, loadEnv } from "../src/env.js";
import { fetchSwaps } from "../src/swaps.js";
import { tally, type CensusRow } from "../src/census-rule.js";

loadEnv();
const name = process.argv[2] ?? "latest.json";
const file = path.join(ROOT, "docs", "census", name);
const census = JSON.parse(readFileSync(file, "utf8")) as { summary: Record<string, unknown> & { windowHours: number }; coins: (CensusRow & { chain: string; token: string; symbol: string; launchedAt: string })[] };
const hours = census.summary.windowHours ?? 2;
const cmc = new Cmc({ key: process.env.CMC_API_KEY });
const before = tally(census.coins, hours);
let filled = 0;
for (const r of census.coins) {
  if (r.error || r.buyUsd !== undefined || !r.launchedAt) continue;
  const start = Date.parse(r.launchedAt);
  const { swaps } = await fetchSwaps(cmc, { platform: r.chain, token: r.token, start, end: start + hours * 3_600_000, maxPages: 20 });
  r.buyUsd = swaps.filter((s) => s.side === "buy" && !s.excluded).reduce((n, s) => n + s.usd, 0);
  filled++;
}
const after = tally(census.coins, hours);
census.summary = { ...census.summary, ...after, recountedAt: new Date().toISOString(), recountCredits: cmc.creditsUsed };
writeFileSync(file, JSON.stringify(census, null, 2) + "\n");
const line = (t: typeof before) => `${t.poolPulledByInsiders.coins} of ${t.coinsCounted} emptied (${(t.poolPulledByInsiders.share * 100).toFixed(1)}%), median ${t.poolPulledByInsiders.medianMinutesToPull.toFixed(1)} min, $${t.poolPulledByInsiders.takenFromBuyersUsd.toLocaleString("en-US")} taken`;
console.log(`${name}: buying filled in for ${filled} coins, ${cmc.creditsUsed} credits`);
console.log(`  before (selling only): ${line(before)}`);
console.log(`  after  (buying or selling): ${line(after)}`);
