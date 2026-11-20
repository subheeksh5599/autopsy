// Which wallets are probably one person. Every link carries the reason it was made,
// so a group is never "one person" without evidence a reader can check:
//
//   strong  same_funder   both wallets were first funded by the same wallet
//   strong  funded_by     one wallet was funded by another wallet in the set (or the creator)
//   strong  cmc_bundler   CoinMarketCap tags both as launch-bundle buyers
//   strong  creator       the wallet is the token's creator
//   weak    first_block   both bought in the very first block the token traded
//   weak    co_sell       both sold in the same block, again and again
//
// Only strong links put wallets in a group. On a new coin the first block is full of
// unrelated sniper bots, and busy wallets share blocks by chance, so behaviour alone
// never makes two wallets one person; a weak link is shown only as extra evidence
// between wallets that strong links already joined.
//
// Two rules keep services from passing as people:
// - Exchange wallets (CoinMarketCap's proof-of-reserves list) never link anyone.
// - A shared funder links two wallets only when it funded them within BURST_MS of
//   each other. Someone setting up wallets for a launch funds them in one sitting;
//   a bot service or bridge funds strangers spread over weeks.
// CoinMarketCap's launch-bundle tag links wallets only when it marks a handful of
// holders; on some coins it marks most of them, and then it says nothing about who
// is the same person.
import type { Swap } from "./swaps.js";

export type LinkKind = "same_funder" | "funded_by" | "cmc_bundler" | "creator" | "first_block" | "co_sell";
export const STRONG: ReadonlySet<LinkKind> = new Set(["same_funder", "funded_by", "cmc_bundler", "creator"]);
/** Wallets funded by the same wallet this close together count as one setup. */
export const BURST_MS = 6 * 3_600_000;
/** Above this many tagged wallets, CoinMarketCap's bundle tag is too broad to link anyone. */
export const MAX_BUNDLE = 20;

export interface Link {
  a: string;
  b: string;
  kind: LinkKind;
  /** The shared funder, the block, or the number of shared blocks. */
  detail: string;
  /** For same_funder: how far apart the two wallets were funded. */
  gapMs?: number;
}

export interface HolderFacts {
  fundingSource: string | null;
  fundingTime: number | null;
  tags: string[];
}

export interface Group {
  id: string;
  wallets: string[];
  links: Link[];
  /** "strong" when every wallet is tied in by at least one strong link. */
  confidence: "strong" | "inferred";
  hasCreator: boolean;
}

export interface ClusterInput {
  wallets: Iterable<string>;
  facts: Map<string, HolderFacts>;
  creator: string | null;
  exchangeWallets: Set<string>;
  swaps: Swap[];
  /** The first block the token traded in, when the launch is inside the readable window. */
  firstBlock: number | null;
  /** Minimum shared sell blocks for a co_sell link. */
  coSellMin?: number;
}

const lc = (s: string) => s.toLowerCase();

class Union {
  private readonly parent = new Map<string, string>();
  find(x: string): string {
    let p = this.parent.get(x) ?? x;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }
  join(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export function findLinks(input: ClusterInput): Link[] {
  const wallets = [...new Set(input.wallets)];
  const inSet = new Map(wallets.map((w) => [lc(w), w]));
  const isExchange = (a: string) => input.exchangeWallets.has(lc(a));
  const links: Link[] = [];

  // Funding: shared funder, or funded by a member / the creator.
  const byFunder = new Map<string, { w: string; t: number | null }[]>();
  for (const w of wallets) {
    const f = input.facts.get(w)?.fundingSource;
    if (!f || isExchange(f)) continue;
    const member = inSet.get(lc(f));
    if (member && member !== w) links.push({ a: w, b: member, kind: "funded_by", detail: f });
    else if (input.creator && lc(f) === lc(input.creator) && lc(w) !== lc(input.creator)) links.push({ a: w, b: input.creator, kind: "funded_by", detail: f });
    const list = byFunder.get(lc(f)) ?? [];
    list.push({ w, t: input.facts.get(w)?.fundingTime ?? null });
    byFunder.set(lc(f), list);
  }
  for (const [funder, ws] of byFunder) {
    // Consecutive fundings less than BURST_MS apart form one setup; a wallet with no funding time links to nobody.
    const timed = ws.filter((x): x is { w: string; t: number } => x.t !== null).sort((a, b) => a.t - b.t);
    for (let i = 1; i < timed.length; i++) {
      const gapMs = timed[i]!.t - timed[i - 1]!.t;
      if (gapMs <= BURST_MS) links.push({ a: timed[i - 1]!.w, b: timed[i]!.w, kind: "same_funder", detail: input.facts.get(timed[i]!.w)?.fundingSource ?? funder, gapMs });
    }
  }

  // CoinMarketCap's own launch-bundle tag.
  const tagged = wallets.filter((w) => input.facts.get(w)?.tags.includes("tag_initial_bundler"));
  const bundlers = tagged.length <= MAX_BUNDLE ? tagged : [];
  for (let i = 1; i < bundlers.length; i++) links.push({ a: bundlers[0]!, b: bundlers[i]!, kind: "cmc_bundler", detail: "tag_initial_bundler" });

  // The creator itself.
  if (input.creator) {
    const c = inSet.get(lc(input.creator));
    if (c) for (const b of bundlers) links.push({ a: b, b: c, kind: "creator", detail: "creator also holds the launch bundle" });
  }

  // First-block buyers.
  if (input.firstBlock !== null) {
    const first = [...new Set(input.swaps.filter((s) => s.side === "buy" && s.block === input.firstBlock && inSet.has(lc(s.maker))).map((s) => s.maker))];
    for (let i = 1; i < first.length; i++) links.push({ a: first[0]!, b: first[i]!, kind: "first_block", detail: String(input.firstBlock) });
  }

  // Repeated same-block sells.
  const min = input.coSellMin ?? 3;
  const sellBlocks = new Map<string, Set<number>>();
  for (const s of input.swaps) {
    if (s.side !== "sell" || s.block === null || !inSet.has(lc(s.maker))) continue;
    const set = sellBlocks.get(s.maker) ?? new Set<number>();
    set.add(s.block);
    sellBlocks.set(s.maker, set);
  }
  const sellers = [...sellBlocks.keys()];
  for (let i = 0; i < sellers.length; i++) {
    for (let j = i + 1; j < sellers.length; j++) {
      const A = sellBlocks.get(sellers[i]!)!;
      const B = sellBlocks.get(sellers[j]!)!;
      let shared = 0;
      for (const b of A) if (B.has(b)) shared++;
      // Shared blocks must be most of the quieter wallet's sells, not a coincidence on a busy coin.
      if (shared >= min && shared >= 0.5 * Math.min(A.size, B.size)) links.push({ a: sellers[i]!, b: sellers[j]!, kind: "co_sell", detail: String(shared) });
    }
  }
  return links;
}

export function groupWallets(input: ClusterInput): Group[] {
  const all = findLinks(input);
  const u = new Union();
  for (const l of all) if (STRONG.has(l.kind)) u.join(l.a, l.b);
  const links = all.filter((l) => STRONG.has(l.kind) || u.find(l.a) === u.find(l.b));
  const members = new Map<string, Set<string>>();
  for (const l of links) {
    for (const w of [l.a, l.b]) {
      const r = u.find(w);
      const set = members.get(r) ?? new Set<string>();
      set.add(w);
      members.set(r, set);
    }
  }
  const groups: Group[] = [];
  for (const [root, set] of members) {
    const wallets = [...set].sort();
    const own = links.filter((l) => u.find(l.a) === root);
    const strongTie = new Set(own.filter((l) => STRONG.has(l.kind)).flatMap((l) => [l.a, l.b]));
    const hasCreator = !!input.creator && wallets.some((w) => lc(w) === lc(input.creator!));
    if (wallets.length < 2 && !hasCreator) continue;
    groups.push({ id: wallets[0]!.slice(0, 6), wallets, links: own, confidence: wallets.every((w) => strongTie.has(w)) ? "strong" : "inferred", hasCreator });
  }
  return groups;
}
