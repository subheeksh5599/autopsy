// Re-checks every claim the project ships, with no CoinMarketCap key:
//   1. every recorded autopsy case, replayed from the recorded answers;
//   2. every recorded live session, played back through the watcher;
//   3. every liquidity pull in the census, read back from the chain's own public RPC.
//
//   npx tsx scripts/verify.ts [--no-chain]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Cmc } from "../src/cmc.js";
import { autopsy } from "../src/autopsy.js";
import { ROOT } from "../src/env.js";
import { Playback, streamFile } from "../src/stream.js";
import { checkPull, type PullCheck } from "../src/verify.js";
import { Watcher } from "../src/watcher.js";

const FIX = path.join(ROOT, "fixtures");
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
let failures = 0;
/** Every pull read back from the chain, across cases, sessions and the census. */
const chain = { checked: 0, confirmed: 0 };
const tally = (good: boolean) => {
  chain.checked++;
  if (good) chain.confirmed++;
};

console.log("1. Recorded autopsy cases (replayed, no key)");
for (const id of readdirSync(FIX).sort()) {
  const f = path.join(FIX, id, "case.json");
  if (!existsSync(f)) continue;
  const c = JSON.parse(readFileSync(f, "utf8"));
  try {
    const r = await autopsy(new Cmc({ mode: { kind: "replay", dir: path.join(FIX, id) } }), c);
    console.log(`   ${id.padEnd(12)} ${r.verdict.padEnd(17)} ${r.calls.length} recorded calls · ${r.headline}`);
    if (!process.argv.includes("--no-chain")) {
      for (const p of r.pulls.filter((x) => x.byCreator || x.group)) {
        const k = await checkPull(r.chain.platform, p.tx, p.wallet);
        const good = k.signedByWallet && k.succeeded && k.removesLiquidity;
        tally(good);
        if (!good) failures++;
        console.log(`   ${"".padEnd(12)} on-chain: ${good ? "confirmed" : "NOT CONFIRMED"} · ${p.tx.slice(0, 10)}… signed by the creator ${p.wallet.slice(0, 8)}… · ${k.evidence ?? "no removal found"}${k.nativeReceived !== null ? ` · +${k.nativeReceived.toFixed(2)} SOL` : ""}`);
      }
    }
  } catch (e) {
    failures++;
    console.log(`   ${id.padEnd(12)} FAILED ${(e as Error).message}`);
  }
}

console.log("\n2. Recorded live sessions (played back through the watcher, no key)");
for (const id of readdirSync(FIX).sort()) {
  const dir = path.join(FIX, id);
  if (!existsSync(path.join(dir, "watch.json")) || !streamFile(dir)) continue;
  const c = JSON.parse(readFileSync(path.join(dir, "watch.json"), "utf8"));
  try {
    const src = new Playback(streamFile(dir)!, 0);
    const w = new Watcher(new Cmc({ mode: { kind: "replay", dir } }), src, { platform: c.platform, token: c.token, now: () => c.now, discoverAt: c.now });
    await w.start();
    await src.done;
    const s = w.snapshot();
    const kinds = s.alerts.reduce<Record<string, number>>((m, a) => ({ ...m, [a.kind]: (m[a.kind] ?? 0) + 1 }), {});
    w.stop();
    console.log(`   ${s.token.symbol.padEnd(10)} ${String(s.stream.messages).padStart(5)} messages · ${s.groups.length} groups · alerts ${JSON.stringify(kinds)}`);
    for (const a of s.alerts.filter((x) => x.kind === "pool_pull")) {
      console.log(`              ${a.text}`);
      if (process.argv.includes("--no-chain") || !a.tx) continue;
      const k = await checkPull(c.platform, a.tx, a.wallets[0]!);
      const good = k.signedByWallet && k.succeeded && k.removesLiquidity;
      tally(good);
      if (!good) failures++;
      console.log(`              on-chain: ${good ? "confirmed" : "NOT CONFIRMED"} · ${a.tx.slice(0, 10)}… signed by ${a.wallets[0]!.slice(0, 8)}… · ${k.evidence ?? "no removal found"}${k.nativeReceived !== null ? ` · +${k.nativeReceived.toFixed(2)} SOL` : ""}`);
    }
  } catch (e) {
    failures++;
    console.log(`   ${id} FAILED ${(e as Error).message}`);
  }
}

const censusFile = path.join(ROOT, "docs", "census", "latest.json");
if (!process.argv.includes("--no-chain") && existsSync(censusFile)) {
  console.log("\n3. Census pulls, read back from each chain's public RPC");
  const census = JSON.parse(readFileSync(censusFile, "utf8")) as { coins: Record<string, unknown>[]; summary: Record<string, unknown> };
  const pulled = census.coins.filter((r) => r.pullTx && r.pullWallet && Number(r.insiderPullUsd) >= 200 && Number(r.netFromPoolUsd) >= 0);
  let ok = 0;
  for (const r of pulled) {
    const c: PullCheck = await checkPull(String(r.chain), String(r.pullTx), String(r.pullWallet));
    r.onchain = { signedByWallet: c.signedByWallet, succeeded: c.succeeded, removesLiquidity: c.removesLiquidity, evidence: c.evidence, instructions: c.instructions, nativeReceived: c.nativeReceived, error: c.error ?? null };
    const good = c.signedByWallet && c.succeeded && c.removesLiquidity;
    tally(good);
    if (good) ok++;
    console.log(`   ${String(r.chain).padEnd(7)}${String(r.symbol).slice(0, 12).padEnd(13)} ${good ? "confirmed" : "NOT CONFIRMED"} · ${usd(Number(r.insiderPullUsd)).padStart(9)} · ${c.evidence ?? "no removal found"}${c.nativeReceived !== null ? ` · wallet received ${c.nativeReceived.toFixed(2)} SOL` : ""}${c.error ? ` · ${c.error}` : ""}`);
    await new Promise((ok2) => setTimeout(ok2, 250));
  }
  census.summary.onchain = { pulls: pulled.length, confirmed: ok, checkedAt: new Date().toISOString() };
  writeFileSync(censusFile, JSON.stringify(census, null, 2) + "\n");
  console.log(`   ${ok}/${pulled.length} pulls confirmed on-chain: signed by the named wallet, succeeded, removed liquidity`);
}

const factoryFile = path.join(ROOT, "docs", "census", "base-factory.json");
if (!process.argv.includes("--no-chain") && existsSync(factoryFile)) {
  console.log("\n4. Base pulls (scripts/base-factory.ts), read back from Base's public RPC");
  const f = JSON.parse(readFileSync(factoryFile, "utf8")) as { rows: { symbol: string; creator: string; funder: string | null; tookUsd: number; pullTx: string | null }[] };
  let ok = 0;
  const rows = f.rows.filter((r) => r.pullTx);
  for (const r of rows) {
    const c = await checkPull("base", r.pullTx!, r.creator);
    const good = c.signedByWallet && c.succeeded && c.removesLiquidity;
    tally(good);
    if (good) ok++;
    else failures++;
    console.log(`   base   ${r.symbol.slice(0, 12).padEnd(13)} ${good ? "confirmed" : "NOT CONFIRMED"} · ${usd(r.tookUsd).padStart(9)} · ${c.evidence ?? "no removal found"}${r.funder ? ` · creator funded by ${r.funder.slice(0, 8)}…` : ""}${c.error ? ` · ${c.error}` : ""}`);
    await new Promise((ok2) => setTimeout(ok2, 250));
  }
  console.log(`   ${ok}/${rows.length} pulls confirmed on-chain`);
}

const readdFile = path.join(ROOT, "docs", "census", "readd-check.json");
if (existsSync(readdFile)) {
  const s = (JSON.parse(readFileSync(readdFile, "utf8")) as { summary: { pulls: number; noReadd: number; checkedAt: string } }).summary;
  console.log(`\n5. Put back afterwards (scripts/readd-check.ts, ${s.checkedAt.slice(0, 10)})\n   ${s.noReadd} of ${s.pulls} pulling wallets put nothing back into any pool of the coin`);
}

if (chain.checked) console.log(`\n${chain.confirmed}/${chain.checked} pulls confirmed on-chain overall (recorded cases, live sessions, the census and the Base check)`);
console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
process.exit(failures ? 1 : 0);
