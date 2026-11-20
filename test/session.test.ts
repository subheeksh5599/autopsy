// A real live session, recorded from CoinMarketCap's WebSocket on 20 Nov 2026 as the
// coin launched, played back through the watcher with no key.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Cmc } from "../src/cmc.js";
import { ROOT } from "../src/env.js";
import { Playback, streamFile } from "../src/stream.js";
import { Watcher } from "../src/watcher.js";

async function play(prefix: string) {
  const id = readdirSync(path.join(ROOT, "fixtures")).find((d) => d.startsWith(prefix))!;
  const dir = path.join(ROOT, "fixtures", id);
  const c = JSON.parse(readFileSync(path.join(dir, "watch.json"), "utf8"));
  const src = new Playback(streamFile(dir)!, 0);
  const w = new Watcher(new Cmc({ mode: { kind: "replay", dir } }), src, { platform: c.platform, token: c.token, now: () => c.now, discoverAt: c.now });
  await w.start();
  await src.done;
  const s = w.snapshot();
  w.stop();
  return s;
}

describe("recorded live sessions", () => {
  it("HUBLEND: the creator's $104,341 pool withdrawal raises a pool_pull alert as it streams in", async () => {
    const s = await play("watch-hublend");
    const pull = s.alerts.find((a) => a.kind === "pool_pull")!;
    expect(pull.text).toBe("The coin's creator removed $104,341 of liquidity from the pool.");
    expect(pull.wallets).toEqual([s.token.creator]);
    expect(s.stream.messages).toBeGreaterThan(1000);
  });

  it("AMC: 94 wallets funded by one wallet within seconds are one group with the creator, and their selling is caught", async () => {
    const s = await play("watch-amc");
    const farm = s.groups.find((g) => g.hasCreator)!;
    expect(farm.wallets.length).toBeGreaterThanOrEqual(94);
    expect(farm.reasons).toContain("funded by one wallet in one sitting");
    expect(s.alerts.some((a) => a.kind === "group_selling" && a.group === farm.id && a.usd > 100_000)).toBe(true);
  });
});
