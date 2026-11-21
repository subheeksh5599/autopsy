// The watcher's alert rules, driven by stream messages shaped like the real ones
// CoinMarketCap pushed on 20 Nov 2026, through a fake source.
import { describe, expect, it } from "vitest";
import { Cmc } from "../src/cmc.js";
import { CHAINS } from "../src/env.js";
import type { Discovery } from "../src/discover.js";
import type { Push, Source, StreamStats } from "../src/stream.js";
import { Watcher, type Alert } from "../src/watcher.js";

const TOKEN = "TokenMint1111111111111111111111111111111111";
const SOL = "So11111111111111111111111111111111111111112";
const CREATOR = "Creator11111111111111111111111111111111111";
const [A, B, C] = ["WalletA111111111111111111111111111111111111", "WalletB111111111111111111111111111111111111", "WalletC111111111111111111111111111111111111"];

class FakeSource implements Source {
  readonly stats: StreamStats = { connected: true, messages: 0, credits: 0, subscriptions: 0, reconnects: 0, errors: [], lastMessageAt: null };
  subs: unknown[] = [];
  private fns: ((p: Push) => void)[] = [];
  subscribe(s: unknown[]) {
    this.subs.push(...s);
  }
  onPush(f: (p: Push) => void) {
    this.fns.push(f);
  }
  onStatus() {}
  close() {}
  push(channel: string, data: Record<string, unknown>) {
    this.stats.messages++;
    for (const f of this.fns) f({ channel, params: {}, data, ts: Number(data.ts) });
  }
}

const T0 = 1_795_167_000_000;
function discovery(): Discovery {
  return {
    chain: CHAINS.solana!,
    token: { address: TOKEN, name: "Test", symbol: "TEST", creator: CREATOR, firstTradeAt: T0 - 600_000, priceUsd: 0.001, liquidityUsd: 20_000, marketCapUsd: 1e6, logo: null },
    groups: [{ id: "WalletA", wallets: [A, B, C], links: [{ a: A, b: B, kind: "same_funder", detail: "F" }, { a: B, b: C, kind: "same_funder", detail: "F" }], confidence: "strong", hasCreator: false }],
    facts: new Map(),
    launch: [],
    recent: [],
    liquidity: [],
    firstBlock: null,
  };
}

// A sell of TEST for SOL, in the stream's own format (token on leg 0, target leg tii 0).
const sell = (maker: string, usd: number, ts: number, n: number) => ({ pid: 16, tp: "sell", t0a: TOKEN, t1a: SOL, vu: usd, t0pu: 0.001, a0: usd / 0.001, a1: usd / 140, tx: `tx${n}`, iix: n, ts, qi: 1, tii: 0, ma: maker, bh: 1000 + n, ex: false });

async function setup() {
  const src = new FakeSource();
  let now = T0;
  const w = new Watcher(new Cmc({ mode: { kind: "replay", dir: "/nonexistent" } }), src, { platform: "solana", token: TOKEN, alertUsd: 500, now: () => now });
  const alerts: Alert[] = [];
  w.on("alert", (a: Alert) => alerts.push(a));
  await w.start(discovery());
  return { src, w, alerts, tick: (ms: number) => (now += ms) };
}

describe("live alerts", () => {
  it("subscribes to the coin's swaps, liquidity and holder metrics, and to every group wallet and the creator", async () => {
    const { src } = await setup();
    const chans = (src.subs as { channel: string; params: { wallet_address?: string[] } }[]).map((s) => s.channel);
    expect(chans).toEqual(["onchain@transaction", "onchain@liquidity_event", "onchain@holders_metrics", "onchain@holder_wallet_update"]);
    expect((src.subs[3] as { params: { wallet_address: string[] } }).params.wallet_address.sort()).toEqual([A, B, C, CREATOR].sort());
  });

  it("alerts when a linked group sells past the threshold, once per window", async () => {
    const { src, alerts } = await setup();
    src.push("onchain@transaction", sell(A, 200, T0 + 1000, 1));
    expect(alerts).toHaveLength(0);
    src.push("onchain@transaction", sell(B, 400, T0 + 2000, 2));
    expect(alerts.map((a) => a.kind)).toEqual(["group_selling"]);
    expect(alerts[0]!.text).toContain("$600 from 2 wallets");
    src.push("onchain@transaction", sell(C, 900, T0 + 3000, 3));
    expect(alerts).toHaveLength(1);
  });

  it("ignores sells by wallets outside the groups, and counts a duplicate push once", async () => {
    const { src, alerts, w } = await setup();
    src.push("onchain@transaction", sell("Stranger111111111111111111111111111111111", 5000, T0 + 1000, 1));
    src.push("onchain@transaction", sell(A, 300, T0 + 2000, 2));
    src.push("onchain@transaction", sell(A, 300, T0 + 2000, 2));
    expect(alerts).toHaveLength(0);
    expect(w.snapshot().groups[0]!.soldUsd).toBe(300);
  });

  it("alerts when the creator removes liquidity", async () => {
    const { src, alerts } = await setup();
    src.push("onchain@liquidity_event", { pid: 16, ts: T0 + 5000, tp: "remove", vu: -814, ma: CREATOR, tx: "pull1", t0a: TOKEN, t1a: SOL });
    expect(alerts.map((a) => a.kind)).toEqual(["pool_pull"]);
    expect(alerts[0]!.text).toBe("The coin's creator removed $814 of liquidity from the pool.");
  });

  it("alerts when a stranger removes a large share of the pool, but not a small one", async () => {
    const { src, alerts } = await setup();
    src.push("onchain@liquidity_event", { ts: T0 + 1000, tp: "remove", vu: -300, ma: "Small1111111111111111111111111111111111111", tx: "r1" });
    expect(alerts).toHaveLength(0);
    src.push("onchain@liquidity_event", { ts: T0 + 2000, tp: "remove", vu: -9000, ma: "Big11111111111111111111111111111111111111", tx: "r2" });
    expect(alerts[0]!.text).toBe("A wallet removed $9,000 of liquidity from the pool.");
  });

  it("alerts when the launch-bundle wallets' share of supply falls by a quarter", async () => {
    const { src, alerts, w } = await setup();
    const bal = (thp: number, ts: number) => ({ pid: 16, a: TOKEN, tp: "tag_balance", ts, th: { tag_initial_bundler: { tb: 1, thp, hc: 4 }, tag_dev: { tb: 0, thp: 2.5, hc: 1 } } });
    src.push("onchain@holders_metrics", bal(12, T0 + 1000));
    src.push("onchain@holders_metrics", bal(10, T0 + 2000));
    expect(alerts).toHaveLength(0);
    src.push("onchain@holders_metrics", bal(8.9, T0 + 3000));
    expect(alerts[0]!.kind).toBe("bundle_exit");
    expect(w.snapshot().devShare).toBe(2.5);
  });

  it("does not alert on a creator sale too small to matter", async () => {
    const { src, alerts } = await setup();
    src.push("onchain@transaction", sell(CREATOR, 0.4, T0 + 1000, 1));
    expect(alerts).toHaveLength(0);
    src.push("onchain@transaction", sell(CREATOR, 900, T0 + 2000, 2));
    expect(alerts.map((a) => a.kind)).toEqual(["creator_selling"]);
  });

  it("stops itself at its credit cap", async () => {
    const src = new FakeSource();
    const w = new Watcher(new Cmc({ mode: { kind: "replay", dir: "/nonexistent" } }), src, { platform: "solana", token: TOKEN, creditCap: 1, now: () => T0 });
    let spent = 0;
    w.on("budget", (c: number) => (spent = c));
    await w.start(discovery());
    src.stats.credits = 0.5;
    src.push("onchain@transaction", sell(A, 10, T0 + 1000, 1));
    expect(spent).toBe(0);
    src.stats.credits = 1.2;
    src.push("onchain@transaction", sell(A, 10, T0 + 2000, 2));
    expect(spent).toBeCloseTo(1.2);
  });

  it("reads realised profit for group wallets from the per-wallet stream, for this coin only", async () => {
    const { src, w } = await setup();
    src.push("onchain@holder_wallet_update", { pid: 16, wa: A, tp: "pnl_stats", a: TOKEN, ts: T0, rpnl: 1500 });
    src.push("onchain@holder_wallet_update", { pid: 16, wa: B, tp: "pnl_stats", a: TOKEN, ts: T0, rpnl: 700 });
    src.push("onchain@holder_wallet_update", { pid: 16, wa: A, tp: "pnl_stats", a: "OtherToken", ts: T0, rpnl: 99999 });
    src.push("onchain@holder_wallet_update", { pid: 16, wa: A, tp: "token_balance", a: TOKEN, ts: T0, b: 1234 });
    const g = w.snapshot().groups[0]!;
    expect(g.realizedUsd).toBe(2200);
    expect(g.balances[A]).toBe(1234);
  });
});

describe("a creator with a record", () => {
  it("warns before anything trades when the coin's creator has emptied pools before", async () => {
    const registry = (await import("../src/pullers.js")).pastPulls;
    const serial = "B4FdybSLQhrNhHGwDkza4uwxWgXS7x1AzN47AumAzaTW";
    expect(registry("solana", serial).length).toBe(2);
    const src = new FakeSource();
    const w = new Watcher(new Cmc({ mode: { kind: "replay", dir: "/nonexistent" } }), src, { platform: "solana", token: TOKEN, alertUsd: 500, now: () => T0 });
    const alerts: Alert[] = [];
    w.on("alert", (a: Alert) => alerts.push(a));
    const d = discovery();
    d.token = { ...d.token, creator: serial };
    await w.start(d);
    expect(alerts[0]!.kind).toBe("known_puller");
    expect(alerts[0]!.text).toMatch(/^This coin's creator has emptied 2 pools before: \$[\d,]+ out of ZOL, PLEB/);
  });

  it("stays quiet for a creator with no record", async () => {
    const { alerts } = await setup();
    expect(alerts.filter((a) => a.kind === "known_puller")).toEqual([]);
  });
});
