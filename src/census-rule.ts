// The census rule, in one place. Every surface that counts or lists emptied coins uses these.
//
// A coin counts when real money moved in its first hours: at least MIN_USD bought, or at least
// MIN_USD sold. (Counting on selling alone hid every coin whose buyers never got to sell: on Base,
// 11 pools emptied with almost nothing sold.) "Emptied" = the creator or a linked group removed at
// least PULL_USD of liquidity and at least as much as it had put in.

export const MIN_USD = 1_000;
export const PULL_USD = 200;
/** A linked group that made at least this share of the early selling "dumped" the coin. */
export const DUMP_SHARE = 0.3;

export interface CensusRow {
  error?: string;
  sellUsd: number;
  /** What buyers put in during the window; absent on rows written before the rule counted buying. */
  buyUsd?: number;
  insiderPullUsd: number;
  netFromPoolUsd: number;
  topGroupShare: number;
  topGroupProfitUsd: number;
  minutesToPull: number | null;
}

export const isCounted = (r: CensusRow) => !r.error && (r.sellUsd >= MIN_USD || (r.buyUsd ?? 0) >= MIN_USD);
export const isPulled = (r: CensusRow) => r.insiderPullUsd >= PULL_USD && r.netFromPoolUsd >= 0;
export const isEmptied = (r: CensusRow) => isCounted(r) && isPulled(r);

/** Upper median, as every published census figure has used. */
export const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : 0);

export function ruleText(hours: number): string {
  return `A coin counts when its first ${hours}h had at least $${MIN_USD} of buying or of selling. "Dumped by one group" = one group of wallets tied by strong evidence (same funder within 6 h, funded by a member, CoinMarketCap's launch-bundle tag on 20 or fewer wallets, or the creator) made at least ${DUMP_SHARE * 100}% of the selling. "Pool emptied by insiders" = the creator or such a group removed at least $${PULL_USD} of liquidity and at least as much as it had added.`;
}

/** The headline numbers a census file's summary carries, from its rows. */
export function tally<R extends CensusRow>(rows: R[], hours: number) {
  const counted = rows.filter(isCounted);
  const dumped = counted.filter((r) => r.topGroupShare >= DUMP_SHARE);
  const pulled = counted.filter(isPulled);
  const either = counted.filter((r) => r.topGroupShare >= DUMP_SHARE || isPulled(r));
  return {
    coinsListed: rows.length,
    coinsCounted: counted.length,
    rule: ruleText(hours),
    dumpedByOneGroup: { coins: dumped.length, share: counted.length ? dumped.length / counted.length : 0 },
    poolPulledByInsiders: {
      coins: pulled.length,
      share: counted.length ? pulled.length / counted.length : 0,
      medianMinutesToPull: median(pulled.map((r) => r.minutesToPull ?? 0)),
      takenFromBuyersUsd: Math.round(pulled.reduce((n, r) => n + r.netFromPoolUsd, 0)),
      medianTakenUsd: Math.round(median(pulled.map((r) => r.netFromPoolUsd))),
    },
    either: { coins: either.length, share: counted.length ? either.length / counted.length : 0 },
    medianTopGroupShare: median(counted.map((r) => r.topGroupShare)),
    groupProfitUsd: Math.round(dumped.reduce((n, r) => n + Math.max(0, r.topGroupProfitUsd), 0)),
  };
}
