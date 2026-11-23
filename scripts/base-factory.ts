// Who funded each creator behind the repeating Base pulls? Reads CoinMarketCap's holder record of
// each creator on its own coin (funding source and time), then groups the creators by funder.
//   npx tsx scripts/base-factory.ts [census file=base-2026-11-23.json]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { ROOT, loadEnv } from "../src/env.js";
import { holderDetail } from "../src/sources.js";
import { checkPull } from "../src/verify.js";

loadEnv();
const name = process.argv[2] ?? "base-2026-11-23.json";
const census = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", name), "utf8")) as { coins: { symbol: string; token: string; creator: string | null; insiderAddUsd: number; insiderPullUsd: number; minutesToPull: number | null; pullTx: string | null; launchedAt: string; swaps: number }[] };
const cmc = new Cmc({ key: process.env.CMC_API_KEY });
const pulled = census.coins.filter((c) => c.creator && c.insiderPullUsd >= 1_000 && c.minutesToPull !== null);
const rows = [];
for (const c of pulled) {
  const h = await holderDetail(cmc, "base", c.token, c.creator!);
  // The pull read back from Base's own public node: signed by the creator, succeeded, removed liquidity.
  const k = c.pullTx ? await checkPull("base", c.pullTx, c.creator!) : null;
  const onchain = k ? { signedByWallet: k.signedByWallet, succeeded: k.succeeded, removesLiquidity: k.removesLiquidity } : null;
  rows.push({ symbol: c.symbol, token: c.token, creator: c.creator, putInUsd: Math.round(c.insiderAddUsd), tookUsd: Math.round(c.insiderPullUsd), minutesToPull: Number(c.minutesToPull!.toFixed(1)), launchedAt: c.launchedAt, pullTx: c.pullTx, funder: h?.fundingSource ?? null, fundedAt: h?.fundingTime ? new Date(h.fundingTime).toISOString() : null, onchain });
  const r = rows.at(-1)!;
  console.log(`${r.symbol.padEnd(9)} creator ${r.creator} funder ${r.funder ?? "none on record"} ${r.fundedAt ?? ""} · on-chain ${onchain && onchain.signedByWallet && onchain.succeeded && onchain.removesLiquidity ? "confirmed" : "NOT confirmed"}`);
}
const byFunder = new Map<string, number>();
for (const r of rows) if (r.funder) byFunder.set(r.funder, (byFunder.get(r.funder) ?? 0) + 1);
console.log([...byFunder].map(([f, n]) => `${f}: funded ${n} creators`).join("\n") || "no funders on record");
writeFileSync(path.join(ROOT, "docs", "census", "base-factory.json"), JSON.stringify({ checkedAt: new Date().toISOString(), credits: cmc.creditsUsed, rows }, null, 2) + "\n");
console.log(`${cmc.creditsUsed} credits`);
