// Real buyers who lost while one linked group sold: runs a full autopsy on the biggest losing
// buyers of a coin's first hours and prints each verdict. How an EXIT case is found.
//   npx tsx scripts/exit-candidates.ts <chain> <token> <launchedAtISO> [hours=2] [tries=6]
//   MIN=20 for smaller buys. NEAR_GROUP=1 first finds the coin's linked groups and tries only the
//   buyers who bought within two minutes of a group member selling.
import { Cmc } from "../src/cmc.js";
import { walletStats } from "../src/actors.js";
import { autopsy } from "../src/autopsy.js";
import { discover } from "../src/discover.js";
import { loadEnv } from "../src/env.js";
import { fetchSwaps } from "../src/swaps.js";

loadEnv();
const [chain, token, launched, hours = "2", tries = "6"] = process.argv.slice(2);
if (!chain || !token || !launched) throw new Error("usage: exit-candidates.ts <chain> <token> <launchedAtISO> [hours] [tries]");
const cmc = new Cmc({ key: process.env.CMC_API_KEY });
const start = Date.parse(launched);
const { swaps, truncated } = await fetchSwaps(cmc, { platform: chain, token, start, end: start + Number(hours) * 3_600_000, maxPages: 80 });
console.log(`${swaps.length} swaps read${truncated ? " (stopped early)" : ""}, ${cmc.creditsUsed} credits`);
let near: Set<string> | null = null;
if (process.env.NEAR_GROUP === "1") {
  const d = await discover(cmc, chain, token);
  const members = new Set(d.groups.flatMap((g) => g.wallets.map((w) => w.toLowerCase())));
  const sells = swaps.filter((s) => s.side === "sell" && members.has(s.maker.toLowerCase())).map((s) => s.ts);
  near = new Set(swaps.filter((s) => s.side === "buy" && !members.has(s.maker.toLowerCase()) && sells.some((t) => Math.abs(t - s.ts) <= 120_000)).map((s) => s.maker));
  console.log(`${d.groups.length} groups, ${members.size} wallets, ${sells.length} group sells, ${near.size} buyers in those minutes`);
}
const losers = [...walletStats(swaps).values()]
  .filter((w) => (!near || near.has(w.wallet)) && w.boughtUsd >= Number(process.env.MIN ?? 50) && w.soldUsd < w.boughtUsd * 0.6)
  .sort((a, b) => b.boughtUsd - a.boughtUsd)
  .slice(0, Number(tries));
for (const w of losers) {
  const before = cmc.creditsUsed;
  try {
    const r = await autopsy(cmc, { platform: chain, token, wallet: w.wallet });
    console.log(`${r.verdict.padEnd(17)} ${w.wallet}  bought $${Math.round(w.boughtUsd)} sold $${Math.round(w.soldUsd)} · ${(cmc.creditsUsed - before).toFixed(0)} credits\n  ${r.headline}`);
  } catch (e) {
    console.log(`error ${w.wallet}: ${(e as Error).message}`);
  }
}
console.log(`${cmc.creditsUsed} credits in total`);
