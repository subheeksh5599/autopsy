// For every pull in the census: did the wallet that removed the liquidity put it back
// afterwards, into the same pool or another pool of the same coin? A pull that comes
// back is a rebalance or a migration, not money taken from buyers.
//   npx tsx scripts/readd-check.ts            (live; about one call per pulled coin)
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { ROOT, loadEnv } from "../src/env.js";
import { liquidityChanges } from "../src/sources.js";

loadEnv();
const key = process.env.CMC_API_KEY;
if (!key) throw new Error("CMC_API_KEY is not set");
const cmc = new Cmc({ key });

const census = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "latest.json"), "utf8"));
const pulled = census.coins.filter((r: any) => !r.error && r.sellUsd >= 1000 && r.insiderPullUsd >= 200 && r.netFromPoolUsd >= 0 && r.pullTx);

const SIX_HOURS = 6 * 3600_000;
const rows = [];
for (const r of pulled) {
  const liq = await liquidityChanges(cmc, r.chain, r.token);
  const wallet = String(r.pullWallet ?? "").toLowerCase();
  const pull = liq.find((l) => l.tx === r.pullTx);
  const removes = liq.filter((l) => l.side === "remove" && l.wallet.toLowerCase() === wallet);
  const firstPull = pull ?? removes.sort((a, b) => a.ts - b.ts)[0];
  const t = firstPull?.ts ?? null;
  const after = t === null ? [] : liq.filter((l) => l.side === "add" && l.wallet.toLowerCase() === wallet && l.ts > t);
  const removedUsd = removes.reduce((n, l) => n + l.usd, 0);
  const readdUsd = after.reduce((n, l) => n + l.usd, 0);
  const within6h = after.filter((l) => l.ts - t! <= SIX_HOURS).reduce((n, l) => n + l.usd, 0);
  const row = {
    symbol: r.symbol,
    chain: r.chain,
    token: r.token,
    pullTx: r.pullTx,
    rowsRead: liq.length,
    truncated: liq.length >= 100,
    pullFound: !!pull,
    removedUsd: Math.round(removedUsd),
    readdAfterUsd: Math.round(readdUsd),
    readdWithin6hUsd: Math.round(within6h),
    readdShare: removedUsd ? readdUsd / removedUsd : 0,
    readdPools: [...new Set(after.map((l) => l.pool))],
  };
  rows.push(row);
  console.error(`${r.chain.padEnd(6)} ${String(r.symbol).padEnd(10)} removed $${row.removedUsd} · re-added after $${row.readdAfterUsd} (${Math.round(row.readdShare * 100)}%)${row.truncated ? " · TRUNCATED" : ""}${row.pullFound ? "" : " · pull row not in the list"}`);
}

const summary = {
  checkedAt: new Date().toISOString(),
  pulls: rows.length,
  noReadd: rows.filter((r) => r.readdAfterUsd === 0).length,
  readdAtLeast70: rows.filter((r) => r.readdShare >= 0.7).length,
  readdPartial: rows.filter((r) => r.readdShare > 0 && r.readdShare < 0.7).length,
  truncated: rows.filter((r) => r.truncated).length,
  pullRowMissing: rows.filter((r) => !r.pullFound).length,
  credits: cmc.creditsUsed,
};
writeFileSync(path.join(ROOT, "docs", "census", "readd-check.json"), JSON.stringify({ summary, rows }, null, 2));
console.log(JSON.stringify(summary, null, 2));
