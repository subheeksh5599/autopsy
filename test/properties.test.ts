// Properties that must hold for every input, not only the cases we thought of.
// fast-check generates thousands of markets and funding graphs and shrinks any failure
// to the smallest one.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BURST_MS, STRONG, groupWallets, type HolderFacts } from "../src/cluster.js";
import { Cmc, type Fetcher } from "../src/cmc.js";
import { autopsy, MOVED_SHARE, PULL_MIN_USD } from "../src/autopsy.js";

const wallet = (i: number) => `W${String(i).padStart(3, "0")}${"1".repeat(40)}`.slice(0, 44);
const funder = (i: number) => `F${String(i).padStart(3, "0")}${"1".repeat(40)}`.slice(0, 44);

/** A random funding graph: wallets funded by a few funders at random times, some by exchanges, some not at all. */
const graph = fc.record({
  wallets: fc.integer({ min: 2, max: 40 }),
  funded: fc.array(fc.record({ w: fc.nat(39), f: fc.nat(6), at: fc.integer({ min: 0, max: 48 * 3_600_000 }) }), { maxLength: 60 }),
  exchanges: fc.uniqueArray(fc.nat(6), { maxLength: 3 }),
  creator: fc.option(fc.nat(39), { nil: null }),
});

describe("grouping (generated funding graphs)", () => {
  it("never puts a wallet in two groups, never makes a group of one, and ties every member by a strong link", () => {
    fc.assert(
      fc.property(graph, (g) => {
        const facts = new Map<string, HolderFacts>();
        for (const x of g.funded) if (x.w < g.wallets) facts.set(wallet(x.w), { fundingSource: funder(x.f), fundingTime: 1_790_000_000_000 + x.at, tags: [] });
        const groups = groupWallets({
          wallets: Array.from({ length: g.wallets }, (_, i) => wallet(i)),
          facts,
          creator: g.creator !== null && g.creator < g.wallets ? wallet(g.creator) : null,
          exchangeWallets: new Set(g.exchanges.map((e) => funder(e).toLowerCase())),
          swaps: [],
          firstBlock: null,
        });
        const seen = new Set<string>();
        for (const gr of groups) {
          expect(gr.wallets.length).toBeGreaterThanOrEqual(2);
          for (const w of gr.wallets) {
            expect(seen.has(w)).toBe(false);
            seen.add(w);
            expect(gr.links.some((l) => STRONG.has(l.kind) && (l.a === w || l.b === w))).toBe(true);
          }
          for (const l of gr.links) {
            // An exchange funds strangers: it never ties anyone together.
            if (l.kind === "same_funder") {
              expect(g.exchanges.map((e) => funder(e)).includes(l.detail)).toBe(false);
              expect(l.gapMs ?? Infinity).toBeLessThanOrEqual(BURST_MS);
            }
          }
        }
      }),
      { numRuns: 2000 },
    );
  });

  it("gives the same groups for the same facts, whatever order the wallets arrive in", () => {
    fc.assert(
      fc.property(graph, fc.nat(), (g, seed) => {
        const facts = new Map<string, HolderFacts>();
        for (const x of g.funded) if (x.w < g.wallets) facts.set(wallet(x.w), { fundingSource: funder(x.f), fundingTime: 1_790_000_000_000 + x.at, tags: [] });
        const ws = Array.from({ length: g.wallets }, (_, i) => wallet(i));
        const shuffled = [...ws].sort((a, b) => ((a.charCodeAt(1) * 31 + seed) % 97) - ((b.charCodeAt(1) * 31 + seed) % 97) || a.localeCompare(b));
        const run = (list: string[]) => groupWallets({ wallets: list, facts, creator: null, exchangeWallets: new Set(), swaps: [], firstBlock: null }).map((x) => [...x.wallets].sort().join(",")).sort();
        expect(run(shuffled)).toEqual(run(ws));
      }),
      { numRuns: 1000 },
    );
  });
});

// --- the pull verdict on generated pool histories ---------------------------------

const TOKEN = "Tok1111111111111111111111111111111111111111";
const SOL = "So11111111111111111111111111111111111111112";
const YOU = "You11111111111111111111111111111111111111111";
const CREATOR = "Creator11111111111111111111111111111111111";
const NOW = 1_795_000_000_000;
const MIN = 60_000;
const T = NOW - 3 * 3_600_000;

function api(you: { usd: number; at: number }[], liq: { side: "add" | "remove"; usd: number; at: number; pool: number }[], tlu: number): Fetcher {
  let n = 0;
  const swaps = you.map((b) => ({ ts: String(T + b.at * MIN), tp: "buy", t0a: TOKEN, t1a: SOL, a0: b.usd / 0.01, a1: b.usd / 140, t0pu: 0.01, v: b.usd, ma: YOU, tx: `s${++n}`, lgid: String(n), h: String(n), ex: false }));
  const lcs = liq.map((l, i) => ({ ts: String(T + l.at * MIN), tp: l.side, m: CREATOR, tu: l.side === "remove" ? -l.usd : l.usd, en: "DEX", f: `Pool${l.pool}`, txn: `l${i}`, h: String(i) }));
  return async (url) => {
    const u = new URL(url);
    const ok = (data: unknown) => ({ status: 200, json: async () => ({ status: { error_code: 0, credit_count: 1 }, data }) });
    if (u.pathname === "/v1/dex/token") return ok({ n: "T", sym: "T", crt: CREATOR, fpt: String(NOW - 10 * 86_400_000), p: 0.005 });
    if (u.pathname === "/v1/dex/tokens/transactions") {
      const s = Number(u.searchParams.get("startTime") ?? 0);
      const e = Number(u.searchParams.get("endTime") ?? Infinity);
      const makers = u.searchParams.get("maker")?.split(",");
      return ok({ swaps: swaps.filter((r) => Number(r.ts) >= s && Number(r.ts) <= e && (!makers || makers.includes(r.ma))) });
    }
    if (u.pathname === "/v1/dex/liquidity-change/list") return ok({ lcs, tlu });
    if (u.pathname.startsWith("/v1/dex/holders")) return ok({});
    if (u.pathname === "/v1/exchange/assets") return ok([]);
    return { status: 404, json: async () => ({ status: { error_code: 404, error_message: "not in fake" } }) };
  };
}

const market = fc.record({
  you: fc.array(fc.record({ usd: fc.integer({ min: 10, max: 5000 }), at: fc.integer({ min: 0, max: 20 }) }), { minLength: 1, maxLength: 4 }),
  liq: fc.array(fc.record({ side: fc.constantFrom("add" as const, "remove" as const), usd: fc.integer({ min: 1, max: 50_000 }), at: fc.integer({ min: -60, max: 120 }), pool: fc.nat(2) }), { maxLength: 8 }),
  tlu: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 1e6, noNaN: true })),
});

describe("the pull verdict (generated pool histories)", () => {
  it("says PULLED exactly when the creator took out at least the minimum after your first buy and did not put most of it back", async () => {
    const seen = { pulled: 0, notPulled: 0, movedBack: 0 };
    await fc.assert(
      fc.asyncProperty(market, async (m) => {
        const r = await autopsy(new Cmc({ key: "test-key-0000", fetcher: api(m.you, m.liq, m.tlu), sleep: async () => {} }), { platform: "solana", token: TOKEN, wallet: YOU, now: NOW });
        const firstBuy = T + Math.min(...m.you.map((b) => b.at)) * MIN;
        const pulls = m.liq.filter((l) => l.side === "remove" && T + l.at * MIN >= firstBuy);
        const pulled = pulls.reduce((n, l) => n + l.usd, 0);
        const firstPull = Math.min(...pulls.map((l) => T + l.at * MIN));
        const back = m.liq.filter((l) => l.side === "add" && T + l.at * MIN > firstPull).reduce((n, l) => n + l.usd, 0);
        const expected = pulled >= PULL_MIN_USD && back < MOVED_SHARE * pulled;
        expect(r.verdict === "PULLED").toBe(expected);
        if (expected) seen.pulled++;
        else seen.notPulled++;
        if (pulled >= PULL_MIN_USD && !expected) seen.movedBack++;
        // Put in before and put back after are disjoint and never more than every add.
        const adds = m.liq.filter((l) => l.side === "add").reduce((n, l) => n + l.usd, 0);
        expect(r.insiderAddedUsd + r.insiderReaddedUsd).toBeLessThanOrEqual(adds + 1e-6);
        // What you hold is never valued above the last price or above what the pools could pay.
        expect(r.you.holdingUsd).toBeLessThanOrEqual(r.you.holdingAtPriceUsd + 1e-9);
        expect(r.you.holdingUsd).toBeLessThanOrEqual(m.tlu / 2 + 1e-9);
        const s = r.you.stats!;
        expect(r.you.lossUsd).toBeCloseTo(s.boughtUsd - s.soldUsd - r.you.holdingUsd, 6);
      }),
      { numRuns: 300 },
    );
    // The generator must reach every branch, or the property proves nothing.
    expect(seen.pulled).toBeGreaterThan(20);
    expect(seen.notPulled).toBeGreaterThan(20);
    expect(seen.movedBack).toBeGreaterThan(3);
  });
});
