// npx tsx src/watch.ts <chain> <token> [your wallet] [--minutes=N] [--record[=dir] | --replay[=dir]]
//
// Live: watches the coin and prints alerts. --record saves the REST answers and the
// stream to a folder; --replay plays that folder back with no key.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "./cmc.js";
import { loadEnv, modeFromArgs } from "./env.js";
import { Playback, Stream, streamFile, type Source } from "./stream.js";
import { Watcher } from "./watcher.js";
import { notifier } from "./notify.js";

loadEnv();
const { mode, rest } = modeFromArgs(process.argv.slice(2));
const minutes = Number(rest.find((a) => a.startsWith("--minutes="))?.split("=")[1] ?? 0);
const args = rest.filter((a) => !a.startsWith("--"));
let [platform, token, you] = args;
let now = Date.now();
const dir = mode.kind === "live" ? null : mode.dir;
if (mode.kind === "replay" && dir) {
  const c = JSON.parse(readFileSync(path.join(dir, "watch.json"), "utf8")) as { platform: string; token: string; you?: string; now: number };
  ({ platform, token, you } = c);
  now = c.now;
}
if (!platform || !token) {
  console.error("usage: npm run watch -- <solana|bsc|base> <token> [your wallet] [--minutes=N]");
  process.exit(2);
}
const cmc = new Cmc({ key: process.env.CMC_API_KEY, mode });
const source: Source = mode.kind === "replay" ? new Playback(streamFile(dir!)!, 0) : new Stream(process.env.CMC_API_KEY!, mode.kind === "record" ? { record: path.join(dir!, "stream.jsonl") } : {});
if (mode.kind === "record") writeFileSync(path.join(dir!, "watch.json"), JSON.stringify({ platform, token, you, now }, null, 2) + "\n");
const w = new Watcher(cmc, source, { platform, token, you, now: mode.kind === "replay" ? () => now : undefined, discoverAt: now });
const notify = notifier();
if (notify.targets.length) console.log(`warnings also go to: ${notify.targets.join(", ")}`);
w.on("alert", (a) => {
  console.log(`[${new Date(a.ts).toISOString().slice(11, 19)}] ${a.kind}: ${a.text}`);
  // Replays print only; a recording never messages anyone.
  if (mode.kind !== "replay") void notify.send(a, w.snapshot());
});
w.on("error", (e: Error) => console.error(`error: ${e.message}`));
const s = await w.start();
console.log(`watching ${s.token.symbol} on ${s.chain.name}: ${s.groups.length} linked groups, ${s.groups.reduce((n, g) => n + g.wallets.length, 0)} wallets`);
for (const g of s.groups.slice(0, 6)) console.log(`  group ${g.id}: ${g.wallets.length} wallets (${g.confidence}) ${g.reasons.join(", ")}`);
const finish = () => {
  const end = w.snapshot();
  w.stop();
  console.log(JSON.stringify({ stream: end.stream, restCatchUps: end.restCatchUps, restCredits: end.creditsRest, alerts: end.alerts.length, swaps: end.swaps.length, groupsSelling: end.groups.filter((g) => g.soldUsd > 0).map((g) => ({ id: g.id, soldUsd: Math.round(g.soldUsd), realizedUsd: Math.round(g.realizedUsd) })) }, null, 2));
  process.exit(0);
};
if (mode.kind === "replay") await (source as Playback).done.then(finish);
else if (minutes > 0) setTimeout(finish, minutes * 60_000);
process.on("SIGINT", finish);
