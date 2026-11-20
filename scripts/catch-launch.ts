// Catches coins at launch and records a live watch on each, so the watcher can be
// tested (and replayed) on a real pull as it happens.
//
//   npx tsx scripts/catch-launch.ts [solana|bsc] [coins=3] [minutes=25]
//
// A coin is picked when it is under 3 minutes old and its creator added the pool's
// liquidity itself. Each watch is recorded to fixtures/watch-<symbol>/ and stops two
// minutes after a pool_pull alert, or after the time limit.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { CHAINS, ROOT, loadEnv, sameAddress } from "../src/env.js";
import { liquidityChanges, tokenInfo } from "../src/sources.js";
import { Stream } from "../src/stream.js";
import { Watcher } from "../src/watcher.js";

loadEnv();
const chain = CHAINS[process.argv[2] ?? "solana"]!;
const want = Number(process.argv[3] ?? 3);
const minutes = Number(process.argv[4] ?? 25);
const key = process.env.CMC_API_KEY!;
const scout = new Cmc({ key });
const tried = new Set<string>();
const running: Promise<void>[] = [];

async function watch(token: string, symbol: string) {
  const now = Date.now();
  const dir = path.join(ROOT, "fixtures", `watch-${symbol.toLowerCase().replace(/[^a-z0-9]/g, "") || "coin"}-${now.toString(36).slice(-4)}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "watch.json"), JSON.stringify({ platform: chain.platform, token, now }, null, 2) + "\n");
  const cmc = new Cmc({ key, mode: { kind: "record", dir } });
  const w = new Watcher(cmc, new Stream(key, { record: path.join(dir, "stream.jsonl") }), { platform: chain.platform, token, discoverAt: now, pollMs: 15_000 });
  const tag = `[${symbol}]`;
  await w.start();
  console.log(`${tag} watching ${token} → ${path.relative(ROOT, dir)}`);
  await new Promise<void>((done) => {
    const limit = setTimeout(done, minutes * 60_000);
    w.on("alert", (a) => {
      console.log(`${tag} ${new Date(a.ts).toISOString().slice(11, 19)} ${a.kind}: ${a.text}`);
      if (a.kind === "pool_pull") {
        clearTimeout(limit);
        setTimeout(done, 120_000);
      }
    });
  });
  const s = w.snapshot();
  w.stop();
  // Compress the finished recording; replay reads either form.
  const raw = path.join(dir, "stream.jsonl");
  writeFileSync(`${raw}.gz`, gzipSync(readFileSync(raw)));
  rmSync(raw);
  console.log(`${tag} done: ${s.alerts.length} alerts, ${s.stream.messages} messages, ${s.restCatchUps} catch-ups, ${(s.stream.credits + s.creditsRest).toFixed(1)} credits`);
}

while (running.length < want) {
  const d = (await scout.post("/v1/dex/new/list", { platformIds: String(chain.platformId), interval: "24h", pageSize: 30, filter: { minAge: 0, maxAge: 3 } })) as { leaderboardList?: Record<string, unknown>[] } | null;
  for (const r of d?.leaderboardList ?? []) {
    if (running.length >= want) break;
    const token = String(r.addr);
    if (tried.has(token)) continue;
    tried.add(token);
    const info = await tokenInfo(scout, chain.platform, token);
    if (!info.creator) continue;
    const liq = await liquidityChanges(scout, chain.platform, token);
    const seeded = liq.filter((l) => l.side === "add" && sameAddress(l.wallet, info.creator)).reduce((n, l) => n + l.usd, 0);
    if (seeded < 1000) continue;
    console.log(`picked ${info.symbol} ${token}: creator seeded $${Math.round(seeded)}`);
    running.push(watch(token, info.symbol).catch((e: Error) => console.error(`${info.symbol}: ${e.message}`)));
  }
  if (running.length < want) await new Promise((ok) => setTimeout(ok, 20_000));
}
await Promise.all(running);
console.log(`scouting used ${scout.creditsUsed} credits`);
process.exit(0);
