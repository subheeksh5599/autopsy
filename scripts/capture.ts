// Records a short live session for one coin: swaps, liquidity, holder metrics, and
// per-wallet updates for its top holders. Used to build and test the watcher against
// real messages.  npx tsx scripts/capture.ts <chain> <token> <seconds> <out.jsonl.gz>
import { Cmc } from "../src/cmc.js";
import { CHAINS, loadEnv } from "../src/env.js";
import { topHolders } from "../src/sources.js";
import { Stream } from "../src/stream.js";

loadEnv();
const [c = "solana", token, secs = "60", out = "capture.jsonl.gz"] = process.argv.slice(2);
const chain = CHAINS[c]!;
const cmc = new Cmc({ key: process.env.CMC_API_KEY });
const holders = (await topHolders(cmc, chain.platform, token!)).slice(0, 40).map((h) => h.wallet);
const s = new Stream(process.env.CMC_API_KEY!, { record: out });
const kinds = new Map<string, number>();
s.onPush((p) => {
  const k = `${p.channel}${p.data.tp ? `:${String(p.data.tp)}` : ""}`;
  kinds.set(k, (kinds.get(k) ?? 0) + 1);
});
const pid = chain.platformId;
s.subscribe([
  { channel: "onchain@transaction", params: { platform_id: pid, address: [token] } },
  { channel: "onchain@liquidity_event", params: { platform_id: pid, address: [token] } },
  { channel: "onchain@holders_metrics", params: { platform_id: pid, address: [token] } },
  { channel: "onchain@holder_wallet_update", params: { platform_id: pid, wallet_address: holders } },
]);
await new Promise((r) => setTimeout(r, Number(secs) * 1000));
s.close();
console.log(JSON.stringify({ ...s.stats, kinds: Object.fromEntries(kinds) }, null, 2));
