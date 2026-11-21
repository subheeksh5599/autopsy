// Real buyers caught by a pull on one coin: wallets that bought in the minutes before the
// pull and kept most of it. How the SLOP case was found.
//   npx tsx scripts/victims-of.ts <chain> <token> <launchedAtISO> <minutesToPull>
//   MIN=20 KEEP=0.5 to include smaller buys and buyers who sold up to half.
import { Cmc } from "../src/cmc.js";
import { walletStats } from "../src/actors.js";
import { loadEnv } from "../src/env.js";
import { fetchSwaps } from "../src/swaps.js";

loadEnv();
const [chain, token, launched, minutes] = process.argv.slice(2);
const cmc = new Cmc({ key: process.env.CMC_API_KEY });
const pullAt = Date.parse(launched!) + Number(minutes) * 60_000;
const { swaps, truncated } = await fetchSwaps(cmc, { platform: chain!, token: token!, start: pullAt - 3 * 60_000, end: pullAt + 20 * 60_000, maxPages: 60 });
console.log(`truncated=${truncated} first=${new Date(swaps[0]?.ts ?? 0).toISOString()} last=${new Date(swaps.at(-1)?.ts ?? 0).toISOString()} pull=${new Date(pullAt).toISOString()}`);
const st = walletStats(swaps);
const victims = [...new Set(swaps.filter((s) => s.ts < pullAt && s.side === "buy" && s.usd >= Number(process.env.MIN ?? 50)).map((s) => s.maker))]
  .map((w) => st.get(w)!)
  .filter((w) => w.soldUsd < w.boughtUsd * Number(process.env.KEEP ?? 0.2))
  .sort((a, b) => b.boughtUsd - a.boughtUsd)
  .slice(0, 5);
for (const v of victims) console.log(`${v.wallet}  bought $${Math.round(v.boughtUsd)} sold $${Math.round(v.soldUsd)} in ${v.buys} buys`);
console.log(`${swaps.length} swaps read, ${cmc.creditsUsed} credits`);
