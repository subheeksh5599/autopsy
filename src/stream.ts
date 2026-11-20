// CoinMarketCap's on-chain WebSocket: one connection, many subscriptions, pings at
// the interval the server asks for, reconnect with backoff, and duplicate pushes
// dropped. In record mode every message is written to disk with its arrival time;
// a recording can be played back through the same interface with no key.
import { appendFileSync, createReadStream, existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import WebSocket from "ws";

export const STREAM_URL = "wss://pro-stream.coinmarketcap.com/v1";
/** Credits CoinMarketCap charges per message received. */
export const CREDITS_PER_MESSAGE = 0.025;

export interface Sub {
  channel: string;
  params: Record<string, unknown>;
}

export interface Push {
  channel: string;
  params: Record<string, unknown>;
  data: Record<string, unknown>;
  ts: number;
}

export interface StreamStats {
  connected: boolean;
  messages: number;
  credits: number;
  subscriptions: number;
  reconnects: number;
  errors: string[];
  lastMessageAt: number | null;
}

export interface Source {
  readonly stats: StreamStats;
  subscribe(subs: Sub[]): void;
  onPush(fn: (p: Push) => void): void;
  onStatus(fn: (s: StreamStats) => void): void;
  close(): void;
}

/** A session's recorded stream: gzipped once the recording is finished, plain while it is being written. */
export function streamFile(dir: string): string | null {
  for (const f of ["stream.jsonl.gz", "stream.jsonl"]) if (existsSync(path.join(dir, f))) return path.join(dir, f);
  return null;
}

/** Identity of a swap or liquidity push, so the token0 and token1 copies count once. */
export function pushId(p: Push): string | null {
  const tx = p.data.tx ?? p.data.txn;
  if (!tx) return null;
  return `${p.channel}:${String(tx)}:${String(p.data.lgid ?? p.data.iix ?? "")}`;
}

export class Stream implements Source {
  readonly stats: StreamStats = { connected: false, messages: 0, credits: 0, subscriptions: 0, reconnects: 0, errors: [], lastMessageAt: null };
  private ws: WebSocket | null = null;
  private readonly subs = new Map<string, Sub>();
  private readonly pushFns: ((p: Push) => void)[] = [];
  private readonly statusFns: ((s: StreamStats) => void)[] = [];
  private readonly seen = new Set<string>();
  private readonly seenOrder: string[] = [];
  private ping: NodeJS.Timeout | null = null;
  private nextId = 1;
  private closed = false;
  /** Each message is appended as it arrives, so a crash keeps everything up to it. */
  private recorder: string | null = null;

  constructor(
    private readonly key: string,
    opts: { record?: string } = {},
  ) {
    if (!key) throw new Error("CMC_API_KEY is not set (see .env.example)");
    if (opts.record) {
      writeFileSync(opts.record, "");
      this.recorder = opts.record;
    }
    this.connect();
  }

  onPush(fn: (p: Push) => void) {
    this.pushFns.push(fn);
  }

  onStatus(fn: (s: StreamStats) => void) {
    this.statusFns.push(fn);
  }

  subscribe(subs: Sub[]) {
    for (const s of subs) {
      const k = `${s.channel}|${JSON.stringify(s.params)}`;
      if (this.subs.has(k)) continue;
      this.subs.set(k, s);
      this.send({ id: this.nextId++, method: "subscribe", channel: s.channel, params: s.params });
    }
  }

  close() {
    this.closed = true;
    if (this.ping) clearInterval(this.ping);
    this.ws?.close(1000);
  }

  private send(msg: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private status() {
    for (const f of this.statusFns) f(this.stats);
  }

  private connect() {
    const ws = new WebSocket(STREAM_URL, { headers: { "X-CMC_PRO_API_KEY": this.key } });
    this.ws = ws;
    ws.on("open", () => {
      this.stats.connected = true;
      // The server sends no welcome and drops a quiet connection after about 50 s: ping every 10 s from the start.
      if (this.ping) clearInterval(this.ping);
      this.ping = setInterval(() => this.send({ id: this.nextId++, method: "ping" }), 10_000);
      for (const s of this.subs.values()) this.send({ id: this.nextId++, method: "subscribe", channel: s.channel, params: s.params });
      this.status();
    });
    ws.on("message", (raw) => this.handle(raw.toString()));
    ws.on("close", (code) => {
      this.stats.connected = false;
      if (this.ping) clearInterval(this.ping);
      if (code === 4100 || code === 4101 || code === 4102) this.stats.errors.push(`closed ${code}: key refused or plan has no stream access`);
      this.status();
      if (this.closed || code >= 4100) return;
      this.stats.reconnects++;
      setTimeout(() => this.connect(), Math.min(30_000, 1000 * 2 ** Math.min(5, this.stats.reconnects)));
    });
    ws.on("error", (e) => {
      this.stats.errors.push(e.message);
    });
  }

  private handle(text: string) {
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }
    this.stats.messages++;
    this.stats.credits = this.stats.messages * CREDITS_PER_MESSAGE;
    this.stats.lastMessageAt = Date.now();
    if (this.recorder) appendFileSync(this.recorder, JSON.stringify({ at: Date.now(), m }) + "\n");
    if (typeof m.ping_interval_ms === "number" && m.ping_interval_ms > 0) {
      if (this.ping) clearInterval(this.ping);
      this.ping = setInterval(() => this.send({ id: this.nextId++, method: "ping" }), m.ping_interval_ms);
    }
    if (m.type === "ack") {
      this.stats.subscriptions = Number(m.sub_count ?? this.stats.subscriptions);
      this.status();
    }
    if (m.type === "error") {
      const s = m.status as Record<string, unknown> | undefined;
      this.stats.errors.push(`${String(s?.error_code)} ${String(s?.error_message)} ${String(s?.error_detail ?? "")}`.trim());
      this.status();
    }
    if (m.type !== "data") return;
    const p: Push = { channel: String(m.channel), params: (m.params ?? {}) as Record<string, unknown>, data: (m.data ?? {}) as Record<string, unknown>, ts: Number(m.ts) || Date.now() };
    const id = pushId(p);
    if (id) {
      if (this.seen.has(id)) return;
      this.seen.add(id);
      this.seenOrder.push(id);
      if (this.seenOrder.length > 20_000) this.seen.delete(this.seenOrder.shift()!);
    }
    for (const f of this.pushFns) f(p);
  }
}

/** Plays a recorded session back, at its real pace multiplied by `speed` (0 = as fast as possible). */
export class Playback implements Source {
  readonly stats: StreamStats = { connected: false, messages: 0, credits: 0, subscriptions: 0, reconnects: 0, errors: [], lastMessageAt: null };
  private readonly pushFns: ((p: Push) => void)[] = [];
  private readonly statusFns: ((s: StreamStats) => void)[] = [];
  private stopped = false;
  readonly done: Promise<void>;

  constructor(file: string, speed = 0) {
    this.done = this.play(file, speed);
  }

  onPush(fn: (p: Push) => void) {
    this.pushFns.push(fn);
  }
  onStatus(fn: (s: StreamStats) => void) {
    this.statusFns.push(fn);
  }
  subscribe() {
    // The recording already holds the subscriptions it was made with.
  }
  close() {
    this.stopped = true;
  }

  private async play(file: string, speed: number) {
    await Promise.resolve();
    this.stats.connected = true;
    for (const f of this.statusFns) f(this.stats);
    const seen = new Set<string>();
    let prev: number | null = null;
    const raw = createReadStream(file);
    const lines = createInterface({ input: file.endsWith(".gz") ? raw.pipe(createGunzip()) : raw });
    for await (const line of lines) {
      if (this.stopped) break;
      if (!line.trim()) continue;
      const { at, m } = JSON.parse(line) as { at: number; m: Record<string, unknown> };
      if (speed > 0 && prev !== null && at > prev) await new Promise((r) => setTimeout(r, Math.min(5000, (at - prev!) / speed)));
      prev = at;
      this.stats.messages++;
      this.stats.credits = this.stats.messages * CREDITS_PER_MESSAGE;
      this.stats.lastMessageAt = at;
      if (m.type === "ack") this.stats.subscriptions = Number(m.sub_count ?? this.stats.subscriptions);
      if (m.type !== "data") continue;
      const p: Push = { channel: String(m.channel), params: (m.params ?? {}) as Record<string, unknown>, data: (m.data ?? {}) as Record<string, unknown>, ts: Number(m.ts) || at };
      const id = pushId(p);
      if (id) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      for (const f of this.pushFns) f(p);
    }
    this.stats.connected = false;
    for (const f of this.statusFns) f(this.stats);
  }
}
