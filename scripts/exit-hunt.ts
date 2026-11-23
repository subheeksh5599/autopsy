// Hunts a real EXIT: a buyer who lost while one linked group sold into them (alone, or before the
// creator also emptied the pool, which the report names as `exitToo`). Funding records
// vanish once a wallet sells out, so this reads coins young enough that the insiders still hold:
// it takes new coins 15 to 90 minutes old, finds their linked groups, and runs a full autopsy on
// the buyers who bought within two minutes of a group member selling. The first EXIT found is
// recorded to fixtures/<symbol>/ so it replays with no key.
//
//   npx tsx scripts/exit-hunt.ts [solana|bsc|base] [coins=20] [tries per coin=3]
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { walletStats } from "../src/actors.js";
import { autopsy } from "../src/autopsy.js";
import { discover } from "../src/discover.js";
import { CHAINS, ROOT, loadEnv } from "../src/env.js";
import { fetchSwaps } from "../src/swaps.js";

loadEnv();
const chain = CHAINS[process.argv[2] ?? "solana"]!;
const coins = Number(process.argv[3] ?? 20);
const tries = Number(process.argv[4] ?? 3);
const key = process.env.CMC_API_KEY!;
const cmc = new Cmc({ key });

const d = (await cmc.post("/v1/dex/new/list", { platformIds: String(chain.platformId), interval: "24h", pageSize: coins, filter: { minAge: 15, maxAge: 90, volume: [{ min: "20000", type: "24h" }] } })) as { leaderboardList?: Record<string, unknown>[] } | null;
const list = (d?.leaderboardList ?? []).map((r) => ({ token: String(r.addr), symbol: String(r.sym ?? "") }));
console.log(`${list.length} coins 15-90 min old on ${chain.name}`);

for (const c of list) {
  const now = Date.now();
  try {
    const disc = await discover(cmc, chain.platform, c.token, { now });
    const members = new Set(disc.groups.flatMap((g) => g.wallets.map((w) => w.toLowerCase())));
    const since = disc.token.firstTradeAt ?? now - 90 * 60_000;
    const { swaps } = await fetchSwaps(cmc, { platform: chain.platform, token: c.token, start: since, end: now, maxPages: 40 });
    const sells = swaps.filter((s) => s.side === "sell" && members.has(s.maker.toLowerCase())).map((s) => s.ts);
    const near = new Set(swaps.filter((s) => s.side === "buy" && !members.has(s.maker.toLowerCase()) && sells.some((t) => Math.abs(t - s.ts) <= 120_000)).map((s) => s.maker));
    console.log(`${c.symbol.padEnd(12)} ${disc.groups.length} groups · ${members.size} wallets · ${sells.length} group sells · ${near.size} buyers then · ${cmc.creditsUsed} cr`);
    const losers = [...walletStats(swaps).values()].filter((w) => near.has(w.wallet) && w.boughtUsd >= 30 && w.soldUsd < w.boughtUsd * 0.6).sort((a, b) => b.boughtUsd - a.boughtUsd).slice(0, tries);
    for (const w of losers) {
      const r = await autopsy(cmc, { platform: chain.platform, token: c.token, wallet: w.wallet, now });
      console.log(`  ${r.verdict.padEnd(17)}${r.exitToo ? " +exit" : "      "} ${c.token} ${w.wallet} bought $${Math.round(w.boughtUsd)} · ${r.headline}`);
      // An EXIT, or a pull where a linked group had also sold into the buyer (exitToo).
      if (r.verdict !== "EXIT" && !r.exitToo) continue;
      // Found: record it as a case, at the same moment, so it replays exactly.
      const id = (c.symbol || "exit").toLowerCase().replace(/[^a-z0-9]+/g, "") || "exit";
      const dir = path.join(ROOT, "fixtures", id);
      mkdirSync(dir, { recursive: true });
      const rec = new Cmc({ key, mode: { kind: "record", dir } });
      const again = await autopsy(rec, { platform: chain.platform, token: c.token, wallet: w.wallet, now });
      writeFileSync(path.join(dir, "case.json"), JSON.stringify({ platform: chain.platform, token: c.token, wallet: w.wallet, now }, null, 2) + "\n");
      console.log(`\nrecorded fixtures/${id}: ${again.verdict}${again.exitToo ? " + exitToo" : ""} · ${again.headline}\n${cmc.creditsUsed + rec.creditsUsed} credits in total`);
      process.exit(0);
    }
  } catch (e) {
    console.log(`${c.symbol.padEnd(12)} error: ${(e as Error).message}`);
  }
}
console.log(`no EXIT found in ${list.length} coins · ${cmc.creditsUsed} credits`);
