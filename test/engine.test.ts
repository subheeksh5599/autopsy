import { describe, expect, it } from "vitest";
import { walletStats, sumStats } from "../src/actors.js";
import { findLinks, groupWallets, type HolderFacts } from "../src/cluster.js";
import { normalize, type Swap } from "../src/swaps.js";

// A real swap row from /v1/dex/tokens/transactions (PokéMum on Solana, 20 Nov 2026).
const REAL = {
  ts: "1795165428000", tp: "buy", t0a: "6xBH18ofdG7S5WHo2SYTj4Tq7K6zbXq9QGE1YoNnTC12", t1a: "So11111111111111111111111111111111111111112",
  t0s: "PokéMum", t1s: "SOL", eid: 12313, en: "Meteora DAMM v2", f: "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG",
  a0: 2238.462316, a1: 0.000313908, t0pu: 1.016878942157378e-5, t1pu: 72.51313097956199, v: 0.022762451919532346, qi: 1,
  ma: "EZHZGWrZF4bdDe693Kzv8Bi9yod4wKKMkdLgbbv95KoC", ex: false, txtp: 0, tx: "2mvat7wL7vDNU7B3HmpTJBRs9aG37CcxYhYmDGCjAbq2kHEvowSuFmxWB94pGaN2wvSHrnPsVaL3CuEJGo3aH7BU",
  h: "471680157", txId: "306", lgid: "612040", t0t: true, t1t: false, t0pt: "open", t1pt: "reduce",
};
const TOKEN = REAL.t0a;

describe("reading a swap from the token's side", () => {
  it("reads a real buy: token on the first leg, position opened", () => {
    const s = normalize(REAL, TOKEN)!;
    expect(s).toMatchObject({ side: "buy", maker: REAL.ma, amount: 2238.462316, block: 471680157, exchange: "Meteora DAMM v2" });
    expect(s.usd).toBeCloseTo(0.02276, 4);
    expect(s.amount * s.price).toBeCloseTo(s.usd, 4);
  });

  it("reads the same trade from the other token as a sell", () => {
    const s = normalize(REAL, REAL.t1a)!;
    expect(s.side).toBe("sell");
    expect(s.amount).toBe(0.000313908);
  });

  it("falls back to the pair's flag, flipped for the second leg, when the position flag is missing", () => {
    const { t0pt, t1pt, ...bare } = REAL;
    expect(normalize(bare, TOKEN)!.side).toBe("buy");
    expect(normalize(bare, REAL.t1a)!.side).toBe("sell");
  });

  it("matches EVM addresses whatever their case, and ignores swaps of other tokens", () => {
    const evm = { ...REAL, t0a: "0xAbCdEf0000000000000000000000000000000001", t1a: "0x0000000000000000000000000000000000000002" };
    expect(normalize(evm, "0xabcdef0000000000000000000000000000000001")!.side).toBe("buy");
    expect(normalize(REAL, "SomeOtherToken1111111111111111111111111111")).toBeNull();
  });
});

// Real WebSocket pushes from onchain@transaction (BSC, 20 Nov 2026).
const PUSH_BUY = { pid: 14, f: "0xc35dadb65012ec5796536bd9864ed8773abc74c4", bh: 134672791, tp: "buy", t0a: "0x55d398326f99059ff775485246999027b3197955", t1a: "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", vu: 8.528403651724815, t0pu: 0.999022983090314, t1pu: 569.3084866116191, tx: "0x5d057c964e1eeb09a390eee2d393aec99fb66b2b9eebc738ddc4842fed9c53f5", ts: 1795167596000, qi: 0, ma: "0x0ae5bcc3ab6cbbd0c03ef3c3f099b35928b3ef5b", a0: 8.536744195157148, a1: 0.014980285473142564, tii: 1, lgid: 150, ex: false };
const PUSH_SELL = { pid: 14, f: "0xa0ffb9c1ce1fe56963b0321b32e7a0302114058b", bh: 134672791, tp: "sell", t0a: "0x0e63b9c287e32a05e6b9ab8ee8df88a2760225a9", t1a: "0x55d398326f99059ff775485246999027b3197955", vu: 233.1063748016951, t0pu: 2.660515295477018, t1pu: 0.999022983090314, tx: "0xeefe41cc52554d34679888b5ffc9bad02739a9ce6a2e683945e360033432d832", ts: 1795167596000, qi: 1, ma: "0xf7df7dbd761104dd0543d8246b09c0d41fd2ea66", a0: 87.61700231454606, a1: 233.33434640374207, tii: 0, lgid: 190, ex: false };

describe("reading a WebSocket swap push", () => {
  it("a buy of WBNB with USDT is a buy for WBNB and a sell for USDT", () => {
    expect(normalize(PUSH_BUY, PUSH_BUY.t1a)).toMatchObject({ side: "buy", block: 134672791, amount: 0.014980285473142564 });
    expect(normalize(PUSH_BUY, PUSH_BUY.t0a)!.side).toBe("sell");
    expect(normalize(PUSH_BUY, PUSH_BUY.t1a)!.usd).toBeCloseTo(8.5284, 3);
  });
  it("a sell of PIEVERSE for USDT is a sell for PIEVERSE", () => {
    expect(normalize(PUSH_SELL, PUSH_SELL.t0a)).toMatchObject({ side: "sell", maker: PUSH_SELL.ma, amount: 87.61700231454606 });
    expect(normalize(PUSH_SELL, PUSH_SELL.t1a)!.side).toBe("buy");
  });
});

let n = 0;
const swap = (maker: string, side: "buy" | "sell", amount: number, price: number, extra: Partial<Swap> = {}): Swap => ({
  id: `t${++n}`, ts: 1_000 + n * 1000, tx: `t${n}`, block: n, maker, side, amount, usd: amount * price, price, exchange: "x", pool: "p", excluded: false, ...extra,
});

describe("what each wallet made", () => {
  it("charges each sale the average cost of what was bought before it", () => {
    const s = walletStats([swap("w", "buy", 100, 1), swap("w", "buy", 100, 3), swap("w", "sell", 100, 4)]).get("w")!;
    expect(s.avgBuy).toBe(2);
    expect(s.realized).toBeCloseTo(200); // sold 100 at 4, cost 2 each
    expect(s.partial).toBe(false);
  });

  it("marks a wallet partial when it sells tokens it was not seen buying, and counts only the known part", () => {
    const s = walletStats([swap("w", "buy", 10, 1), swap("w", "sell", 30, 2)]).get("w")!;
    expect(s.partial).toBe(true);
    expect(s.realized).toBeCloseTo(10); // only the 10 tokens with a known cost: 10*2 - 10*1
  });

  it("adds wallets into one group total", () => {
    const st = walletStats([swap("a", "buy", 10, 1), swap("b", "buy", 10, 3), swap("a", "sell", 10, 5)]);
    const t = sumStats([...st.values()]);
    expect(t).toMatchObject({ wallets: 2, boughtUsd: 40, soldUsd: 50 });
    expect(t.realized).toBeCloseTo(40);
  });
});

describe("which wallets are one person", () => {
  const facts = (m: Record<string, Partial<HolderFacts>>) => new Map(Object.entries(m).map(([k, v]) => [k, { fundingSource: null, fundingTime: null, tags: [], ...v }]));
  const base = { creator: null, exchangeWallets: new Set<string>(), swaps: [] as Swap[], firstBlock: null };

  const H = 3_600_000;
  it("links wallets funded by the same wallet in one sitting, and wallets funded by a member", () => {
    const f = facts({ a: { fundingSource: "F", fundingTime: 0 }, b: { fundingSource: "F", fundingTime: H }, c: { fundingSource: "a", fundingTime: 5 * H } });
    const links = findLinks({ ...base, wallets: ["a", "b", "c", "d"], facts: f });
    expect(links.map((l) => l.kind).sort()).toEqual(["funded_by", "same_funder"]);
    const g = groupWallets({ ...base, wallets: ["a", "b", "c", "d"], facts: f });
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ wallets: ["a", "b", "c"], confidence: "strong" });
  });

  it("never links wallets through an exchange wallet", () => {
    const g = groupWallets({ ...base, exchangeWallets: new Set(["0xbinance"]), wallets: ["a", "b"], facts: facts({ a: { fundingSource: "0xBINANCE", fundingTime: 0 }, b: { fundingSource: "0xBinance", fundingTime: 0 } }) });
    expect(g).toEqual([]);
  });

  it("does not link wallets a service funded weeks apart (real case: one Solana funder, 14 wallets, Aug to Oct)", () => {
    const days = [0, 22, 40, 66].map((d) => d * 24 * H);
    const f = facts(Object.fromEntries(days.map((t, i) => [`w${i}`, { fundingSource: "AgmLJB", fundingTime: t }])));
    expect(findLinks({ ...base, wallets: Object.keys(Object.fromEntries(f)), facts: f })).toEqual([]);
  });

  it("splits one funder's wallets into separate setups by time", () => {
    const f = facts({ a: { fundingSource: "F", fundingTime: 0 }, b: { fundingSource: "F", fundingTime: H }, c: { fundingSource: "F", fundingTime: 100 * H }, d: { fundingSource: "F", fundingTime: 101 * H } });
    const g = groupWallets({ ...base, wallets: ["a", "b", "c", "d"], facts: f });
    expect(g.map((x) => x.wallets)).toEqual([["a", "b"], ["c", "d"]]);
  });

  it("ignores CoinMarketCap's bundle tag when it marks too many holders to be one bundle (real case: 102 holders)", () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`h${i}`, { tags: ["tag_initial_bundler"] }]));
    expect(groupWallets({ ...base, wallets: Object.keys(many), facts: facts(many) })).toEqual([]);
  });

  it("joins CoinMarketCap's launch-bundle wallets, and the creator when it is among them", () => {
    const g = groupWallets({ ...base, creator: "dev", wallets: ["x", "y", "dev"], facts: facts({ x: { tags: ["tag_initial_bundler"] }, y: { tags: ["tag_initial_bundler"] } }) });
    expect(g[0]!.wallets).toEqual(["dev", "x", "y"]);
    expect(g[0]!.hasCreator).toBe(true);
  });

  it("never groups wallets on behaviour alone (first-block snipers are strangers)", () => {
    const swaps = [swap("p", "buy", 1, 1, { block: 7 }), swap("q", "buy", 1, 1, { block: 7 }), swap("r", "buy", 1, 1, { block: 9 })];
    expect(findLinks({ ...base, swaps, firstBlock: 7, wallets: ["p", "q", "r"], facts: facts({}) }).map((l) => l.kind)).toEqual(["first_block"]);
    expect(groupWallets({ ...base, swaps, firstBlock: 7, wallets: ["p", "q", "r"], facts: facts({}) })).toEqual([]);
  });

  it("keeps a behaviour link as extra evidence inside a group that funding already formed", () => {
    const swaps = [swap("p", "buy", 1, 1, { block: 7 }), swap("q", "buy", 1, 1, { block: 7 })];
    const g = groupWallets({ ...base, swaps, firstBlock: 7, wallets: ["p", "q"], facts: facts({ p: { fundingSource: "F", fundingTime: 0 }, q: { fundingSource: "F", fundingTime: 1 } }) });
    expect(g[0]!.links.map((l) => l.kind).sort()).toEqual(["first_block", "same_funder"]);
    expect(g[0]!.confidence).toBe("strong");
  });

  it("links repeated same-block sellers only when the shared blocks are most of their sells", () => {
    const together = [11, 12, 13].flatMap((b) => [swap("s1", "sell", 1, 1, { block: b }), swap("s2", "sell", 1, 1, { block: b })]);
    expect(findLinks({ ...base, swaps: together, wallets: ["s1", "s2"], facts: facts({}) }).map((l) => l.kind)).toEqual(["co_sell"]);
    // A busy seller that shares 3 of its 20 blocks with another is coincidence.
    const busy = [...together, ...Array.from({ length: 17 }, (_, i) => swap("s1", "sell", 1, 1, { block: 100 + i })), ...Array.from({ length: 17 }, (_, i) => swap("s2", "sell", 1, 1, { block: 200 + i }))];
    expect(findLinks({ ...base, swaps: busy, wallets: ["s1", "s2"], facts: facts({}) })).toEqual([]);
  });
});

describe("recording and replay", () => {
  it("replays a repeated request's answers in the order they were recorded, then holds the last", async () => {
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { Cmc } = await import("../src/cmc.js");
    const dir = mkdtempSync(join(tmpdir(), "rec-"));
    let n = 0;
    const fetcher = async () => ({ status: 200, json: async () => ({ status: { error_code: 0, credit_count: 1 }, data: { answer: ++n } }) });
    const rec = new Cmc({ key: "test-key-0000", mode: { kind: "record", dir }, fetcher, sleep: async () => {} });
    for (let i = 0; i < 3; i++) await rec.get("/v1/x", { a: 1 });
    const rep = new Cmc({ mode: { kind: "replay", dir } });
    const got = [];
    for (let i = 0; i < 4; i++) got.push(((await rep.get("/v1/x", { a: 1 })) as { answer: number }).answer);
    expect(got).toEqual([1, 2, 3, 3]);
  });

  it("retries CoinMarketCap's busy answers and never records them", async () => {
    const { Cmc, isRetryable } = await import("../src/cmc.js");
    expect(isRetryable(503, null)).toBe(true);
    expect(isRetryable(500, { status: { error_message: "The system is busy, please try again later" } })).toBe(true);
    expect(isRetryable(400, { status: { error_code: "400" } })).toBe(false);
    let calls = 0;
    const fetcher = async () => ({ status: ++calls < 3 ? 503 : 200, json: async () => (calls < 3 ? null : { status: { error_code: 0, credit_count: 1 }, data: { ok: true } }) });
    const c = new Cmc({ key: "test-key-0000", fetcher, sleep: async () => {} });
    expect(await c.get("/v1/y")).toEqual({ ok: true });
    expect(calls).toBe(3);
    expect(c.creditsUsed).toBe(1);
  });

  it("refuses to keep an answer that contains the API key", async () => {
    const { Cmc } = await import("../src/cmc.js");
    const fetcher = async () => ({ status: 200, json: async () => ({ status: { error_code: 0 }, data: { echo: "secret-key-123" } }) });
    await expect(new Cmc({ key: "secret-key-123", fetcher, sleep: async () => {} }).get("/v1/z")).rejects.toThrow(/contains the API key/);
  });
});
