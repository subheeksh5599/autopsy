// Live watch on one coin. Alerts when a linked group or the creator starts selling,
// when the pool is emptied, or when the launch-bundle wallets' share falls, from
// CoinMarketCap's on-chain WebSocket. When the coin's swap channel is quiet the
// watcher catches up from the REST swap list, so a stream gap never hides a sale.
import { EventEmitter } from "node:events";
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { Cmc } from "./cmc.js";
import type { Group } from "./cluster.js";
import { discover, type Discovery } from "./discover.js";
import { DATA_DIR, sameAddress } from "./env.js";
import { liquidityChanges, saveFacts, topHolders } from "./sources.js";
import type { Push, Source, StreamStats } from "./stream.js";
import { fetchSwaps, normalize, type Swap } from "./swaps.js";
import { relatedPulls } from "./pullers.js";
import { knownFunder } from "./funding.js";
import { readFileSync } from "node:fs";
import { EXCHANGE_SNAPSHOT } from "./sources.js";

const ago = (ms: number) => (ms < 3_600_000 ? `${Math.max(1, Math.round(ms / 60_000))} min` : ms < 172_800_000 ? `${Math.round(ms / 3_600_000)} h` : `${Math.round(ms / 86_400_000)} days`);

export type AlertKind = "group_selling" | "creator_selling" | "pool_pull" | "bundle_exit" | "you_traded" | "known_puller";

export interface Alert {
  kind: AlertKind;
  ts: number;
  text: string;
  usd: number;
  group: string | null;
  wallets: string[];
  tx: string | null;
}

export interface WatchOptions {
  platform: string;
  token: string;
  /** Your wallet, to mark your own trades. */
  you?: string;
  /** A group selling at least this much inside `windowMs` raises an alert. */
  alertUsd?: number;
  windowMs?: number;
  /** REST catch-up interval when the swap channel is quiet; 0 turns it off. */
  pollMs?: number;
  /** How often to re-record holders (funding sources) while they still hold. */
  snapshotMs?: number;
  /** Stop the watch once the stream and REST reads have cost this many credits. */
  creditCap?: number;
  now?: () => number;
  /** The moment discovery reads history up to; a recording and its replay share it. */
  discoverAt?: number;
}

export interface GroupLive {
  id: string;
  confidence: Group["confidence"];
  hasCreator: boolean;
  wallets: string[];
  reasons: string[];
  soldUsd: number;
  sells: number;
  /** Realised profit on this coin, from the per-wallet stream's pnl_stats. */
  realizedUsd: number;
  /** Latest token balance per wallet, from the per-wallet stream. */
  balances: Record<string, number>;
  lastSellAt: number | null;
}

export interface Snapshot {
  token: Discovery["token"];
  chain: { platform: string; name: string };
  startedAt: number;
  groups: GroupLive[];
  alerts: Alert[];
  swaps: (Swap & { group: string | null; you: boolean })[];
  stream: StreamStats;
  restCatchUps: number;
  creditsRest: number;
  bundleShare: number | null;
  devShare: number | null;
}

const KIND_TEXT: Record<string, string> = {
  same_funder: "funded by one wallet in one sitting",
  funded_by: "funded by a member",
  cmc_bundler: "launch bundle (CoinMarketCap tag)",
  creator: "creator",
  first_block: "first-block buyer",
  co_sell: "sells in the same blocks",
};

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export class Watcher extends EventEmitter {
  private d!: Discovery;
  private readonly groupOf = new Map<string, string>();
  private readonly live = new Map<string, GroupLive>();
  private readonly alerts: Alert[] = [];
  private readonly swaps: Snapshot["swaps"] = [];
  private readonly seen = new Set<string>();
  private readonly recentSells = new Map<string, { ts: number; usd: number; wallet: string }[]>();
  private readonly lastAlert = new Map<string, number>();
  /** Realised profit per wallet on this coin, per group, from pnl_stats. */
  private readonly pnl = new Map<string, Map<string, number>>();
  private lastSwapPush = 0;
  private lastSwapTs = 0;
  private restCatchUps = 0;
  private timers: NodeJS.Timeout[] = [];
  private bundleMax = 0;
  private bundleShare: number | null = null;
  private devShare: number | null = null;
  private readonly startedAt: number;
  private readonly log: string | null;
  private readonly now: () => number;

  constructor(
    private readonly cmc: Cmc,
    private readonly source: Source,
    private readonly opts: WatchOptions,
  ) {
    super();
    this.now = opts.now ?? Date.now;
    this.startedAt = this.now();
    this.log = cmc.cacheDir ? null : path.join(DATA_DIR, "watch", opts.platform, `${opts.token}.jsonl`);
  }

  /** `preset` skips discovery; tests use it to drive the alert rules directly. */
  async start(preset?: Discovery): Promise<Snapshot> {
    this.d = preset ?? (await discover(this.cmc, this.opts.platform, this.opts.token, { now: this.opts.discoverAt ?? this.now() }));
    this.adopt(this.d.groups);
    // Before anything trades: has this coin's creator emptied a pool before?
    // ...or wallets set up by the creator's own funder (exchange wallets on the committed list tie nobody).
    const creator = this.d.token.creator;
    const funder = creator ? (this.d.facts.get(creator)?.fundingSource ?? knownFunder(this.d.chain.platform, creator)?.funder ?? null) : null;
    const past = relatedPulls(this.d.chain.platform, creator, funder, exchangeSnapshot()).filter((p) => !sameAddress(p.token, this.d.token.address));
    if (past.length) {
      const last = past[past.length - 1]!;
      const total = past.reduce((n, p) => n + p.usd, 0);
      const own = past.filter((p) => p.via === "creator").length;
      const who = own === past.length ? "This coin's creator has" : own === 0 ? "The wallet that funded this coin's creator set up other creators who" : "This coin's creator, and other creators set up by the same funder, have";
      this.alert({ kind: "known_puller", ts: this.now(), text: `${who} emptied ${past.length === 1 ? "a pool" : `${past.length} pools`} before: ${usd(total)} out of ${past.map((p) => p.symbol).join(", ")}, the last one ${ago(this.now() - last.ts)} ago.`, usd: total, group: null, wallets: [creator!], tx: last.tx });
    }
    for (const s of this.d.recent) this.addSwap(s, false);
    for (const l of this.d.liquidity) if (l.side === "remove") this.seenRemovals.add(l.tx || `${l.wallet}:${l.ts}`);
    const pid = this.d.chain.platformId;
    const token = this.d.token.address;
    this.source.onPush((p) => this.handle(p));
    this.source.onStatus(() => this.emit("update", this.snapshot()));
    this.source.subscribe([
      { channel: "onchain@transaction", params: { platform_id: pid, address: [token] } },
      { channel: "onchain@liquidity_event", params: { platform_id: pid, address: [token] } },
      { channel: "onchain@holders_metrics", params: { platform_id: pid, address: [token] } },
      ...this.walletSubs(),
    ]);
    const poll = this.opts.pollMs ?? 20_000;
    if (poll > 0 && !this.cmc.replaying) this.timers.push(setInterval(() => void this.catchUp().catch((e: Error) => this.emit("error", e)), poll));
    const snap = this.opts.snapshotMs ?? 10 * 60_000;
    if (snap > 0 && !this.cmc.replaying) this.timers.push(setInterval(() => void this.recordHolders().catch((e: Error) => this.emit("error", e)), snap));
    return this.snapshot();
  }

  stop() {
    for (const t of this.timers) clearInterval(t);
    this.source.close();
  }

  private walletSubs() {
    // Up to 90 wallets per subscription list; the creator and group members first.
    // Original case: Solana addresses are case-sensitive, so the lower-cased lookup keys must not be subscribed.
    const members = [...this.live.values()].flatMap((g) => g.wallets);
    const wallets = [...new Set([...(this.d.token.creator ? [this.d.token.creator] : []), ...members, ...(this.opts.you ? [this.opts.you] : [])])].slice(0, 90);
    return wallets.length ? [{ channel: "onchain@holder_wallet_update", params: { platform_id: this.d.chain.platformId, wallet_address: wallets } }] : [];
  }

  private adopt(groups: Group[]) {
    for (const g of groups) {
      if (this.live.has(g.id)) continue;
      for (const w of g.wallets) this.groupOf.set(w.toLowerCase(), g.id);
      this.live.set(g.id, {
        id: g.id,
        confidence: g.confidence,
        hasCreator: g.hasCreator,
        wallets: g.wallets,
        reasons: [...new Set(g.links.map((l) => KIND_TEXT[l.kind]!))],
        soldUsd: 0,
        sells: 0,
        realizedUsd: 0,
        balances: {},
        lastSellAt: null,
      });
    }
  }

  private group(wallet: string): string | null {
    return this.groupOf.get(wallet.toLowerCase()) ?? null;
  }

  private alert(a: Alert) {
    const key = `${a.kind}:${a.group ?? ""}`;
    const win = this.opts.windowMs ?? 5 * 60_000;
    const prev = this.lastAlert.get(key);
    if (prev !== undefined && a.ts - prev < win) return;
    this.lastAlert.set(key, a.ts);
    this.alerts.unshift(a);
    if (this.alerts.length > 100) this.alerts.pop();
    if (this.log) {
      mkdirSync(path.dirname(this.log), { recursive: true });
      appendFileSync(this.log, JSON.stringify(a) + "\n");
    }
    this.emit("alert", a);
  }

  /** Feeds one swap through the alert rules. `live` is false for the history loaded at start. */
  private addSwap(s: Swap, live: boolean) {
    if (this.seen.has(s.id)) return;
    this.seen.add(s.id);
    this.lastSwapTs = Math.max(this.lastSwapTs, s.ts);
    const g = this.group(s.maker);
    const you = !!this.opts.you && sameAddress(s.maker, this.opts.you);
    this.swaps.unshift({ ...s, group: g, you });
    this.swaps.sort((a, b) => b.ts - a.ts);
    if (this.swaps.length > 300) this.swaps.length = 300;
    if (you && live) this.alert({ kind: "you_traded", ts: s.ts, text: `Your ${s.side} of ${usd(s.usd)} went through.`, usd: s.usd, group: null, wallets: [s.maker], tx: s.tx });
    if (s.side !== "sell") return;
    const isCreator = sameAddress(s.maker, this.d.token.creator);
    if (g) {
      const lg = this.live.get(g)!;
      lg.soldUsd += s.usd;
      lg.sells++;
      lg.lastSellAt = s.ts;
      const win = this.opts.windowMs ?? 5 * 60_000;
      const list = (this.recentSells.get(g) ?? []).filter((x) => s.ts - x.ts < win);
      list.push({ ts: s.ts, usd: s.usd, wallet: s.maker });
      this.recentSells.set(g, list);
      const sum = list.reduce((n, x) => n + x.usd, 0);
      const members = new Set(list.map((x) => x.wallet));
      if (live && (sum >= (this.opts.alertUsd ?? 500) || members.size >= 3)) {
        const label = lg.hasCreator ? "The creator's group" : `A group of ${lg.wallets.length} linked wallets`;
        this.alert({ kind: "group_selling", ts: s.ts, text: `${label} is selling: ${usd(sum)} from ${members.size} wallet${members.size === 1 ? "" : "s"} in the last ${Math.round(win / 60_000)} minutes.`, usd: sum, group: g, wallets: [...members], tx: s.tx });
      }
    }
    if (isCreator && live && s.usd >= 50) this.alert({ kind: "creator_selling", ts: s.ts, text: `The coin's creator sold ${usd(s.usd)}.`, usd: s.usd, group: g, wallets: [s.maker], tx: s.tx });
  }

  private handle(p: Push) {
    const token = this.d.token.address;
    const d = p.data;
    if (p.channel === "onchain@transaction") {
      const s = normalize(d, token);
      if (!s) return;
      this.lastSwapPush = this.now();
      this.addSwap(s, true);
    } else if (p.channel === "onchain@liquidity_event") {
      if (d.tp !== "remove") return;
      this.removal(String(d.ma ?? ""), Math.abs(Number(d.vu) || 0), Number(d.ts) || p.ts, String(d.tx ?? ""));
    } else if (p.channel === "onchain@holders_metrics") {
      if (d.tp === "tag_balance") {
        const th = d.th as Record<string, { thp?: number }> | undefined;
        const b = Number(th?.tag_initial_bundler?.thp);
        const dev = Number(th?.tag_dev?.thp);
        if (Number.isFinite(dev)) this.devShare = dev;
        if (Number.isFinite(b)) {
          this.bundleShare = b;
          this.bundleMax = Math.max(this.bundleMax, b);
          if (this.bundleMax >= 1 && b <= this.bundleMax * 0.75) {
            this.alert({ kind: "bundle_exit", ts: Number(d.ts) || p.ts, text: `Launch-bundle wallets are getting out: their share fell from ${this.bundleMax.toFixed(1)}% to ${b.toFixed(1)}% of supply.`, usd: 0, group: null, wallets: [], tx: null });
          }
        }
      }
    } else if (p.channel === "onchain@holder_wallet_update") {
      if (!sameAddress(String(d.a ?? ""), token)) return;
      const wallet = String(d.wa ?? "");
      const g = this.group(wallet);
      if (!g) return;
      const lg = this.live.get(g)!;
      if (d.tp === "token_balance") lg.balances[wallet] = Number(d.b) || 0;
      if (d.tp === "pnl_stats") {
        const per = this.pnl.get(g) ?? new Map<string, number>();
        per.set(wallet, Number(d.rpnl) || 0);
        this.pnl.set(g, per);
        lg.realizedUsd = [...per.values()].reduce((n, v) => n + v, 0);
      }
    }
    this.emit("update", this.snapshot());
    this.checkBudget();
  }

  private stopped = false;
  /** Ends the watch when its credit cap is reached, so one busy coin cannot drain the plan. */
  private checkBudget() {
    const cap = this.opts.creditCap;
    if (!cap || this.stopped) return;
    const spent = this.source.stats.credits + this.cmc.creditsUsed;
    if (spent < cap) return;
    this.stopped = true;
    this.stop();
    this.emit("budget", spent);
  }

  private readonly seenRemovals = new Set<string>();

  /** A liquidity removal, from the stream or the REST catch-up: alert when the creator, a group, or a large share is pulled. */
  private removal(wallet: string, amount: number, ts: number, tx: string) {
    const id = tx || `${wallet}:${ts}`;
    if (this.seenRemovals.has(id)) return;
    this.seenRemovals.add(id);
    if (ts < this.startedAt - 60_000) return;
    const g = this.group(wallet);
    const isCreator = sameAddress(wallet, this.d.token.creator);
    const big = (this.d.token.liquidityUsd ?? 0) > 0 && amount >= 0.3 * (this.d.token.liquidityUsd ?? 0);
    if (!isCreator && !g && !big) return;
    const who = isCreator ? "The coin's creator" : g ? "A wallet in a linked group" : "A wallet";
    this.alert({ kind: "pool_pull", ts, text: `${who} removed ${usd(amount)} of liquidity from the pool.`, usd: amount, group: g, wallets: [wallet], tx: tx || null });
  }

  /** When the swap channel has been quiet, reads what the REST list has since the last swap seen. */
  async catchUp(): Promise<number> {
    const quiet = this.now() - this.lastSwapPush > (this.opts.pollMs ?? 20_000);
    if (!quiet) return 0;
    const start = this.lastSwapTs ? this.lastSwapTs - 5_000 : this.now() - 120_000;
    const { swaps } = await fetchSwaps(this.cmc, { platform: this.d.chain.platform, token: this.d.token.address, start, end: this.now(), maxPages: 5 });
    this.restCatchUps++;
    for (const l of await liquidityChanges(this.cmc, this.d.chain.platform, this.d.token.address)) if (l.side === "remove") this.removal(l.wallet, l.usd, l.ts, l.tx);
    let added = 0;
    for (const s of swaps) {
      if (this.seen.has(s.id)) continue;
      this.addSwap(s, true);
      added++;
    }
    this.emit("update", this.snapshot());
    return added;
  }

  /** Re-records holders while they hold, and picks up new wallets tied to known groups. */
  async recordHolders() {
    const holders = await topHolders(this.cmc, this.d.chain.platform, this.d.token.address);
    saveFacts(this.d.chain.platform, this.d.token.address, holders, this.now());
  }

  snapshot(): Snapshot {
    return {
      token: this.d.token,
      chain: { platform: this.d.chain.platform, name: this.d.chain.name },
      startedAt: this.startedAt,
      groups: [...this.live.values()].sort((a, b) => b.soldUsd - a.soldUsd).map((g) => ({ ...g, balances: { ...g.balances } })),
      alerts: this.alerts.slice(0, 50),
      swaps: this.swaps.slice(0, 80),
      stream: { ...this.source.stats },
      restCatchUps: this.restCatchUps,
      creditsRest: this.cmc.creditsUsed,
      bundleShare: this.bundleShare,
      devShare: this.devShare,
    };
  }
}

let snapshot: Set<string> | null = null;
/** The committed exchange-wallet list, read once. */
function exchangeSnapshot(): Set<string> {
  if (!snapshot) {
    try {
      snapshot = new Set((JSON.parse(readFileSync(EXCHANGE_SNAPSHOT, "utf8")) as { wallets: string[] }).wallets);
    } catch {
      snapshot = new Set();
    }
  }
  return snapshot;
}
