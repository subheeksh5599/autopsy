// The keyless path: CoinMarketCap's anonymous /public-api, which a judge or a buyer can
// reach with no account. Pinned against the limits measured live on 21 Nov 2026: no key
// header, no startTime/endTime (code 1013), throttles 1022/1011, no exchange endpoint.
import { describe, expect, it } from "vitest";
import { Cmc, CmcError, KEYLESS_BASE, type Fetcher } from "../src/cmc.js";
import { fetchSwaps } from "../src/swaps.js";
import { exchangeWallets } from "../src/sources.js";
import { autopsy } from "../src/autopsy.js";

const TOKEN = "Tok1111111111111111111111111111111111111111";
const SOL = "So11111111111111111111111111111111111111112";
const YOU = "You11111111111111111111111111111111111111111";
const CREATOR = "Creator11111111111111111111111111111111111";
const NOW = Date.now();
const MIN = 60_000;

interface Seen {
  url: URL;
  headers: Record<string, string>;
}

const ok = (data: unknown) => ({ status: 200, json: async () => ({ status: { error_code: 0, credit_count: 1 }, data }) });
const refuse = (status: number, code: number, message: string) => ({ status, json: async () => ({ status: { error_code: code, error_message: message, credit_count: 0 } }) });

let n = 0;
const swap = (maker: string, side: "buy" | "sell", usd: number, ts: number) => ({ ts: String(ts), tp: side, t0a: TOKEN, t1a: SOL, a0: usd / 0.01, a1: usd / 140, t0pu: 0.01, v: usd, ma: maker, tx: `tx${++n}`, lgid: String(n), h: String(1000 + n), ex: false });

/** A fake anonymous tier with the live tier's rules: it refuses dated queries and pages by cursor. */
function anonymous(rows: ReturnType<typeof swap>[], seen: Seen[] = [], extra: (u: URL) => ReturnType<typeof ok> | null = () => null): Fetcher {
  return async (url, init) => {
    const u = new URL(url);
    seen.push({ url: u, headers: (init?.headers ?? {}) as Record<string, string> });
    const more = extra(u);
    if (more) return more;
    const p = u.pathname.replace(/^\/public-api/, "");
    if (p === "/v1/dex/tokens/transactions") {
      if (u.searchParams.has("startTime") || u.searchParams.has("endTime")) return refuse(403, 1013, "Your API Key subscription plan doesn't support historical data access for Dex API.");
      const desc = u.searchParams.get("sortType") === "desc";
      const makers = u.searchParams.get("maker")?.split(",");
      const all = rows.filter((r) => !makers || makers.includes(r.ma)).sort((a, b) => (desc ? Number(b.ts) - Number(a.ts) : Number(a.ts) - Number(b.ts)));
      const from = Number(u.searchParams.get("lastId") ?? 0);
      const page = all.slice(from, from + 100);
      return ok({ swaps: page, lastId: from + 100 < all.length ? String(from + 100) : undefined });
    }
    if (p === "/v1/dex/token") return ok({ n: "Test", sym: "TEST", crt: CREATOR, fpt: String(NOW - 2 * 3_600_000), p: 0.0001 });
    if (p.startsWith("/v1/dex/holders")) return refuse(429, 1022, "You've reached the limit for anonymous access.");
    if (p === "/v1/dex/liquidity-change/list") return ok({ lcs: [{ ts: String(NOW - 50 * MIN), tp: "remove", m: CREATOR, tu: -9000, en: "Test DEX", f: "PoolA", txn: "pull-tx", h: "1" }], tlu: 2 });
    if (p === "/v1/exchange/assets") return refuse(403, 1005, "An API Key is required for this call.");
    return refuse(404, 404, "not in fake");
  };
}

const sleeps: number[] = [];
const keyless = (f: Fetcher) => new Cmc({ keyless: true, fetcher: f, sleep: async (ms) => void sleeps.push(ms) });

describe("keyless: CoinMarketCap's anonymous tier", () => {
  it("sends no key and calls the /public-api surface", async () => {
    const seen: Seen[] = [];
    const cmc = new Cmc({ keyless: true, key: "test-key-0000", fetcher: anonymous([], seen), sleep: async () => {} });
    await cmc.get("/v1/dex/token", { platform: "solana", address: TOKEN });
    expect(seen[0]!.url.href.startsWith(`${KEYLESS_BASE}/v1/dex/token`)).toBe(true);
    expect(Object.keys(seen[0]!.headers).map((h) => h.toLowerCase())).not.toContain("x-cmc_pro_api_key");
    expect(JSON.stringify(seen)).not.toContain("test-key-0000");
  });

  it("refuses to run live with neither a key nor keyless asked for", () => {
    expect(() => new Cmc({})).toThrow(/CMC_API_KEY is not set/);
  });

  it("never sends startTime or endTime, and keeps only the swaps inside the window", async () => {
    n = 0;
    const rows = Array.from({ length: 450 }, (_, i) => swap(i % 2 ? "A1111111111111111111111111111111111111111111" : "B1111111111111111111111111111111111111111111", i % 3 ? "buy" : "sell", 10, NOW - 6 * 86_400_000 + i * MIN));
    const seen: Seen[] = [];
    const start = NOW - 6 * 86_400_000 + 120 * MIN;
    const end = start + 60 * MIN;
    const r = await fetchSwaps(keyless(anonymous(rows, seen)), { platform: "solana", token: TOKEN, start, end });
    expect(seen.every((s) => !s.url.searchParams.has("startTime") && !s.url.searchParams.has("endTime"))).toBe(true);
    expect(r.swaps.length).toBe(61);
    expect(r.swaps.every((s) => s.ts >= start && s.ts <= end)).toBe(true);
    // The window is early in the week, so it walks forward from the oldest swap and stops past the window.
    expect(seen.every((s) => s.url.searchParams.get("sortType") === "asc")).toBe(true);
    expect(seen.length).toBe(2);
  });

  it("walks backwards from the newest swap when the window is recent", async () => {
    n = 0;
    const rows = Array.from({ length: 300 }, (_, i) => swap("A1111111111111111111111111111111111111111111", "buy", 10, NOW - 300 * MIN + i * MIN));
    const seen: Seen[] = [];
    const r = await fetchSwaps(keyless(anonymous(rows, seen)), { platform: "solana", token: TOKEN, start: NOW - 30 * MIN, end: NOW });
    expect(seen[0]!.url.searchParams.get("sortType")).toBe("desc");
    expect(seen.length).toBe(1);
    expect(r.swaps.length).toBeGreaterThanOrEqual(29);
  });

  it("backs off 15 s, then 30 s, when the anonymous tier throttles (1022), and then succeeds", async () => {
    sleeps.length = 0;
    let calls = 0;
    const f: Fetcher = async () => (++calls <= 2 ? refuse(429, 1022, "limit for anonymous access") : ok({ n: "Test" }));
    await keyless(f).get("/v1/dex/token", { platform: "solana", address: TOKEN });
    expect(calls).toBe(3);
    expect(sleeps.filter((ms) => ms >= 15_000)).toEqual([15_000, 30_000]);
  });

  it("uses the committed exchange-wallet snapshot, because the exchange endpoint needs a key", async () => {
    const seen: Seen[] = [];
    const w = await exchangeWallets(keyless(anonymous([], seen)));
    expect(w.size).toBeGreaterThan(100);
    expect(seen.length).toBe(0);
  });

  it("finishes an autopsy with the holder records refused: the pull is still named, and the gap is said", async () => {
    n = 0;
    const rows = [swap(YOU, "buy", 500, NOW - 60 * MIN), swap(YOU, "buy", 500, NOW - 58 * MIN), swap("S1111111111111111111111111111111111111111111", "sell", 40, NOW - 55 * MIN)];
    const r = await autopsy(keyless(anonymous(rows)), { platform: "solana", token: TOKEN, wallet: YOU, now: NOW });
    expect(r.verdict).toBe("PULLED");
    expect(r.pulls[0]!.tx).toBe("pull-tx");
    expect(r.notes.join(" ")).toMatch(/Run with no API key: CoinMarketCap's anonymous tier refused holder records/);
    // Selling into a pool holding $2 pays at most $1 for whatever is left.
    expect(r.you.holdingUsd).toBeLessThanOrEqual(1);
  });

  it("reports a refused call as a CmcError carrying the code, so the server can fall back", async () => {
    const cmc = new Cmc({ key: "test-key-0000", fetcher: async () => refuse(403, 1013, "historical data"), sleep: async () => {} });
    const e = await cmc.get("/v1/dex/tokens/transactions", {}).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CmcError);
    expect((e as CmcError).code).toBe("1013");
  });
});
