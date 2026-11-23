// Autopsy as tools for an AI agent: a Model Context Protocol server over stdio.
// Newline-delimited JSON-RPC 2.0, Node's standard library only.
//
//   claude mcp add autopsy -- npx tsx /path/to/autopsy/src/mcp.ts
//
// The model chooses which coin and wallet to look at; the tools decide what is true.
// Every figure in an answer comes from CoinMarketCap rows or the chain, never from the model.
// No tool takes a URL or a credential, and nothing is sent anywhere but CoinMarketCap.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { Cmc } from "./cmc.js";
import { autopsy, type Report } from "./autopsy.js";
import { CHAINS, ROOT, loadEnv, normAddress } from "./env.js";
import { pastPulls } from "./pullers.js";
import { isEmptied, type CensusRow } from "./census-rule.js";

loadEnv();
const key = process.env.CMC_KEYLESS === "1" ? "" : (process.env.CMC_API_KEY ?? "");
const FIXTURES = path.join(ROOT, "fixtures");
export const SERVER_INFO = { name: "autopsy", version: "1.0.0" };

type Json = Record<string, unknown>;
interface Tool {
  name: string;
  description: string;
  inputSchema: Json;
  run(args: Json): Promise<Json>;
}

const chainArg = { type: "string", enum: Object.keys(CHAINS), description: "solana, bsc (BNB Chain) or base" };

/** Arguments are checked against each chain's address format before anything is called. */
function address(chain: string, value: unknown, what: string): string {
  const c = CHAINS[chain];
  if (!c) throw new ToolError(`unknown chain "${chain}": use ${Object.keys(CHAINS).join(", ")}`);
  const a = typeof value === "string" ? normAddress(c, value) : null;
  if (!a) throw new ToolError(`${what} is not a ${c.name} address`);
  return typeof value === "string" && !c.evm ? value.trim() : a;
}

class ToolError extends Error {}

/** What an agent needs from a report: the verdict, the sentence, and the rows behind it. */
export function summarise(r: Report): Json {
  return {
    verdict: r.verdict,
    headline: r.headline,
    coin: { chain: r.chain.name, symbol: r.token.symbol, address: r.token.address, creator: r.token.creator },
    you: r.you.stats ? { boughtUsd: Math.round(r.you.stats.boughtUsd), soldUsd: Math.round(r.you.stats.soldUsd), notGotBackUsd: Math.round(Math.max(0, r.you.stats.boughtUsd - r.you.stats.soldUsd)), holdingUsd: Math.round(r.you.holdingUsd) } : null,
    pulls: r.pulls.filter((p) => p.byCreator || p.group).map((p) => ({ at: new Date(p.ts).toISOString(), usd: Math.round(p.usd), by: p.byCreator ? "creator" : `group ${p.group}`, wallet: p.wallet, tx: p.tx, explorer: CHAINS[r.chain.platform]!.tx(p.tx) })),
    putInBeforeUsd: Math.round(r.insiderAddedUsd),
    putBackAfterUsd: Math.round(r.insiderReaddedUsd),
    alsoSoldIntoYou: r.exitToo ? { wallets: r.exitToo.wallets, hasCreator: r.exitToo.hasCreator, shareOfSellingWhileYouBought: Number(r.exitToo.shareOfSelling.toFixed(3)), soldUsd: Math.round(r.exitToo.soldUsd), madeUsd: Math.round(r.exitToo.realizedUsd) } : null,
    creatorHistory: r.creatorHistory.map((p) => ({ symbol: p.symbol, token: p.token, tookUsd: p.usd, at: new Date(p.ts).toISOString(), tx: p.tx, by: p.via === "creator" ? "this creator" : `another wallet set up by this creator's funder (${p.funder})`, wallet: p.wallet })),
    linkedGroups: r.groups.map((g) => ({ wallets: g.wallets.length, hasCreator: g.hasCreator, shareOfSellingWhileYouBought: Number(g.shareOfSelling.toFixed(3)), evidence: [...new Set(g.wallets.flatMap((w) => w.reasons))].slice(0, 6) })),
    notes: r.notes,
    source: { calls: r.calls.length, credits: r.credits, replayed: r.calls.length > 0 && r.calls.every((c) => c.replayed), ranAt: r.ranAt },
  };
}

function recordedCases(): { id: string; platform: string; token: string; wallet: string; now: number }[] {
  if (!existsSync(FIXTURES)) return [];
  return readdirSync(FIXTURES)
    .filter((id) => existsSync(path.join(FIXTURES, id, "case.json")))
    .sort()
    .map((id) => ({ id, ...(JSON.parse(readFileSync(path.join(FIXTURES, id, "case.json"), "utf8")) as { platform: string; token: string; wallet: string; now: number }) }));
}

export const TOOLS: Tool[] = [
  {
    name: "who_took_my_money",
    description:
      "Autopsy of a meme coin someone lost money on. Give the chain, the coin's address and the wallet that bought it. Returns a verdict (PULLED: the creator or linked wallets emptied the pool; EXIT: linked wallets sold into the buyer; NO_HIDDEN_SELLER; NOT_FOUND; NO_BUYS), one plain sentence, and the transactions behind it. Reads live CoinMarketCap on-chain data; takes 20 s with a key, a minute or two without.",
    inputSchema: { type: "object", properties: { chain: chainArg, token: { type: "string", description: "the coin's contract or mint address" }, wallet: { type: "string", description: "the wallet that bought it" } }, required: ["chain", "token", "wallet"], additionalProperties: false },
    async run(a) {
      const chain = String(a.chain);
      const token = address(chain, a.token, "token");
      const wallet = address(chain, a.wallet, "wallet");
      const r = await autopsy(key ? new Cmc({ key }) : new Cmc({ keyless: true }), { platform: chain, token, wallet });
      return summarise(r);
    },
  },
  {
    name: "creator_track_record",
    description: "Has this wallet emptied a coin's pool before? Returns every pull on record by it (from Autopsy's census of new coins and earlier autopsies), each with its on-chain transaction. Instant; no API call.",
    inputSchema: { type: "object", properties: { chain: chainArg, wallet: { type: "string", description: "usually a coin's creator" } }, required: ["chain", "wallet"], additionalProperties: false },
    async run(a) {
      const chain = String(a.chain);
      const wallet = address(chain, a.wallet, "wallet");
      const rows = pastPulls(chain, wallet);
      return { wallet, pullsOnRecord: rows.length, pulls: rows.map((p) => ({ symbol: p.symbol, token: p.token, putInUsd: p.addedUsd, tookUsd: p.usd, minutesAfterLaunch: p.minutesAfterLaunch, at: new Date(p.ts).toISOString(), tx: p.tx, explorer: CHAINS[chain]!.tx(p.tx), seenBy: p.source })) };
    },
  },
  {
    name: "rug_census",
    description: "How often new meme coins get emptied: the latest census of coins CoinMarketCap listed as new, read trade by trade. Returns the headline numbers and the largest pulls, each confirmed on-chain. Instant; no API call.",
    inputSchema: { type: "object", properties: { top: { type: "integer", minimum: 1, maximum: 25, description: "how many of the largest pulls to list (default 5)" } }, additionalProperties: false },
    async run(a) {
      const c = JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "latest.json"), "utf8")) as { summary: Json & { poolPulledByInsiders: Json; onchain?: Json }; coins: Json[] };
      const top = Math.min(25, Math.max(1, Number(a.top ?? 5) || 5));
      const pulled = (c.coins as { error?: string; sellUsd: number; insiderPullUsd: number; netFromPoolUsd: number; symbol: string; chain: string; token: string; minutesToPull: number | null; pullTx: string | null }[])
        .filter((r) => isEmptied(r as unknown as CensusRow))
        .sort((x, y) => y.netFromPoolUsd - x.netFromPoolUsd);
      const readd = existsSync(path.join(ROOT, "docs", "census", "readd-check.json")) ? (JSON.parse(readFileSync(path.join(ROOT, "docs", "census", "readd-check.json"), "utf8")) as { summary: Json }).summary : null;
      return {
        ranAt: c.summary.ranAt,
        coinsCounted: c.summary.coinsCounted,
        emptied: c.summary.poolPulledByInsiders,
        confirmedOnChain: c.summary.onchain ?? null,
        putBackAfterwards: readd,
        largest: pulled.slice(0, top).map((r) => ({ symbol: r.symbol, chain: r.chain, token: r.token, tookBeyondPutInUsd: Math.round(r.netFromPoolUsd), minutesAfterLaunch: r.minutesToPull, tx: r.pullTx })),
      };
    },
  },
  {
    name: "recorded_case",
    description: "Replays one of the real recorded losses from disk, with no network and no key: the same answer who_took_my_money gave when it was recorded. Call with no id to list the cases.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "a case id from the list" } }, additionalProperties: false },
    async run(a) {
      const cases = recordedCases();
      if (a.id === undefined) return { cases: cases.map((c) => ({ id: c.id, chain: c.platform, token: c.token, wallet: c.wallet })) };
      const c = cases.find((x) => x.id === a.id);
      if (!c) throw new ToolError(`no recorded case "${String(a.id)}": call recorded_case with no id to list them`);
      return summarise(await autopsy(new Cmc({ mode: { kind: "replay", dir: path.join(FIXTURES, c.id) } }), c));
    },
  },
];

/** One JSON-RPC message in, at most one out. Exported for tests. */
export async function handle(msg: Json): Promise<Json | null> {
  const id = msg.id as string | number | undefined;
  const reply = (result: Json) => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
  const method = String(msg.method ?? "");
  if (id === undefined) return null; // notifications (initialized, cancelled) need no answer
  if (method === "initialize") return reply({ protocolVersion: String((msg.params as Json | undefined)?.protocolVersion ?? "2025-06-18"), capabilities: { tools: {} }, serverInfo: SERVER_INFO, instructions: "Use who_took_my_money when someone lost money on a meme coin; creator_track_record before buying a new coin; rug_census for how common pool pulls are. Quote figures from the tool results only." });
  if (method === "ping") return reply({});
  if (method === "tools/list") return reply({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  if (method === "tools/call") {
    const p = (msg.params ?? {}) as { name?: string; arguments?: Json };
    const tool = TOOLS.find((t) => t.name === p.name);
    if (!tool) return fail(-32602, `unknown tool "${String(p.name)}"`);
    const args = p.arguments ?? {};
    const allowed = Object.keys((tool.inputSchema.properties ?? {}) as Json);
    const extra = Object.keys(args).filter((k) => !allowed.includes(k));
    if (extra.length) return reply({ content: [{ type: "text", text: `unexpected argument${extra.length > 1 ? "s" : ""}: ${extra.join(", ")}` }], isError: true });
    try {
      const out = await tool.run(args);
      return reply({ content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out });
    } catch (e) {
      return reply({ content: [{ type: "text", text: e instanceof ToolError ? e.message : `failed: ${(e as Error).message}` }], isError: true });
    }
  }
  return fail(-32601, `method not found: ${method}`);
}

// Run as a server when started directly.
// By name, not by comparing with import.meta.url: inside a bundle (dist/bot.mjs) every module shares one URL.
if (process.argv[1] && /(^|[\\/])mcp\.(ts|js|mjs)$/.test(process.argv[1])) {
  console.error(`autopsy MCP server · ${key ? "keyed" : "keyless (no CMC_API_KEY): CoinMarketCap's public tier"} · ${TOOLS.length} tools`);
  const rl = createInterface({ input: process.stdin });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg: Json;
    try {
      msg = JSON.parse(line) as Json;
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }) + "\n");
      return;
    }
    void handle(msg).then((out) => {
      if (out) process.stdout.write(JSON.stringify(out) + "\n");
    });
  });
}
