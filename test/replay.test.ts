// The whole autopsy, run against real CoinMarketCap answers recorded on 20 Nov 2026.
// No key, no network: a request the recording does not hold fails the test.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Cmc } from "../src/cmc.js";
import { autopsy } from "../src/autopsy.js";
import { ROOT } from "../src/env.js";

async function run(name: string) {
  const dir = path.join(ROOT, "fixtures", name);
  const c = JSON.parse(readFileSync(path.join(dir, "case.json"), "utf8")) as { platform: string; token: string; wallet: string; now: number };
  const cmc = new Cmc({ mode: { kind: "replay", dir } });
  return autopsy(cmc, c);
}

describe("real cases, replayed", () => {
  it("Apocrycoin: the creator emptied the pool 13 minutes after the buyer got in", async () => {
    const r = await run("apocrycoin");
    expect(r.verdict).toBe("PULLED");
    expect(r.token.creator).toBe("GgU3WircqEEJxiNHWZYoYKAKfiNgA4KPX4JPG4Y4BU9z");
    const pull = r.pulls.find((p) => p.byCreator)!;
    expect(Math.round(pull.usd)).toBe(814);
    expect(pull.tx).toMatch(/^3CNxnqfB/);
    expect(r.headline).toContain("13 minutes after your first buy, the coin's creator took $814");
    expect(Math.round(r.you.lossUsd)).toBe(176);
    // Every call is a replayed recording.
    expect(r.calls.every((c) => c.replayed)).toBe(true);
  });

  it("Dot: lost to the market, not to a hidden seller, and says so", async () => {
    const r = await run("dot");
    expect(r.verdict).toBe("NO_HIDDEN_SELLER");
    expect(r.window.sellers).toBe(396);
    expect(r.groups.every((g) => g.shareOfSelling < 0.3)).toBe(true);
    expect(Math.round(r.you.lossUsd)).toBe(185);
  });

  it("ELON on BNB Chain: the creator took $57,460 more than it put in, 7 minutes after the buyer got in", async () => {
    const r = await run("elon");
    expect(r.verdict).toBe("PULLED");
    expect(r.chain.platform).toBe("bsc");
    expect(r.headline).toContain("7 minutes after your first buy, the coin's creator took $85,332");
    expect(r.headline).toContain("$57,460 more than it had put in");
    expect(r.pulls.filter((p) => p.byCreator).length).toBeGreaterThan(0);
  });

  it("FIONA on Solana: the pool was emptied 71 seconds after the buyer's only buy", async () => {
    const r = await run("fiona");
    expect(r.verdict).toBe("PULLED");
    expect(r.headline).toContain("71 seconds after your first buy, the coin's creator took $86,450");
    expect(r.you.stats!.buys).toBe(1);
    expect(r.you.stats!.soldUsd).toBe(0);
  });

  it("FIONA: tokens left in the emptied pool are counted at what it can pay, so the loss is the money put in", async () => {
    const r = await run("fiona");
    expect(r.you.holdingAtPriceUsd).toBeGreaterThan(1500);
    expect(r.poolNowUsd!).toBeLessThan(0.01);
    expect(r.you.holdingUsd).toBeLessThan(0.01);
    expect(Math.round(r.you.lossUsd)).toBe(Math.round(r.you.stats!.boughtUsd - r.you.stats!.soldUsd));
    expect(r.notes.join(" ")).toContain("can't be sold for that");
  });

  it("SLOP on Solana: the creator emptied the pool, and had emptied another coin's seven minutes before", async () => {
    const r = await run("slop");
    expect(r.verdict).toBe("PULLED");
    expect(r.headline).toContain("the coin's creator took $42,899");
    expect(r.insiderReaddedUsd).toBe(0);
    expect(r.creatorHistory.map((p) => p.symbol)).toEqual(["Artificial"]);
    const gapMin = (r.pulls.find((p) => p.byCreator)!.ts - r.creatorHistory[0]!.ts) / 60_000;
    expect(Math.round(gapMin)).toBe(7);
  });

  it("Basecat on Base: the creator emptied the pool 36 minutes after the buyer got in", async () => {
    const r = await run("basecat");
    expect(r.chain.platform).toBe("base");
    expect(r.verdict).toBe("PULLED");
    expect(r.headline).toContain("the coin's creator took $168,848");
    expect(Math.round(r.you.stats!.boughtUsd)).toBe(1409);
    expect(r.you.stats!.soldUsd).toBe(0);
    // Its creator holds nothing, so CoinMarketCap has no funder for it; the chain lookup in data/funders.json does.
    const kin = r.creatorHistory.filter((p) => p.via === "funder");
    expect(kin).toHaveLength(6);
    expect(new Set(kin.map((p) => p.funder))).toEqual(new Set(["0xb34cbf1175e0ec4466fc6f5f2d9c8ee15de57090"]));
  });

  it("IMAGINE on Solana: a real EXIT, the creator and its launch bundle selling into the buyer", async () => {
    const r = await run("imagine");
    expect(r.verdict).toBe("EXIT");
    expect(r.pulls.filter((p) => p.byCreator || p.group)).toHaveLength(0);
    const g = r.groups[0]!;
    expect(g.hasCreator).toBe(true);
    expect(g.shareOfSelling).toBeGreaterThanOrEqual(0.3);
    expect(g.total.realized).toBeGreaterThan(0);
    expect(r.headline).toMatch(/^You weren't unlucky, you were someone's exit\. While you were buying, 65% of everything sold came from the coin's creator and 19 linked wallets\./);
    // Every member is tied by a strong link with its reason, and the bundle tag is within its limit.
    expect(g.wallets.every((w) => w.reasons.length > 0)).toBe(true);
    expect(g.links.filter((l) => l.kind === "cmc_bundler").length).toBeLessThanOrEqual(20);
  });

  it("UOFD on Base: three other creators set up by the same funder had emptied pools the same way", async () => {
    const r = await run("uofd");
    expect(r.verdict).toBe("PULLED");
    expect(r.headline).toContain("the coin's creator took $62,685");
    const kin = r.creatorHistory.filter((p) => p.via === "funder");
    expect(kin.map((p) => p.symbol).sort()).toEqual(["BLESS", "CONCONAI", "SSR"]);
    expect(new Set(kin.map((p) => p.funder))).toEqual(new Set(["0x9bf4ef3459e2d376518ebb36bb992c0b38fc2c11"]));
    expect(kin.every((p) => p.wallet !== r.token.creator)).toBe(true);
  });

  it("a wallet with no trades on the coin is told so, not given a story", async () => {
    const dir = path.join(ROOT, "fixtures", "dot");
    const c = JSON.parse(readFileSync(path.join(dir, "case.json"), "utf8"));
    const cmc = new Cmc({ mode: { kind: "replay", dir } });
    await expect(autopsy(cmc, { ...c, wallet: "not-a-wallet" })).rejects.toThrow(/not a Solana wallet address/);
  });
});
