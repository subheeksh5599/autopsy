// npx tsx src/cli.ts <chain> <token> <wallet> [--json] [--record[=dir] | --replay[=dir]]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "./cmc.js";
import { autopsy } from "./autopsy.js";
import { loadEnv, modeFromArgs } from "./env.js";

loadEnv();
const { mode, rest } = modeFromArgs(process.argv.slice(2));
const json = rest.includes("--json");
const [chain, token, wallet] = rest.filter((a) => a !== "--json");
if (!chain || !token || !wallet) {
  console.error("usage: npm run autopsy -- <solana|bsc|base> <token address> <wallet address> [--json]");
  process.exit(2);
}
// A recording keeps the moment it was made, so a replay asks for exactly the same windows.
const caseFile = mode.kind === "live" ? null : path.join(mode.dir, "case.json");
const now = mode.kind === "replay" && caseFile && existsSync(caseFile) ? (JSON.parse(readFileSync(caseFile, "utf8")) as { now: number }).now : Date.now();
const cmc = new Cmc({ key: process.env.CMC_API_KEY, mode });
const r = await autopsy(cmc, { platform: chain, token, wallet, now });
if (mode.kind === "record" && caseFile) writeFileSync(caseFile, JSON.stringify({ platform: chain, token, wallet, now }, null, 2) + "\n");
if (json) {
  console.log(JSON.stringify(r, null, 2));
} else {
  const u = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  console.log(`${r.token.symbol} · ${r.verdict}\n${r.headline}\n`);
  if (r.you.stats) console.log(`you: bought ${u(r.you.stats.boughtUsd)}, sold ${u(r.you.stats.soldUsd)}, holding ${u(r.you.holdingUsd)}, ${r.you.lossUsd >= 0 ? `lost ${u(r.you.lossUsd)}` : `made ${u(-r.you.lossUsd)}`}`);
  console.log(`window: ${u(r.window.sellUsd)} sold by ${r.window.sellers} wallets`);
  for (const g of r.groups) {
    console.log(`\ngroup ${g.id} (${g.confidence}${g.hasCreator ? ", has creator" : ""}): ${Math.round(g.shareOfSelling * 100)}% of selling, made ${u(g.total.realized)} over the week`);
    for (const w of g.wallets.slice(0, 8)) console.log(`  ${w.wallet}  sold ${u(w.soldInWindowUsd)}  ${w.reasons.join("; ")}`);
  }
  for (const l of r.pulls) console.log(`pool: ${l.wallet} removed $${Math.round(l.usd)} at ${new Date(l.ts).toISOString().slice(11, 19)}${l.byCreator ? " (creator)" : l.group ? ` (group ${l.group})` : ""}`);
  for (const n of r.notes) console.log(`\nnote: ${n}`);
  console.log(`\n${r.calls.length} calls, ${r.credits} credits`);
}
