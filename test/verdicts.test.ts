// The verdict logic on a synthetic market served through a fake CoinMarketCap API.
// The real recorded cases (replay.test.ts) cover PULLED and NO_HIDDEN_SELLER; this
// file covers the EXIT verdict, which needs a market built to produce it.
import { describe, expect, it } from "vitest";
import { Cmc, type Fetcher } from "../src/cmc.js";
import { autopsy } from "../src/autopsy.js";

const TOKEN = "Tok1111111111111111111111111111111111111111";
const SOL = "So11111111111111111111111111111111111111112";
const YOU = "You11111111111111111111111111111111111111111";
const FUNDER = "Funder111111111111111111111111111111111111";
const GROUP = ["Grp1111111111111111111111111111111111111111", "Grp2222222222222222222222222222222222222222", "Grp3333333333333333333333333333333333333333"];
const NOW = 1_795_000_000_000;
const H = 3_600_000;

let n = 0;
/** A swap row in the REST list's own format: the token on leg 0, position flag on the token leg. */
const swap = (maker: string, side: "buy" | "sell", usd: number, price: number, ts: number) => ({
  ts: String(ts), tp: side, t0a: TOKEN, t1a: SOL, a0: usd / price, a1: usd / 140, t0pu: price, v: usd, ma: maker, tx: `tx${++n}`, lgid: String(n), h: String(1000 + n), t0pt: side === "buy" ? "open" : "close", ex: false,
});

function market(groupSellsUsd: number) {
  n = 0;
  const t = NOW - 2 * H;
  return [
    // The group buys early and cheap.
    ...GROUP.map((w, i) => swap(w, "buy", 1000, 0.001, t - H + i * 1000)),
    // You buy three times while the group sells into you, and strangers sell a little.
    swap(YOU, "buy", 300, 0.01, t),
    swap(GROUP[0]!, "sell", groupSellsUsd / 3, 0.01, t + 10_000),
    swap(YOU, "buy", 300, 0.011, t + 20_000),
    swap(GROUP[1]!, "sell", groupSellsUsd / 3, 0.011, t + 30_000),
    swap("Stranger11111111111111111111111111111111111", "sell", 500, 0.011, t + 35_000),
    swap(YOU, "buy", 400, 0.012, t + 40_000),
    swap(GROUP[2]!, "sell", groupSellsUsd / 3, 0.012, t + 50_000),
    swap("Stranger22222222222222222222222222222222222", "sell", 500, 0.009, t + 60_000),
  ];
}

type Liq = { lcs: Record<string, unknown>[]; tlu?: number };
function fakeApi(rows: ReturnType<typeof market>, liq: Liq = { lcs: [] }): Fetcher {
  return async (url) => {
    const u = new URL(url);
    const ok = (data: unknown) => ({ status: 200, json: async () => ({ status: { error_code: 0, credit_count: 1 }, data }) });
    if (u.pathname === "/v1/dex/token") return ok({ n: "Test", sym: "TEST", crt: "Creator11111111111111111111111111111111111", fpt: String(NOW - 10 * 24 * H), p: 0.002 });
    if (u.pathname === "/v1/dex/tokens/transactions") {
      const q = u.searchParams;
      const makers = q.get("maker")?.split(",");
      const s = Number(q.get("startTime") ?? 0);
      const e = Number(q.get("endTime") ?? Infinity);
      return ok({ swaps: rows.filter((r) => Number(r.ts) >= s && Number(r.ts) <= e && (!makers || makers.includes(r.ma))) });
    }
    if (u.pathname === "/v1/dex/holders/list") return ok({ holders: GROUP.map((w, i) => ({ walletAddress: w, fundingSource: FUNDER, fundingTime: String((NOW - 30 * 24 * H) / 1000 + i * 600), tags: "{}" })) });
    if (u.pathname === "/v1/dex/holders/detail") return ok({});
    if (u.pathname === "/v1/dex/liquidity-change/list") return ok(liq);
    if (u.pathname === "/v1/exchange/assets") return ok([]);
    return { status: 404, json: async () => ({ status: { error_code: 404, error_message: "not in fake" } }) };
  };
}

const run = (groupSellsUsd: number, liq?: Liq) => autopsy(new Cmc({ key: "test-key-0000", fetcher: fakeApi(market(groupSellsUsd), liq), sleep: async () => {} }), { platform: "solana", token: TOKEN, wallet: YOU, now: NOW });

const CREATOR = "Creator11111111111111111111111111111111111";
/** A liquidity row in the list's own format; tu is negative for a removal. */
const lc = (side: "add" | "remove", usdAmount: number, ts: number, pool = "PoolA") => ({ ts: String(ts), tp: side, m: CREATOR, tu: side === "remove" ? -usdAmount : usdAmount, en: "Test DEX", f: pool, txn: `lc-${side}-${ts}-${pool}`, h: "1" });

describe("the exit verdict (synthetic market)", () => {
  it("names a group funded in one sitting that sold most of what was sold while you bought", async () => {
    const r = await run(3000);
    expect(r.verdict).toBe("EXIT");
    expect(r.groups[0]!.wallets.map((w) => w.wallet).sort()).toEqual([...GROUP].sort());
    expect(r.groups[0]!.shareOfSelling).toBeCloseTo(0.75, 2); // 3000 of 4000 sold in the window
    expect(r.headline).toContain("75% of everything sold came from 3 wallets that look like one person");
    expect(r.headline).toContain("cheaper than you");
    expect(r.groups[0]!.wallets[0]!.reasons[0]).toMatch(/funded by the same wallet/);
    expect(Math.round(r.you.lossUsd)).toBe(Math.round(1000 - r.you.holdingUsd));
  });

  it("does not call it an exit when the group's share of the selling is small", async () => {
    const r = await run(150);
    expect(r.verdict).toBe("NO_HIDDEN_SELLER");
    expect(r.headline).toMatch(/^No single group was selling to you/);
  });

  it("puts your buys and the group's sells on one timeline, in order", async () => {
    const r = await run(3000);
    expect(r.timeline.map((t) => (t.who === "you" ? "you" : "group"))).toEqual(["you", "group", "you", "group", "you", "group"]);
  });
});

describe("pool pulls (synthetic market)", () => {
  const t = NOW - 2 * H;

  it("calls it emptied when the creator takes the liquidity out and does not put it back", async () => {
    const r = await run(150, { lcs: [lc("add", 2000, t - 3 * H), lc("remove", 9000, t + 45_000)], tlu: 3 });
    expect(r.verdict).toBe("PULLED");
    expect(r.insiderAddedUsd).toBe(2000);
    expect(r.insiderReaddedUsd).toBe(0);
    expect(r.headline).toContain("$7,000 more than it had put in");
  });

  it("names both when the pool was emptied and a linked group had also sold into your buys", async () => {
    const r = await run(3000, { lcs: [lc("add", 2000, t - 3 * H), lc("remove", 9000, t + 45_000)], tlu: 3 });
    expect(r.verdict).toBe("PULLED");
    expect(r.exitToo).not.toBeNull();
    expect(r.exitToo!.wallets).toBe(3);
    expect(r.exitToo!.shareOfSelling).toBeCloseTo(0.75, 2);
    expect(r.headline).toMatch(/There was little left to sell into\. Before that, 3 linked wallets made 75% of the selling while you bought, and \$[\d,]+ on the coin\.$/);
    // A pull alone says nothing about selling it did not see.
    const alone = await run(150, { lcs: [lc("add", 2000, t - 3 * H), lc("remove", 9000, t + 45_000)], tlu: 3 });
    expect(alone.exitToo).toBeNull();
    expect(alone.headline).not.toContain("Before that");
  });

  it("does not call it emptied when the same wallet puts most of it back into another pool of the coin", async () => {
    const r = await run(150, { lcs: [lc("add", 2000, t - 3 * H), lc("remove", 9000, t + 45_000), lc("add", 8500, t + 45_000 + 130_000, "PoolB")], tlu: 9000 });
    expect(r.verdict).not.toBe("PULLED");
    expect(r.insiderReaddedUsd).toBe(8500);
    expect(r.notes.join(" ")).toContain("so the liquidity moved; nobody took it");
  });

  it("still calls it emptied when only a sliver comes back", async () => {
    const r = await run(150, { lcs: [lc("remove", 9000, t + 45_000), lc("add", 500, t + 3 * 60_000)], tlu: 600 });
    expect(r.verdict).toBe("PULLED");
    expect(r.insiderReaddedUsd).toBe(500);
  });

  it("counts adds before the first pull as put in, and adds after it as put back, never both", async () => {
    const r = await run(150, { lcs: [lc("add", 1000, t - H), lc("remove", 5000, t + 45_000), lc("add", 300, t + 60 * 60_000)], tlu: 400 });
    expect(r.insiderAddedUsd + r.insiderReaddedUsd).toBe(1300);
    expect(r.insiderAddedUsd).toBe(1000);
  });

  it("values tokens left in an emptied pool at what the pool could pay, not at the last price", async () => {
    const r = await run(150, { lcs: [lc("remove", 9000, t + 45_000)], tlu: 0.0004 });
    expect(r.you.holdingAtPriceUsd).toBeGreaterThan(100);
    expect(r.you.holdingUsd).toBeLessThanOrEqual(0.0002);
    // You put in $1,000 and sold nothing: almost all of it is gone.
    expect(r.you.lossUsd).toBeGreaterThan(999);
    expect(r.notes.join(" ")).toMatch(/can't be sold for that: the coin's pools hold under \$1 in total/);
  });

  it("leaves the holding at the last price when the pools are deep", async () => {
    const r = await run(150, { lcs: [], tlu: 5_000_000 });
    expect(r.you.holdingUsd).toBe(r.you.holdingAtPriceUsd);
  });
});
