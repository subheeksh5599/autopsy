// Who to watch on a coin: the linked groups among its creator, launch buyers, top
// holders, recent big sellers and pool movers. Shared by the watcher and the census.
import type { Cmc } from "./cmc.js";
import { CHAINS, type Chain, normAddress } from "./env.js";
import { groupWallets, type Group, type HolderFacts } from "./cluster.js";
import { exchangeWallets, holderDetail, liquidityChanges, saveFacts, savedFacts, tokenInfo, topHolders, type LiquidityChange, type TokenInfo } from "./sources.js";
import { fetchSwaps, type Swap } from "./swaps.js";

export interface Discovery {
  chain: Chain;
  token: TokenInfo;
  groups: Group[];
  facts: Map<string, HolderFacts>;
  launch: Swap[];
  recent: Swap[];
  liquidity: LiquidityChange[];
  firstBlock: number | null;
}

export async function discover(cmc: Cmc, platform: string, tokenAddress: string, opts: { now?: number; recentMs?: number; launchMs?: number } = {}): Promise<Discovery> {
  const chain = CHAINS[platform];
  if (!chain) throw new Error(`unsupported chain "${platform}"`);
  const token = normAddress(chain, tokenAddress);
  if (!token) throw new Error(`"${tokenAddress}" is not a ${chain.name} token address`);
  const now = opts.now ?? Date.now();
  const info = await tokenInfo(cmc, chain.platform, token);
  const week = now - 7 * 86_400_000;
  const launch = info.firstTradeAt && info.firstTradeAt >= week ? (await fetchSwaps(cmc, { platform: chain.platform, token, start: info.firstTradeAt, end: info.firstTradeAt + (opts.launchMs ?? 60_000), maxPages: 3 })).swaps : [];
  const recent = (await fetchSwaps(cmc, { platform: chain.platform, token, start: now - (opts.recentMs ?? 30 * 60_000), end: now, maxPages: 10 })).swaps;
  const firstBlock = launch.reduce<number | null>((m, s) => (s.block !== null && (m === null || s.block < m) ? s.block : m), null);

  const facts = new Map<string, HolderFacts>(savedFacts(chain.platform, token, cmc.cacheDir ?? undefined));
  const holders = await topHolders(cmc, chain.platform, token);
  if (!cmc.cacheDir) saveFacts(chain.platform, token, holders, now);
  for (const h of holders) facts.set(h.wallet, { fundingSource: h.fundingSource ?? facts.get(h.wallet)?.fundingSource ?? null, fundingTime: h.fundingTime, tags: [...new Set([...h.tags, ...(facts.get(h.wallet)?.tags ?? [])])] });
  const liquidity = await liquidityChanges(cmc, chain.platform, token);

  const sold = new Map<string, number>();
  for (const s of recent) if (s.side === "sell") sold.set(s.maker, (sold.get(s.maker) ?? 0) + s.usd);
  const bigSellers = [...sold.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([w]) => w);
  for (const w of [...bigSellers, ...liquidity.filter((l) => l.side === "remove").map((l) => l.wallet)]) {
    if (facts.has(w)) continue;
    const d = await holderDetail(cmc, chain.platform, token, w);
    if (d) facts.set(w, d);
  }
  const exchanges = await exchangeWallets(cmc);
  const wallets = new Set<string>([...holders.map((h) => h.wallet), ...launch.filter((s) => s.side === "buy").map((s) => s.maker), ...bigSellers, ...liquidity.map((l) => l.wallet)]);
  if (info.creator) wallets.add(info.creator);
  const groups = groupWallets({ wallets, facts, creator: info.creator, exchangeWallets: exchanges, swaps: [...launch, ...recent], firstBlock });
  return { chain, token: info, groups, facts, launch, recent, liquidity, firstBlock };
}
