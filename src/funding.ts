// Who first funded a wallet, read from the chain itself: the fallback for when CoinMarketCap has no
// funding record (it drops the record once a wallet holds none of the coin). Public RPC only.
//
// EVM: binary-search the first block where the wallet's balance is above zero (historical
// eth_getBalance), then read that block: a transfer straight to the wallet names its funder; a
// contract call that carries the wallet's address in its input (a batch sender) names the caller.
// Solana: page getSignaturesForAddress back to the oldest signature and read who sent it SOL.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR, ROOT } from "./env.js";

export interface ChainFunder {
  wallet: string;
  funder: string;
  tx: string;
  at: number;
  /** "transfer": sent straight to the wallet; "batch": a contract call carrying the wallet's address. */
  how: "transfer" | "batch";
}

const RPC: Record<string, string> = {
  solana: process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com",
  bsc: process.env.BSC_RPC_URL ?? "https://bsc-dataseed.bnbchain.org",
  base: process.env.BASE_RPC_URL ?? "https://mainnet.base.org",
};

export type Rpc = (url: string, method: string, params: unknown[]) => Promise<unknown>;

const defaultRpc: Rpc = async (url, method, params) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1_000 * 2 ** attempt));
      continue;
    }
    const body = (await res.json()) as { result?: unknown; error?: { message: string } };
    if (body.error) throw new Error(`${method}: ${body.error.message}`);
    return body.result;
  }
  throw new Error(`${method}: rate-limited by the public RPC node`);
};

const hex = (n: number) => `0x${n.toString(16)}`;
const big = (h: unknown) => BigInt(String(h ?? "0x0"));

async function evmFunder(platform: string, wallet: string, rpc: Rpc): Promise<ChainFunder | null> {
  const url = RPC[platform]!;
  const w = wallet.toLowerCase();
  const head = Number(big(await rpc(url, "eth_blockNumber", [])));
  const balanceAt = async (b: number) => big(await rpc(url, "eth_getBalance", [w, hex(b)]));
  if ((await balanceAt(head)) === 0n && Number(big(await rpc(url, "eth_getTransactionCount", [w, hex(head)]))) === 0) return null;
  // First block with a balance. A wallet that spent everything since still had one at its funding block,
  // so the search runs on "has ever been funded by block b" = balance > 0 or nonce > 0.
  const funded = async (b: number) => (await balanceAt(b)) > 0n || Number(big(await rpc(url, "eth_getTransactionCount", [w, hex(b)]))) > 0;
  let lo = 0;
  let hi = head;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (await funded(mid)) hi = mid;
    else lo = mid + 1;
  }
  const block = (await rpc(url, "eth_getBlockByNumber", [hex(lo), true])) as { timestamp: string; transactions: { hash: string; from: string; to: string | null; value: string; input: string }[] } | null;
  if (!block) return null;
  const at = Number(big(block.timestamp)) * 1000;
  const direct = block.transactions.find((t) => t.to?.toLowerCase() === w && big(t.value) > 0n);
  if (direct) return { wallet, funder: direct.from.toLowerCase(), tx: direct.hash, at, how: "transfer" };
  const batch = block.transactions.find((t) => t.input?.toLowerCase().includes(w.slice(2)));
  if (batch) return { wallet, funder: batch.from.toLowerCase(), tx: batch.hash, at, how: "batch" };
  return null;
}

async function solanaFunder(wallet: string, rpc: Rpc): Promise<ChainFunder | null> {
  const url = RPC.solana!;
  let before: string | undefined;
  let oldest: { signature: string; blockTime: number | null } | undefined;
  for (let page = 0; page < 20; page++) {
    const sigs = (await rpc(url, "getSignaturesForAddress", [wallet, { limit: 1000, ...(before ? { before } : {}) }])) as { signature: string; blockTime: number | null }[];
    if (!sigs.length) break;
    oldest = sigs[sigs.length - 1];
    before = oldest!.signature;
    if (sigs.length < 1000) break;
  }
  if (!oldest) return null;
  const tx = (await rpc(url, "getTransaction", [oldest.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }])) as { transaction: { message: { instructions: { parsed?: { type: string; info: { source?: string; destination?: string; lamports?: number; newAccount?: string } } }[] } } } | null;
  const ix = tx?.transaction.message.instructions.find((i) => (i.parsed?.type === "transfer" && i.parsed.info.destination === wallet) || (i.parsed?.type === "createAccount" && i.parsed.info.newAccount === wallet));
  const from = ix?.parsed?.info.source;
  return from ? { wallet, funder: from, tx: oldest.signature, at: (oldest.blockTime ?? 0) * 1000, how: "transfer" } : null;
}

/** The wallet's first funder on the chain, or null when the chain does not show one. */
export async function chainFunder(platform: string, wallet: string, rpc: Rpc = defaultRpc): Promise<ChainFunder | null> {
  if (!RPC[platform]) throw new Error(`no RPC for ${platform}`);
  return platform === "solana" ? solanaFunder(wallet, rpc) : evmFunder(platform, wallet, rpc);
}

// Read on every autopsy, so lookups are kept: committed ones (data/funders.json, from scripts) and live ones.
export const FUNDERS_FILE = path.join(ROOT, "data", "funders.json");
const LIVE_FILE = path.join(DATA_DIR, "funders.json");
const norm = (a: string) => (a.startsWith("0x") ? a.toLowerCase() : a);

function readAll(): Map<string, ChainFunder> {
  const out = new Map<string, ChainFunder>();
  for (const f of [FUNDERS_FILE, LIVE_FILE]) {
    if (!existsSync(f)) continue;
    for (const r of (JSON.parse(readFileSync(f, "utf8")) as { funders: (ChainFunder & { platform: string })[] }).funders) out.set(`${r.platform}:${norm(r.wallet)}`, r);
  }
  return out;
}

/** A funder Autopsy has already read from the chain for this wallet. */
export function knownFunder(platform: string, wallet: string | null | undefined): ChainFunder | null {
  return wallet ? (readAll().get(`${platform}:${norm(wallet)}`) ?? null) : null;
}

/** Keeps a live lookup so the next autopsy of the same creator needs no RPC. */
export function rememberFunder(platform: string, f: ChainFunder): void {
  const rows = existsSync(LIVE_FILE) ? (JSON.parse(readFileSync(LIVE_FILE, "utf8")) as { funders: (ChainFunder & { platform: string })[] }).funders : [];
  if (rows.some((r) => r.platform === platform && norm(r.wallet) === norm(f.wallet))) return;
  mkdirSync(path.dirname(LIVE_FILE), { recursive: true });
  writeFileSync(LIVE_FILE, JSON.stringify({ funders: [...rows, { platform, ...f }] }, null, 2) + "\n");
}
