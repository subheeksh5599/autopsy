// Creator history, the agent surface, and where warnings are sent.
import { MIN_USD, isCounted, isEmptied, tally } from "../src/census-rule.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, modeFromArgs, normAddress, CHAINS, sameAddress } from "../src/env.js";
import { PULLERS_FILE, learnPull, pastPulls, relatedPulls, type PastPull } from "../src/pullers.js";
import { TOOLS, handle } from "../src/mcp.js";
import { PUSHED, message, notifier, type Post } from "../src/notify.js";
import type { Alert } from "../src/watcher.js";

const registry = JSON.parse(readFileSync(PULLERS_FILE, "utf8")) as { pulls: PastPull[]; wallets: number; walletsWithMoreThanOne: number };
const census = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "latest.json"), "utf8")) as { coins: { token: string; pullTx: string | null; pullWallet?: string | null; onchain?: { signedByWallet: boolean; succeeded: boolean; removesLiquidity: boolean } }[] };

const baseCheck = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "base-factory.json"), "utf8")) as { rows: { token: string; pullTx: string | null; creator: string; funder: string | null; onchain: { signedByWallet: boolean; succeeded: boolean; removesLiquidity: boolean } | null }[] };

describe("the census rule", () => {
  it("is one rule: the landing page and the dashboard count coins exactly as src/census-rule.ts does", () => {
    const mirror = "!r.error && (r.sellUsd >= 1000 || (r.buyUsd ?? 0) >= 1000)";
    for (const f of ["landing/scripts/data.mjs", "dashboard/src/pages/Census.tsx"]) expect(readFileSync(path.join(ROOT, f), "utf8"), f).toContain(mirror);
    expect(MIN_USD).toBe(1000);
    const row = { sellUsd: 0, insiderPullUsd: 62_685, netFromPoolUsd: 36_876, topGroupShare: 0, topGroupProfitUsd: 0, minutesToPull: 35 };
    // Base: buyers put money in and never got to sell. Selling alone would not count it.
    expect(isCounted({ ...row, buyUsd: 40_000 })).toBe(true);
    expect(isCounted(row)).toBe(false);
    expect(isEmptied({ ...row, buyUsd: 40_000 })).toBe(true);
    expect(isCounted({ ...row, buyUsd: 999, sellUsd: 999 })).toBe(false);
    expect(isCounted({ ...row, error: "x", buyUsd: 5_000 })).toBe(false);
  });
});

describe("the published census figures", () => {
  it("are the rule applied to the committed rows: 44 of 65 on Solana and BNB Chain, 11 of 29 on Base", () => {
    const main = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "latest.json"), "utf8"));
    const t = tally(main.coins, 2);
    expect([t.poolPulledByInsiders.coins, t.coinsCounted]).toEqual([44, 65]);
    expect(t.poolPulledByInsiders.medianMinutesToPull).toBeCloseTo(12.45, 2);
    expect(t.poolPulledByInsiders.takenFromBuyersUsd).toBe(1_251_556);
    expect(t).toMatchObject({ coinsCounted: main.summary.coinsCounted, poolPulledByInsiders: main.summary.poolPulledByInsiders, rule: main.summary.rule });
    const base = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "base-2026-11-23.json"), "utf8"));
    const b = tally(base.coins, 2);
    expect([b.poolPulledByInsiders.coins, b.coinsCounted]).toEqual([11, 29]);
    expect(b.poolPulledByInsiders.takenFromBuyersUsd).toBe(828_512);
    expect(b).toMatchObject({ coinsCounted: base.summary.coinsCounted, poolPulledByInsiders: base.summary.poolPulledByInsiders });
    expect(tally([], 2).poolPulledByInsiders.share).toBe(0);
  });
});

describe("creator history", () => {
  it("lists only pulls the census or the Base check holds, each confirmed on the chain", () => {
    expect(registry.pulls.length).toBeGreaterThan(0);
    for (const p of registry.pulls) {
      const row = census.coins.find((c) => c.token === p.token && c.pullTx === p.tx);
      const base = baseCheck.rows.find((c) => c.token === p.token && c.pullTx === p.tx);
      expect(row ?? base, p.symbol).toBeDefined();
      const onchain = row ? row.onchain : base!.onchain;
      expect(onchain?.signedByWallet && onchain.succeeded && onchain.removesLiquidity).toBe(true);
      expect(row ? row.pullWallet : base!.creator).toBe(p.wallet);
      if (base) expect(p.funder ?? null).toBe(base.funder);
    }
  });

  it("finds the wallets that emptied more than one coin", () => {
    const counts = new Map<string, number>();
    for (const p of registry.pulls) counts.set(p.wallet, (counts.get(p.wallet) ?? 0) + 1);
    const repeat = [...counts.entries()].filter(([, n]) => n > 1);
    expect(repeat.length).toBe(registry.walletsWithMoreThanOne);
    const [wallet] = repeat[0]!;
    expect(pastPulls("solana", wallet).length).toBe(counts.get(wallet));
  });

  it("matches EVM wallets without case, Solana wallets exactly, and never across chains", () => {
    const rows: PastPull[] = [
      { platform: "bsc", wallet: "0xAbC0000000000000000000000000000000000001", token: "0x1", symbol: "A", usd: 1, addedUsd: 0, ts: 1, minutesAfterLaunch: 1, tx: "t1", source: "census" },
      { platform: "solana", wallet: "SoLWallet1111111111111111111111111111111111", token: "m1", symbol: "B", usd: 1, addedUsd: 0, ts: 2, minutesAfterLaunch: 1, tx: "t2", source: "census" },
    ];
    expect(pastPulls("bsc", "0xabc0000000000000000000000000000000000001", rows)).toHaveLength(1);
    expect(pastPulls("solana", "solwallet1111111111111111111111111111111111", rows)).toHaveLength(0);
    expect(pastPulls("base", "0xabc0000000000000000000000000000000000001", rows)).toHaveLength(0);
    expect(pastPulls("solana", null, rows)).toHaveLength(0);
  });

  it("ties a creator to pulls by other wallets its own funder set up, but never through an exchange wallet", () => {
    const row = (wallet: string, funder: string | null, token: string, ts: number): PastPull => ({ platform: "base", wallet, funder, token, symbol: token.slice(2, 6), usd: 60_000, addedUsd: 25_000, ts, minutesAfterLaunch: 35, tx: `0x${ts}`, source: "census" });
    const F = "0xf000000000000000000000000000000000000001";
    const EX = "0xe000000000000000000000000000000000000001";
    const rows = [row("0xa000000000000000000000000000000000000001", F, "0xc000000000000000000000000000000000000001", 1), row("0xa000000000000000000000000000000000000002", F, "0xc000000000000000000000000000000000000002", 2), row("0xa000000000000000000000000000000000000003", EX, "0xc000000000000000000000000000000000000003", 3), row("0xb000000000000000000000000000000000000009", null, "0xc000000000000000000000000000000000000004", 4)];
    // A new creator funded by F: both of F's earlier creators, marked as the funder's.
    const kin = relatedPulls("base", "0xa000000000000000000000000000000000000009", F.toUpperCase().replace("0X", "0x"), new Set([EX]), rows);
    expect(kin.map((p) => [p.symbol, p.via])).toEqual([["c000", "funder"], ["c000", "funder"]].map(([, v], i) => [rows[i]!.symbol, v]));
    // Funded through an exchange: nobody else.
    expect(relatedPulls("base", "0xa000000000000000000000000000000000000008", EX, new Set([EX]), rows)).toEqual([]);
    // Its own pull counts once, as its own, even when the funder matches too.
    const own = relatedPulls("base", "0xa000000000000000000000000000000000000001", F, new Set([EX]), rows);
    expect(own.filter((p) => p.via === "creator")).toHaveLength(1);
    expect(own.filter((p) => p.via === "funder").map((p) => p.wallet)).toEqual(["0xa000000000000000000000000000000000000002"]);
    // No funder on record: only the wallet's own.
    expect(relatedPulls("base", "0xb000000000000000000000000000000000000009", null, new Set(), rows).map((p) => p.via)).toEqual(["creator"]);
  });

  it("remembers a pull a live autopsy found, once, in the data folder tests are given", () => {
    const p = { platform: "solana", wallet: "Learned111111111111111111111111111111111111", token: "LearnedMint11111111111111111111111111111111", symbol: "NEW", usd: 500, addedUsd: 100, ts: 5, minutesAfterLaunch: 3, tx: "learned-tx" };
    learnPull(p);
    learnPull(p);
    const found = pastPulls("solana", p.wallet);
    expect(found).toHaveLength(1);
    expect(found[0]!.source).toBe("autopsy");
    expect(process.env.AUTOPSY_DATA_DIR).toBeTruthy();
  });
});

const call = (id: number, name: string, args: Record<string, unknown>) => handle({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
const text = (r: Record<string, unknown> | null) => ((r!.result as { content: { text: string }[] }).content[0]!.text);

describe("the MCP server", () => {
  it("answers the handshake and lists four tools", async () => {
    const init = await handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    expect((init!.result as { serverInfo: { name: string } }).serverInfo.name).toBe("autopsy");
    expect(await handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    const list = await handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect((list!.result as { tools: { name: string }[] }).tools.map((t) => t.name)).toEqual(["who_took_my_money", "creator_track_record", "rug_census", "recorded_case"]);
  });

  it("no tool can be handed a URL, a key or anything but addresses, a chain, a number or a case id", () => {
    for (const t of TOOLS) {
      const props = Object.keys((t.inputSchema.properties ?? {}) as Record<string, unknown>);
      expect(props.every((p) => ["chain", "token", "wallet", "top", "id"].includes(p)), t.name).toBe(true);
      expect(t.inputSchema.additionalProperties).toBe(false);
    }
  });

  it("refuses an extra argument however it is named", async () => {
    const r = await call(3, "rug_census", { top: 2, apiKey: "x", url: "https://example.org" });
    expect((r!.result as { isError: boolean }).isError).toBe(true);
    expect(text(r)).toBe("unexpected arguments: apiKey, url");
  });

  it("refuses an address that is not one, before any call is made", async () => {
    const r = await call(4, "who_took_my_money", { chain: "solana", token: "https://example.org/x", wallet: "abc" });
    expect(text(r)).toBe("token is not a Solana address");
    const b = await call(5, "creator_track_record", { chain: "ethereum", wallet: "0x0000000000000000000000000000000000000001" });
    expect(text(b)).toMatch(/^unknown chain "ethereum"/);
  });

  it("replays a recorded case with no network, creator history included", async () => {
    const r = await call(6, "recorded_case", { id: "slop" });
    const out = JSON.parse(text(r)) as { verdict: string; creatorHistory: { symbol: string }[]; source: { replayed: boolean } };
    expect(out.verdict).toBe("PULLED");
    expect(out.creatorHistory.map((p) => p.symbol)).toContain("Artificial");
    expect(out.source.replayed).toBe(true);
  });

  it("rug_census returns the census's own numbers and the put-back check, capped to 25 rows", async () => {
    const c = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "latest.json"), "utf8")) as { summary: { coinsCounted: number; poolPulledByInsiders: { coins: number } } };
    const out = JSON.parse(text(await call(8, "rug_census", { top: 99 }))) as { coinsCounted: number; emptied: { coins: number }; largest: unknown[]; putBackAfterwards: { pulls: number; noReadd: number } | null };
    expect(out.coinsCounted).toBe(c.summary.coinsCounted);
    expect(out.emptied.coins).toBe(c.summary.poolPulledByInsiders.coins);
    expect(out.largest.length).toBe(25);
    expect(out.putBackAfterwards!.noReadd).toBe(out.putBackAfterwards!.pulls);
  });

  it("recorded_case with no id lists the cases; an unknown id says how to find one", async () => {
    const list = JSON.parse(text(await call(9, "recorded_case", {}))) as { cases: { id: string }[] };
    expect(list.cases.map((c) => c.id)).toEqual(expect.arrayContaining(["elon", "slop"]));
    expect(text(await call(10, "recorded_case", { id: "nope" }))).toMatch(/call recorded_case with no id to list them/);
    expect(((await handle({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "nope" } }))!.error as { code: number }).code).toBe(-32602);
    expect((await handle({ jsonrpc: "2.0", id: 12, method: "ping" }))!.result).toEqual({});
  });

  it("answers an unknown method with the JSON-RPC error for it", async () => {
    const r = await handle({ jsonrpc: "2.0", id: 7, method: "resources/list" });
    expect((r!.error as { code: number }).code).toBe(-32601);
  });
});

const alert = (kind: Alert["kind"]): Alert => ({ kind, ts: 1, text: "The coin's creator removed $9,000 of liquidity from the pool.", usd: 9000, group: null, wallets: [], tx: "5abc" });
const snap = { token: { address: "Mint", symbol: "TEST" } as never, chain: { platform: "solana", name: "Solana" } };

describe("warnings to Telegram and webhooks", () => {
  it("sends nothing when nothing is configured", async () => {
    const sent: string[] = [];
    const n = notifier({}, async (u) => (sent.push(u), { ok: true, status: 200 }));
    await n.send(alert("pool_pull"), snap);
    expect(n.targets).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("posts a warning to the Telegram bot API and to an https webhook, with the explorer link", async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const post: Post = async (url, init) => (sent.push({ url, body: JSON.parse(init.body) as Record<string, unknown> }), { ok: true, status: 200 });
    const n = notifier({ TELEGRAM_BOT_TOKEN: "123:abc", TELEGRAM_CHAT_ID: "42", WATCH_WEBHOOK_URL: "https://hooks.example.org/x" }, post);
    await n.send(alert("pool_pull"), snap);
    expect(sent.map((s) => s.url)).toEqual(["https://api.telegram.org/bot123:abc/sendMessage", "https://hooks.example.org/x"]);
    expect(sent[0]!.body.chat_id).toBe("42");
    expect(String(sent[0]!.body.text)).toContain("https://solscan.io/tx/5abc");
    expect(n.targets.join(" ")).not.toContain("123:abc");
  });

  it("only pushes warnings, not the holder's own trade confirmations", async () => {
    const sent: string[] = [];
    const n = notifier({ WATCH_WEBHOOK_URL: "https://hooks.example.org/x" }, async (u) => (sent.push(u), { ok: true, status: 200 }));
    await n.send(alert("you_traded"), snap);
    expect(sent).toEqual([]);
    expect(PUSHED.has("you_traded")).toBe(false);
    expect(PUSHED.has("known_puller")).toBe(true);
  });

  it("refuses a plain-http webhook, and a failed delivery never throws", async () => {
    expect(notifier({ WATCH_WEBHOOK_URL: "http://hooks.example.org/x" }).targets).toEqual([]);
    const n = notifier({ WATCH_WEBHOOK_URL: "https://hooks.example.org/x" }, async () => {
      throw new Error("network down");
    });
    await expect(n.send(alert("pool_pull"), snap)).resolves.toBeUndefined();
  });

  it("writes one message that names the coin, the chain and what happened", () => {
    expect(message(alert("creator_selling"), snap)).toBe("⚠️ TEST on Solana: Creator selling\nThe coin's creator removed $9,000 of liquidity from the pool.\nhttps://solscan.io/tx/5abc");
  });
});

describe("committed data", () => {
  it("the exchange-wallet snapshot holds addresses and nothing else", () => {
    const snap = JSON.parse(readFileSync(path.join(ROOT, "data", "exchange-wallets.json"), "utf8")) as { wallets: string[] };
    expect(snap.wallets.length).toBeGreaterThan(100);
    // Addresses on every chain an exchange holds, folded to lower case: hex, base58, bech32,
    // TON, Hedera "0.0.N", NEAR names, Radix and Canton ids. None is shaped like an API key (a UUID).
    for (const w of snap.wallets) {
      expect(w, w).toMatch(/^[0-9a-z._:-]{8,120}$/);
      expect(w, w).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
    }
  });
});

describe("settings", () => {
  it("reads --replay and --record with or without a folder, and leaves the rest", () => {
    expect(modeFromArgs(["bsc", "--replay=fixtures/elon", "--json"])).toEqual({ mode: { kind: "replay", dir: path.resolve("fixtures/elon") }, rest: ["bsc", "--json"] });
    expect(modeFromArgs(["--record"]).mode).toEqual({ kind: "record", dir: path.join(ROOT, "fixtures", "recorded") });
    expect(modeFromArgs(["a"]).mode).toEqual({ kind: "live" });
  });

  it("checks addresses per chain: EVM in lower case, Solana exactly", () => {
    expect(normAddress(CHAINS.bsc!, " 0xAC1BF2A0EA7A93AB9A1BA9C807612704FE2B1CAB ")).toBe("0xac1bf2a0ea7a93ab9a1ba9c807612704fe2b1cab");
    expect(normAddress(CHAINS.bsc!, "0x123")).toBeNull();
    expect(normAddress(CHAINS.solana!, "EhTiNtw9iHv7WX5YjmRHLgBeLbS288c8tfmH1NGokw8H")).toBe("EhTiNtw9iHv7WX5YjmRHLgBeLbS288c8tfmH1NGokw8H");
    expect(normAddress(CHAINS.solana!, "0OIl")).toBeNull();
    expect(sameAddress("0xABC", "0xabc")).toBe(true);
  });
});
