// Prints coins on a chain that traded most in the last few minutes (from CoinMarketCap's trending list,
// checked against the live swap list), so a live watch has something to watch.
import { Cmc } from "../src/cmc.js";
import { CHAINS, loadEnv } from "../src/env.js";
import { fetchSwaps } from "../src/swaps.js";
loadEnv();
const chain = CHAINS[process.argv[2] ?? "bsc"]!;
const c = new Cmc({ key: process.env.CMC_API_KEY });
const d = (await c.post("/v1/dex/tokens/trending/list", { platformIds: String(chain.platformId), interval: "5m", pageSize: 15 })) as unknown;
const rows = (Array.isArray(d) ? d : Object.values((d ?? {}) as object).find(Array.isArray) ?? []) as Record<string, unknown>[];
const out: [number, string, string][] = [];
for (const r of rows.slice(0, 10)) {
  const addr = String(r.addr ?? r.a ?? "");
  if (!addr) continue;
  const s = await fetchSwaps(c, { platform: chain.platform, token: addr, start: Date.now() - 180_000, end: Date.now(), maxPages: 1 });
  out.push([s.swaps.length, String(r.sym ?? r.s ?? ""), addr]);
}
for (const [n, sym, a] of out.sort((x, y) => y[0] - x[0])) console.log(n, sym, a);
