// The API's answers, as the website reads them.

export type Verdict = "PULLED" | "EXIT" | "NO_HIDDEN_SELLER" | "NOT_FOUND" | "NO_BUYS";

export interface WalletStats {
  wallet: string;
  buys: number;
  sells: number;
  boughtUsd: number;
  soldUsd: number;
  avgBuy: number | null;
  avgSell: number | null;
  realized: number;
  partial: boolean;
}

export interface Link {
  a: string;
  b: string;
  kind: string;
  detail: string;
}

export interface GroupReport {
  id: string;
  confidence: "strong" | "inferred";
  hasCreator: boolean;
  wallets: { wallet: string; soldInWindowUsd: number; stats: WalletStats | null; reasons: string[] }[];
  links: Link[];
  shareOfSelling: number;
  soldInWindowUsd: number;
  total: { wallets: number; boughtUsd: number; soldUsd: number; realized: number; avgBuy: number | null };
}

export interface Pull {
  ts: number;
  wallet: string;
  usd: number;
  exchange: string;
  pool: string;
  tx: string;
  byCreator: boolean;
  group: string | null;
}

export interface TokenInfo {
  address: string;
  name: string;
  symbol: string;
  creator: string | null;
  firstTradeAt: number | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  logo: string | null;
}

export interface Report {
  chain: { platform: string; name: string };
  token: TokenInfo;
  wallet: string;
  verdict: Verdict;
  headline: string;
  you: { stats: WalletStats | null; window: { start: number; end: number } | null; holdingUsd: number; lossUsd: number };
  window: { sellUsd: number; buyUsd: number; sellers: number; truncated: boolean };
  groups: GroupReport[];
  pulls: Pull[];
  insiderAddedUsd: number;
  topSellers: { wallet: string; soldUsd: number; group: string | null }[];
  timeline: { ts: number; who: string; side: "buy" | "sell" | "remove"; usd: number; price: number; tx: string }[];
  prices: { ts: number; price: number }[];
  calls: { method: string; path: string; credits: number; replayed: boolean }[];
  credits: number;
  ranAt: string;
  notes: string[];
}

export interface CaseSummary {
  id: string;
  chain: { platform: string; name: string };
  token: TokenInfo;
  wallet: string;
  verdict: Verdict;
  headline: string;
  lossUsd: number;
  ranAt: string;
}

export interface Session {
  id: string;
  symbol: string;
  chain: string;
  recordedAt: number;
  messages: number;
  alerts: Record<string, number>;
  firstPull: string | null;
}

export interface Health {
  mode: "live" | "replay";
  chains: string[];
  cases: number;
  watches: number;
  creditsUsed: number;
}

export interface Alert {
  kind: "group_selling" | "creator_selling" | "pool_pull" | "bundle_exit" | "you_traded";
  ts: number;
  text: string;
  usd: number;
  group: string | null;
  wallets: string[];
  tx: string | null;
}

export interface GroupLive {
  id: string;
  confidence: "strong" | "inferred";
  hasCreator: boolean;
  wallets: string[];
  reasons: string[];
  soldUsd: number;
  sells: number;
  realizedUsd: number;
  balances: Record<string, number>;
  lastSellAt: number | null;
}

export interface Snapshot {
  token: TokenInfo;
  chain: { platform: string; name: string };
  startedAt: number;
  groups: GroupLive[];
  alerts: Alert[];
  swaps: { id: string; ts: number; tx: string; maker: string; side: "buy" | "sell"; usd: number; price: number; group: string | null; you: boolean }[];
  stream: { connected: boolean; messages: number; credits: number; subscriptions: number; reconnects: number; errors: string[]; lastMessageAt: number | null };
  restCatchUps: number;
  creditsRest: number;
  bundleShare: number | null;
  devShare: number | null;
}

export interface CensusCoin {
  chain: string;
  token: string;
  symbol: string;
  launchedAt: string;
  swaps: number;
  sellUsd: number;
  topGroupShare: number;
  topGroupWallets: number;
  topGroupReasons: string[];
  topGroupProfitUsd: number;
  insiderPullUsd: number;
  insiderAddUsd: number;
  minutesToPull: number | null;
  netFromPoolUsd: number;
  pullTx: string | null;
  pullWallet?: string | null;
  creator?: string | null;
  onchain?: { signedByWallet: boolean; succeeded: boolean; removesLiquidity: boolean; instructions: string[]; nativeReceived: number | null; error: string | null };
  peakToNow: number | null;
  error?: string;
}

export interface Census {
  summary: {
    ranAt: string;
    chains: string[];
    windowHours: number;
    coinsListed: number;
    coinsCounted: number;
    sample: string;
    rule: string;
    dumpedByOneGroup: { coins: number; share: number };
    poolPulledByInsiders: { coins: number; share: number; medianMinutesToPull: number; takenFromBuyersUsd: number; medianTakenUsd: number };
    either: { coins: number; share: number };
    onchain?: { pulls: number; confirmed: number; checkedAt: string };
    medianTopGroupShare: number;
    credits: number;
    calls: number;
  };
  coins: CensusCoin[];
}

export async function get<T>(path: string): Promise<T> {
  const r = await fetch(path);
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

export async function post<T>(path: string, data: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

// --- formatting -------------------------------------------------------------------

export const usd = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 10_000 ? `${(a / 1000).toFixed(1)}k` : Math.round(a).toLocaleString("en-US");
  return `${n < 0 ? "-" : ""}$${s}`;
};
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
export const clock = (ts: number) => new Date(ts).toISOString().slice(11, 19);
export const day = (ts: number | string) => new Date(ts).toISOString().slice(0, 16).replace("T", " ");

export function ago(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${(s / 3600).toFixed(1)} h`;
}

const EXPLORERS: Record<string, { tx: string; address: string }> = {
  solana: { tx: "https://solscan.io/tx/", address: "https://solscan.io/account/" },
  bsc: { tx: "https://bscscan.com/tx/", address: "https://bscscan.com/address/" },
  base: { tx: "https://basescan.org/tx/", address: "https://basescan.org/address/" },
};
export const txUrl = (chain: string, tx: string) => `${EXPLORERS[chain]?.tx ?? ""}${tx}`;
export const addrUrl = (chain: string, a: string) => `${EXPLORERS[chain]?.address ?? ""}${a}`;
