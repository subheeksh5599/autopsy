// Prints the busiest coin launched in the last day on a chain, from CoinMarketCap's new-token list.
import { Cmc } from "../src/cmc.js";
import { CHAINS, loadEnv } from "../src/env.js";
loadEnv();
const chain = CHAINS[process.argv[2] ?? "solana"]!;
const c = new Cmc({ key: process.env.CMC_API_KEY });
const d = (await c.post("/v1/dex/new/list", { platformIds: String(chain.platformId), interval: "24h", pageSize: 10, sortBy: "v24h", sortType: "desc" })) as unknown;
const rows = (Array.isArray(d) ? d : Object.values(d as object).find(Array.isArray)) as Record<string, unknown>[];
console.log(String(rows[Number(process.argv[3] ?? 0)]!.addr));
