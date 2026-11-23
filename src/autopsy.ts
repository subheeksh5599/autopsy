// The autopsy: given a coin and the wallet that lost money on it, find who was
// selling while that wallet was buying, whether those sellers look like one person,
// and what they made. Every number comes from CoinMarketCap's on-chain endpoints and
// every claim carries the swaps or links behind it.
import { CmcError, type Cmc } from "./cmc.js";
import { CHAINS, type Chain, normAddress, sameAddress } from "./env.js";
import { sumStats, walletStats, type WalletStats } from "./actors.js";
import { groupWallets, type Group, type HolderFacts } from "./cluster.js";
import { exchangeWallets, holderDetail, liquidityList, savedFacts, tokenInfo, topHolders, type LiquidityChange, type TokenInfo } from "./sources.js";
import { fetchSwaps, type Swap } from "./swaps.js";
import { fundersOnRecord, learnPull, pastPulls, relatedPulls, type RelatedPull } from "./pullers.js";
import { chainFunder, knownFunder, rememberFunder } from "./funding.js";

/** CoinMarketCap keeps about a week of swaps. */
export const HISTORY_MS = 7 * 86_400_000;
/** Sells this long before your first buy and after your last count as "while you were buying". */
export const PAD_MS = 120_000;
/** A group that made at least this share of the selling during your buys is the verdict. */
export const EXIT_SHARE = 0.3;
/** With the creator in the group, a smaller share is enough. */
export const CREATOR_SHARE = 0.15;

export type Verdict = "PULLED" | "EXIT" | "NO_HIDDEN_SELLER" | "NOT_FOUND" | "NO_BUYS";

/** A pool withdrawal this size or larger, after your first buy, by the creator or a linked group, is the verdict. */
export const PULL_MIN_USD = 200;
/** If the pulling wallets put this share of it back into the coin's pools afterwards, the liquidity moved; nobody took it. */
export const MOVED_SHARE = 0.7;

export interface GroupReport {
  id: string;
  confidence: Group["confidence"];
  hasCreator: boolean;
  wallets: { wallet: string; soldInWindowUsd: number; stats: WalletStats | null; reasons: string[] }[];
  links: Group["links"];
  /** Share of all USD sold during your buying window that this group sold. */
  shareOfSelling: number;
  soldInWindowUsd: number;
  /** Over the readable week: what the group bought, sold and made. */
  total: ReturnType<typeof sumStats>;
}

export interface TimelineRow {
  ts: number;
  who: "you" | string;
  side: "buy" | "sell" | "remove";
  usd: number;
  price: number;
  tx: string;
}

export interface Report {
  chain: { platform: string; name: string };
  token: TokenInfo;
  wallet: string;
  verdict: Verdict;
  /** One sentence a person can read. */
  headline: string;
  you: {
    stats: WalletStats | null;
    window: { start: number; end: number } | null;
    /**
     * What you still hold, valued at what the coin's pools could pay for it now: at most the
     * last price, and never more than half of what the pools hold (their quote side).
     */
    holdingUsd: number;
    /** What you still hold at the last traded price, before the pool cap. */
    holdingAtPriceUsd: number;
    /** Bought minus sold minus still held: what this coin cost you. */
    lossUsd: number;
  };
  window: { sellUsd: number; buyUsd: number; sellers: number; truncated: boolean };
  groups: GroupReport[];
  /** Liquidity taken out of the pool after your first buy. */
  pulls: (LiquidityChange & { byCreator: boolean; group: string | null })[];
  /** Liquidity the pulling wallets had added before their first pull; the rest of what they took was buyers' money. */
  insiderAddedUsd: number;
  /** Liquidity the pulling wallets put back into the coin's pools after their first pull. */
  insiderReaddedUsd: number;
  /** What all the coin's pools hold now, when CoinMarketCap reports it. */
  poolNowUsd: number | null;
  /**
   * When the pool was emptied AND one linked group also sold into your buys past the EXIT rule: the verdict
   * stays PULLED (the pull took the money), and this says who was selling to you before it.
   */
  exitToo: { group: string; wallets: number; hasCreator: boolean; shareOfSelling: number; soldUsd: number; realizedUsd: number } | null;
  /** Earlier pulls by this creator, or by wallets set up by the creator's own funder (`via`). */
  creatorHistory: RelatedPull[];
  topSellers: { wallet: string; soldUsd: number; group: string | null }[];
  timeline: TimelineRow[];
  /** The coin's traded price from just before your first buy to just after the last event shown, at most 300 points. */
  prices: { ts: number; price: number }[];
  explorer: { tx: string; address: string };
  calls: { method: string; path: string; credits: number; replayed: boolean }[];
  credits: number;
  ranAt: string;
  /** Plain notes on what limited the answer. */
  notes: string[];
}

/** "4 seconds", "12 minutes", "3 hours". */
export function span(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 90) return `${s} second${s === 1 ? "" : "s"}`;
  if (s < 5400) return `${Math.round(s / 60)} minutes`;
  return `${(s / 3600).toFixed(1)} hours`;
}

const REASONS: Record<string, (d: string, gapMs?: number) => string> = {
  same_funder: (d, gap) => `funded by the same wallet (${d.slice(0, 6)}…)${gap !== undefined ? ` within ${span(gap)} of another member` : ""}`,
  funded_by: (d) => `funded by a wallet in this group (${d.slice(0, 6)}…)`,
  cmc_bundler: () => "tagged by CoinMarketCap as a launch-bundle buyer",
  creator: () => "the coin's creator",
  first_block: (d) => `bought in the first block the coin traded (${d})`,
  co_sell: (d) => `sold in the same block as another member ${d} times`,
};

const usd = (n: number) => (n > 0 && n < 1 ? "under $1" : `$${Math.round(n).toLocaleString("en-US")}`);
const pct = (n: number) => `${Math.round(n * 100)}%`;

export interface AutopsyInput {
  platform: string;
  token: string;
  wallet: string;
  now?: number;
}

export class InputError extends Error {}

export async function autopsy(cmc: Cmc, input: AutopsyInput): Promise<Report> {
  const chain: Chain | undefined = CHAINS[input.platform];
  if (!chain) throw new InputError(`unsupported chain "${input.platform}": use ${Object.keys(CHAINS).join(", ")}`);
  const token = normAddress(chain, input.token);
  const wallet = normAddress(chain, input.wallet);
  if (!token) throw new InputError(`"${input.token}" is not a ${chain.name} token address`);
  if (!wallet) throw new InputError(`"${input.wallet}" is not a ${chain.name} wallet address`);
  const now = input.now ?? Date.now();
  const since = now - HISTORY_MS;
  const notes: string[] = [];

  const info = await tokenInfo(cmc, chain.platform, token);
  const mine = await fetchSwaps(cmc, { platform: chain.platform, token, makers: [wallet], start: since, end: now, maxPages: 10 });
  const youStats = walletStats(mine.swaps).get(mine.swaps[0]?.maker ?? wallet) ?? null;

  const base = (verdict: Verdict, headline: string): Report => ({
    chain: { platform: chain.platform, name: chain.name },
    token: info,
    wallet,
    verdict,
    headline,
    you: { stats: youStats, window: null, holdingUsd: 0, holdingAtPriceUsd: 0, lossUsd: 0 },
    window: { sellUsd: 0, buyUsd: 0, sellers: 0, truncated: false },
    groups: [],
    pulls: [],
    insiderAddedUsd: 0,
    insiderReaddedUsd: 0,
    poolNowUsd: null,
    exitToo: null,
    creatorHistory: pastPulls(chain.platform, info.creator).filter((p) => !sameAddress(p.token, token)).map((p) => ({ ...p, via: "creator" as const })),
    topSellers: [],
    timeline: mine.swaps.map((s) => ({ ts: s.ts, who: "you", side: s.side, usd: s.usd, price: s.price, tx: s.tx })),
    prices: [],
    explorer: { tx: chain.tx("{tx}"), address: chain.address("{address}") },
    calls: [],
    credits: 0,
    ranAt: new Date(now).toISOString(),
    notes,
  });

  const finish = (r: Report): Report => {
    r.calls = cmc.calls.map((c) => ({ method: c.method, path: c.path, credits: c.credits, replayed: c.replayed }));
    r.credits = cmc.creditsUsed;
    return r;
  };

  if (!mine.swaps.length) {
    return finish(base("NOT_FOUND", `This wallet has no trades on ${info.symbol || "this coin"} in the last 7 days, which is as far back as CoinMarketCap's swap history goes.`));
  }
  const buys = mine.swaps.filter((s) => s.side === "buy");
  if (!buys.length) return finish(base("NO_BUYS", `This wallet only sold ${info.symbol || "this coin"} in the last 7 days, so nobody could have sold to it.`));

  // Everything traded while you were buying.
  const win = { start: buys[0]!.ts - PAD_MS, end: buys[buys.length - 1]!.ts + PAD_MS };
  const market = await fetchSwaps(cmc, { platform: chain.platform, token, start: win.start, end: win.end, maxPages: 60 });
  if (market.truncated) notes.push("The coin traded so much around your buys that only the first 6,000 swaps were read.");
  const inWin = market.swaps.filter((s) => !sameAddress(s.maker, wallet));
  const sells = inWin.filter((s) => s.side === "sell");
  const sellUsd = sells.reduce((n, s) => n + s.usd, 0);
  const buyUsd = inWin.filter((s) => s.side === "buy").reduce((n, s) => n + s.usd, 0);
  const soldBy = new Map<string, number>();
  for (const s of sells) soldBy.set(s.maker, (soldBy.get(s.maker) ?? 0) + s.usd);
  const topSellers = [...soldBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);

  // The launch, when it is inside the readable week.
  let launch: Swap[] = [];
  if (info.firstTradeAt && info.firstTradeAt >= since) {
    launch = (await fetchSwaps(cmc, { platform: chain.platform, token, start: info.firstTradeAt, end: info.firstTradeAt + 60_000, maxPages: 3 })).swaps;
  } else {
    notes.push("The coin launched more than 7 days ago, so its first block is outside CoinMarketCap's swap history and launch buyers cannot be checked.");
  }
  const firstBlock = launch.reduce<number | null>((m, s) => (s.block !== null && (m === null || s.block < m) ? s.block : m), null);

  // Who funded whom: the top holders now, anything the watcher saw before, and each big seller still holding.
  // With no key, the anonymous tier refuses holder records quickly; after the first refusal the rest are skipped.
  let holdersRefused = false;
  const holderCall = async <T>(f: () => Promise<T>, fallback: T): Promise<T> => {
    if (holdersRefused) return fallback;
    if (!cmc.keyless) return f();
    try {
      return await f();
    } catch (e) {
      if (!(e instanceof CmcError)) throw e;
      holdersRefused = true;
      return fallback;
    }
  };
  const facts = new Map<string, HolderFacts>();
  for (const [w, f] of savedFacts(chain.platform, token, cmc.cacheDir ?? undefined)) facts.set(w, f);
  const holders = await holderCall(() => topHolders(cmc, chain.platform, token), []);
  for (const h of holders) facts.set(h.wallet, { fundingSource: h.fundingSource ?? facts.get(h.wallet)?.fundingSource ?? null, fundingTime: h.fundingTime, tags: [...new Set([...h.tags, ...(facts.get(h.wallet)?.tags ?? [])])] });
  let exited = 0;
  for (const [w] of topSellers.slice(0, 20)) {
    if (facts.has(w)) continue;
    const d = await holderCall(() => holderDetail(cmc, chain.platform, token, w), null);
    if (d) facts.set(w, d);
    else if (!holdersRefused) exited++;
  }
  if (exited) notes.push(`${exited} of the biggest sellers had already sold out, and CoinMarketCap keeps no funding record for wallets that hold nothing, so they could only be tied to a group through the creator or a recorded watch.`);

  const { changes: liquidity, totalUsd: poolNowUsd, truncated: liqTruncated } = await liquidityList(cmc, chain.platform, token);
  if (liqTruncated) notes.push("The coin has more liquidity changes than CoinMarketCap returns in one list, so only the latest 100 were read.");

  // Your position. Selling into a pool can never pay more than its quote side, about half of what it holds.
  const held = Math.max(0, (youStats?.boughtTokens ?? 0) - (youStats?.soldTokens ?? 0));
  const holdingAtPriceUsd = held * (info.priceUsd ?? 0);
  const holdingUsd = poolNowUsd !== null ? Math.min(holdingAtPriceUsd, poolNowUsd / 2) : holdingAtPriceUsd;
  const lossUsd = (youStats?.boughtUsd ?? 0) - (youStats?.soldUsd ?? 0) - holdingUsd;
  if (holdingAtPriceUsd - holdingUsd >= 1) notes.push(`Your ${usd(holdingAtPriceUsd)} of tokens at the last price can't be sold for that: the coin's pools hold ${usd(poolNowUsd ?? 0)} in total, so they are counted at ${usd(holdingUsd)}.`);

  const removals = liquidity.filter((l) => l.side === "remove" && l.ts >= buys[0]!.ts);
  for (const l of removals) {
    if (facts.has(l.wallet)) continue;
    const d = await holderCall(() => holderDetail(cmc, chain.platform, token, l.wallet), null);
    if (d) facts.set(l.wallet, d);
  }
  if (holdersRefused) notes.push("Run with no API key: CoinMarketCap's anonymous tier refused holder records, so wallets were tied together only through the creator, the launch bundle and the funding records it did return. Pool pulls are read in full either way.");
  const exchanges = await exchangeWallets(cmc);
  const candidates = new Set<string>([...topSellers.map(([w]) => w), ...launch.filter((s) => s.side === "buy" && (s.block === firstBlock || s.ts - (info.firstTradeAt ?? 0) < 10_000)).map((s) => s.maker), ...holders.map((h) => h.wallet)]);
  if (info.creator) candidates.add(info.creator);
  for (const l of removals) candidates.add(l.wallet);
  candidates.delete(wallet);
  const groups = groupWallets({ wallets: candidates, facts, creator: info.creator, exchangeWallets: exchanges, swaps: [...launch, ...market.swaps], firstBlock });

  // Score each group by what it sold while you bought; read the week for the ones that sold.
  const scored = groups
    .map((g) => ({ g, sold: g.wallets.reduce((n, w) => n + (soldBy.get(w) ?? 0), 0), pulled: removals.filter((l) => g.wallets.some((w) => sameAddress(w, l.wallet))).reduce((n, l) => n + l.usd, 0) }))
    .filter((x) => x.sold > 0 || x.pulled > 0)
    .sort((a, b) => b.sold + b.pulled - (a.sold + a.pulled))
    .slice(0, 5);
  const reports: GroupReport[] = [];
  for (const { g, sold } of scored) {
    const history: Swap[] = [];
    for (let i = 0; i < g.wallets.length; i += 20) {
      history.push(...(await fetchSwaps(cmc, { platform: chain.platform, token, makers: g.wallets.slice(i, i + 20), start: since, end: now, maxPages: 15 })).swaps);
    }
    const stats = walletStats(history);
    const reasons = new Map<string, string[]>();
    const add = (w: string, why: string) => reasons.set(w, [...new Set([...(reasons.get(w) ?? []), why])]);
    for (const l of g.links) {
      // A creator link ties a bundle buyer to the creator: only the creator wallet is "the creator".
      if (l.kind === "creator") {
        add(l.b, REASONS.creator!(l.detail));
        add(l.a, "bought in the launch bundle with the creator");
      } else for (const w of [l.a, l.b]) add(w, REASONS[l.kind]!(l.detail, l.gapMs));
    }
    if (info.creator) for (const w of g.wallets) if (sameAddress(w, info.creator)) add(w, REASONS.creator!(""));
    reports.push({
      id: g.id,
      confidence: g.confidence,
      hasCreator: g.hasCreator,
      wallets: g.wallets.map((w) => ({ wallet: w, soldInWindowUsd: soldBy.get(w) ?? 0, stats: stats.get(w) ?? null, reasons: reasons.get(w) ?? [] })).sort((a, b) => b.soldInWindowUsd - a.soldInWindowUsd),
      links: g.links,
      shareOfSelling: sellUsd > 0 ? sold / sellUsd : 0,
      soldInWindowUsd: sold,
      total: sumStats([...stats.values()]),
    });
  }

  const inGroup = new Map(reports.flatMap((r) => r.wallets.map((w) => [w.wallet, r.id] as const)));
  const pulls = removals
    .map((l) => ({ ...l, byCreator: sameAddress(l.wallet, info.creator), group: inGroup.get(l.wallet) ?? null }))
    .sort((a, b) => a.ts - b.ts);
  const insiderPulls = pulls.filter((l) => l.byCreator || l.group);
  const pulledUsd = insiderPulls.reduce((n, l) => n + l.usd, 0);
  // What the same wallets had put in before their first pull: the rest of what they took out was buyers' money.
  // What they put back afterwards, into any pool of the coin, means the liquidity moved instead of leaving.
  const firstPullAt = insiderPulls[0]?.ts ?? Infinity;
  const theirAdds = liquidity.filter((l) => l.side === "add" && insiderPulls.some((p) => sameAddress(p.wallet, l.wallet)));
  const insiderAdds = theirAdds.filter((l) => l.ts < firstPullAt).reduce((n, l) => n + l.usd, 0);
  const readdedUsd = theirAdds.filter((l) => l.ts > firstPullAt).reduce((n, l) => n + l.usd, 0);
  const top = reports[0];
  const isExit = !!top && top.total.realized > 0 && (top.shareOfSelling >= EXIT_SHARE || (top.hasCreator && top.shareOfSelling >= CREATOR_SHARE));
  const youAvg = youStats?.avgBuy ?? null;

  const mins = (ms: number) => (ms < 90_000 ? `${Math.max(1, Math.round(ms / 1000))} seconds` : ms < 5_400_000 ? `${Math.round(ms / 60_000)} minutes` : `${(ms / 3_600_000).toFixed(1)} hours`);
  let headline: string;
  const moved = pulledUsd >= PULL_MIN_USD && readdedUsd >= MOVED_SHARE * pulledUsd;
  const isPull = pulledUsd >= PULL_MIN_USD && !moved;
  if (moved) notes.push(`The wallets that removed ${usd(pulledUsd)} of liquidity put ${usd(readdedUsd)} back into the coin's pools afterwards, so the liquidity moved; nobody took it.`);
  if (isPull) {
    const first = insiderPulls[0]!;
    const who = insiderPulls.every((l) => l.byCreator) ? "the coin's creator" : insiderPulls.some((l) => l.byCreator) ? "the coin's creator and wallets linked to it" : "a group of linked wallets";
    headline = `You weren't unlucky, the pool was emptied. ${mins(first.ts - buys[0]!.ts)} after your first buy, ${who} took ${usd(pulledUsd)} of liquidity out of ${insiderPulls.some((l) => mine.swaps.some((m) => m.pool === l.pool)) ? "the pool you were trading in" : "the coin's pool"}${insiderAdds > 0 && pulledUsd > insiderAdds ? `, ${usd(pulledUsd - insiderAdds)} more than it had put in` : ""}. There was little left to sell into.`;
    // Both at once: say who was selling to you before the pull, too.
    if (isExit && top) {
      const n = top.wallets.length;
      headline += ` Before that, ${top.hasCreator ? `the creator and ${n - 1} linked wallet${n === 2 ? "" : "s"}` : `${n} linked wallets`} made ${pct(top.shareOfSelling)} of the selling while you bought, and ${usd(top.total.realized)} on the coin.`;
    }
  } else if (isExit && top) {
    const who = top.hasCreator ? `the coin's creator and ${top.wallets.length - 1} linked wallet${top.wallets.length === 2 ? "" : "s"}` : `${top.wallets.length} wallets that look like one person`;
    // "Cheaper" only when it is: a group that paid about what you paid gets no such clause.
    const ratio = top.total.avgBuy && youAvg ? youAvg / top.total.avgBuy : null;
    const entry = ratio !== null && ratio >= 1.5 ? ` They bought ${ratio.toFixed(1)}× cheaper than you and` : " They";
    headline = `You weren't unlucky, you were someone's exit. While you were buying, ${pct(top.shareOfSelling)} of everything sold came from ${who}.${entry} made ${usd(top.total.realized)} on this coin.`;
  } else if (top && top.shareOfSelling >= 0.05) {
    headline = `No single group was selling to you. The biggest linked group made ${pct(top.shareOfSelling)} of the selling while you bought, below the ${pct(EXIT_SHARE)} this calls a hidden seller; the selling came from many unrelated wallets.`;
  } else {
    headline = `No linked wallets were selling while you bought. ${sells.length ? `${soldBy.size} unrelated wallets sold ${usd(sellUsd)} in that window.` : "Nobody sold in that window."}`;
  }

  const timeline: TimelineRow[] = [
    ...mine.swaps.map((s) => ({ ts: s.ts, who: "you" as const, side: s.side, usd: s.usd, price: s.price, tx: s.tx })),
    ...sells.filter((s) => inGroup.has(s.maker)).map((s) => ({ ts: s.ts, who: inGroup.get(s.maker)!, side: s.side, usd: s.usd, price: s.price, tx: s.tx })),
  ]
    .sort((a, b) => a.ts - b.ts)
    .slice(0, 200);

  const r = base(isPull ? "PULLED" : isExit ? "EXIT" : "NO_HIDDEN_SELLER", headline);
  r.pulls = pulls;
  r.insiderAddedUsd = insiderAdds;
  r.insiderReaddedUsd = readdedUsd;
  r.poolNowUsd = poolNowUsd;
  r.exitToo = isPull && isExit && top ? { group: top.id, wallets: top.wallets.length, hasCreator: top.hasCreator, shareOfSelling: top.shareOfSelling, soldUsd: top.soldInWindowUsd, realizedUsd: top.total.realized } : null;
  // The creator's record, widened to the wallets its own funder set up.
  // CoinMarketCap's record first, then one Autopsy already read from the chain; a live run reads the chain
  // itself when the record has funder-linked pulls on this chain to match against. Replays never call out.
  let creatorFunder = info.creator ? (facts.get(info.creator)?.fundingSource ?? knownFunder(chain.platform, info.creator)?.funder ?? null) : null;
  if (!creatorFunder && info.creator && !cmc.replaying && fundersOnRecord(chain.platform)) {
    const f = await Promise.race([chainFunder(chain.platform, info.creator).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 45_000).unref())]);
    if (f) {
      creatorFunder = f.funder;
      rememberFunder(chain.platform, f);
    }
  }
  r.creatorHistory = relatedPulls(chain.platform, info.creator, creatorFunder, exchanges).filter((p) => !sameAddress(p.token, token));
  // A live finding is remembered, so the creator's next coin is flagged. Replays never write.
  if (isPull && !cmc.replaying && insiderPulls[0]) {
    const first = insiderPulls[0];
    learnPull({ platform: chain.platform, wallet: first.wallet, funder: facts.get(first.wallet)?.fundingSource ?? null, token, symbol: info.symbol, usd: Math.round(pulledUsd), addedUsd: Math.round(insiderAdds), ts: first.ts, minutesAfterLaunch: info.firstTradeAt ? (first.ts - info.firstTradeAt) / 60_000 : null, tx: first.tx });
  }
  // Price line: the trades around your buys, extended to the last insider pull when it came later.
  let priced = market.swaps;
  const lastPull = insiderPulls.reduce((m, l) => Math.max(m, l.ts), 0);
  if (lastPull > win.end) priced = [...priced, ...(await fetchSwaps(cmc, { platform: chain.platform, token, start: win.end, end: lastPull + 5 * 60_000, maxPages: 8 })).swaps];
  const pts = priced.filter((s) => s.price > 0 && !s.excluded).sort((a, b) => a.ts - b.ts);
  const step = Math.max(1, Math.ceil(pts.length / 300));
  r.prices = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((s) => ({ ts: s.ts, price: s.price }));
  r.timeline = [...timeline, ...insiderPulls.map((l) => ({ ts: l.ts, who: l.group ?? "creator", side: "remove" as const, usd: l.usd, price: 0, tx: l.tx }))].sort((a, b) => a.ts - b.ts);
  r.you = { stats: youStats, window: win, holdingUsd, holdingAtPriceUsd, lossUsd };
  r.window = { sellUsd, buyUsd, sellers: soldBy.size, truncated: market.truncated };
  r.groups = reports;
  r.topSellers = topSellers.slice(0, 15).map(([w, s]) => ({ wallet: w, soldUsd: s, group: inGroup.get(w) ?? null }));
  return finish(r);
}
