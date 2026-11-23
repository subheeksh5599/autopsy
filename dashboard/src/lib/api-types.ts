// The API's answers, typed from the backend's own interfaces (src/autopsy.ts, src/watcher.ts, scripts/census.ts).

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
  you: { stats: WalletStats | null; window: { start: number; end: number } | null; holdingUsd: number; holdingAtPriceUsd: number; lossUsd: number };
  window: { sellUsd: number; buyUsd: number; sellers: number; truncated: boolean };
  groups: GroupReport[];
  pulls: Pull[];
  insiderAddedUsd: number;
  insiderReaddedUsd: number;
  poolNowUsd: number | null;
  creatorHistory: PastPull[];
  /** PULLED, and one linked group had also sold into your buys before the pull. */
  exitToo?: { group: string; wallets: number; hasCreator: boolean; shareOfSelling: number; soldUsd: number; realizedUsd: number } | null;
  topSellers: { wallet: string; soldUsd: number; group: string | null }[];
  timeline: { ts: number; who: string; side: "buy" | "sell" | "remove"; usd: number; price: number; tx: string }[];
  prices: { ts: number; price: number }[];
  calls: { method: string; path: string; credits: number; replayed: boolean }[];
  credits: number;
  ranAt: string;
  notes: string[];
}

export interface PastPull {
  platform: string;
  wallet: string;
  token: string;
  symbol: string;
  usd: number;
  addedUsd: number;
  ts: number;
  minutesAfterLaunch: number | null;
  tx: string;
  source: "census" | "autopsy";
  /** The wallet that funded the puller, when on record. */
  funder?: string | null;
  /** "funder": pulled by another creator the same funder set up. */
  via?: "creator" | "funder";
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
  mode: "live" | "keyless" | "replay";
  chains: string[];
  cases: number;
  watches: number;
  creditsUsed: number;
}

export interface Alert {
  kind: "group_selling" | "creator_selling" | "pool_pull" | "bundle_exit" | "you_traded" | "known_puller";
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
  buyUsd?: number;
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
  onchain?: { signedByWallet: boolean; succeeded: boolean; removesLiquidity: boolean; evidence?: string | null; instructions: string[]; nativeReceived: number | null; error: string | null };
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
  /** Did any pulling wallet put the liquidity back afterwards? */
  putBack: { pulls: number; noReadd: number; readdAtLeast70: number; readdPartial: number; checkedAt: string } | null;
  /** Creators in the census that emptied more than one coin. */
  creators: { wallets: number; repeat: PastPull[][] } | null;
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
