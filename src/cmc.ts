// The only module that talks to CoinMarketCap's REST API.
//
// Every call goes out with the key in the X-CMC_PRO_API_KEY header (never in a URL),
// is retried when CoinMarketCap answers "system busy" or rate-limited, and is logged
// with the credit_count the API reports for it. In record mode each answer is also
// written to disk; in replay mode answers come only from disk, so tests and judges
// can run the whole product with no key, no network and no credits.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

export const API_BASE = "https://pro-api.coinmarketcap.com";
/** CoinMarketCap's anonymous surface: the same paths with no key, rate-limited per IP. */
export const KEYLESS_BASE = `${API_BASE}/public-api`;
/** Spacing between keyless calls. */
export const KEYLESS_SPACING_MS = 2000;
/** Anonymous-tier throttles: 1022 "limit for anonymous access" and 1011 "hourly limit". */
const KEYLESS_THROTTLE = new Set(["1022", "1011"]);

export type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface CallLog {
  method: "GET" | "POST";
  path: string;
  /** Query parameters or JSON body, never the key. */
  request: Record<string, unknown>;
  status: number;
  credits: number;
  ms: number;
  at: string;
  replayed: boolean;
}

export interface Recording {
  method: "GET" | "POST";
  path: string;
  request: Record<string, unknown>;
  status: number;
  recordedAt: string;
  body: unknown;
}

export class CmcError extends Error {
  constructor(
    readonly path: string,
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(`${path}: ${message} (HTTP ${status}, code ${code})`);
  }
}

export class MissingRecording extends Error {
  constructor(readonly request: string) {
    super(`replay: no recorded answer for ${request}`);
  }
}

export type Mode = { kind: "live" } | { kind: "record"; dir: string } | { kind: "replay"; dir: string };

export interface CmcOptions {
  key?: string;
  mode?: Mode;
  fetcher?: Fetcher;
  sleep?: (ms: number) => Promise<void>;
  /** Attempts for a busy or rate-limited answer before giving up. */
  attempts?: number;
  /**
   * Use CoinMarketCap's keyless /public-api surface and send no key. Swaps, token info,
   * liquidity changes and candles answer there; holder records are throttled hard and the
   * new-coin list and exchange wallets need a key.
   */
  keyless?: boolean;
}

const sorted = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "").sort(([a], [b]) => a.localeCompare(b)));

/** The identity of a request: method, path and its sorted parameters or body. */
export function requestKey(method: string, p: string, request: Record<string, unknown>): string {
  return `${method} ${p} ${JSON.stringify(sorted(request))}`;
}

/**
 * Where the n-th occurrence of a request is recorded. A live watch asks the same
 * question repeatedly (the liquidity list, every catch-up) and gets a different answer
 * each time, so each occurrence keeps its own file and replays in the same order.
 */
export function recordingFile(dir: string, method: string, p: string, request: Record<string, unknown>, occurrence = 0): string {
  const key = requestKey(method, p, request) + (occurrence ? `#${occurrence}` : "");
  return path.join(dir, `${createHash("sha256").update(key).digest("hex").slice(0, 24)}.json.gz`);
}

/** "Try again" answers: HTTP 429, 1008 (minute limit), 502/503/504 from the gateway, and 500 "system is busy". */
export function isRetryable(status: number, body: unknown): boolean {
  const s = (body as { status?: { error_code?: unknown; error_message?: unknown } } | null)?.status;
  const code = String(s?.error_code ?? "");
  return status === 429 || code === "1008" || status === 502 || status === 503 || status === 504 || (status >= 500 && /busy|try again/i.test(String(s?.error_message ?? "")));
}

export class Cmc {
  readonly calls: CallLog[] = [];
  private key: string;
  private readonly mode: Mode;
  private readonly fetcher: Fetcher;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly attempts: number;
  readonly keyless: boolean;
  /** Called after every call, for a live trace. */
  onCall: ((c: CallLog) => void) | null = null;
  private last = 0;
  /** How many times each request has been made in this session, for recording and replay order. */
  private readonly seen = new Map<string, number>();

  constructor(opts: CmcOptions = {}) {
    this.key = opts.key ?? "";
    this.mode = opts.mode ?? { kind: "live" };
    this.fetcher = opts.fetcher ?? (fetch as unknown as Fetcher);
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.attempts = opts.attempts ?? 5;
    this.keyless = opts.keyless === true;
    if (this.keyless) this.key = "";
    if (this.mode.kind !== "live" && this.mode.kind !== "record") return;
    if (!this.key && !this.keyless) throw new Error("CMC_API_KEY is not set (see .env.example), and keyless mode was not asked for");
    if (this.mode.kind === "record") mkdirSync(this.mode.dir, { recursive: true });
  }

  /** Where on-disk caches belong: the shared data dir live, the recording's own dir otherwise. */
  get cacheDir(): string | null {
    return this.mode.kind === "live" ? null : this.mode.dir;
  }

  get replaying(): boolean {
    return this.mode.kind === "replay";
  }

  get creditsUsed(): number {
    return this.calls.reduce((n, c) => n + c.credits, 0);
  }

  get(p: string, params: Record<string, string | number | undefined> = {}): Promise<unknown> {
    return this.send("GET", p, sorted(params));
  }

  post(p: string, body: Record<string, unknown>): Promise<unknown> {
    return this.send("POST", p, sorted(body));
  }

  private async send(method: "GET" | "POST", p: string, request: Record<string, unknown>): Promise<unknown> {
    const started = Date.now();
    const key = requestKey(method, p, request);
    const occurrence = this.seen.get(key) ?? 0;
    this.seen.set(key, occurrence + 1);
    if (this.mode.kind === "replay") {
      // Past the last recorded occurrence, the latest answer stands.
      let n = occurrence;
      while (n > 0 && !existsSync(recordingFile(this.mode.dir, method, p, request, n))) n--;
      const file = recordingFile(this.mode.dir, method, p, request, n);
      if (!existsSync(file)) throw new MissingRecording(key);
      const rec = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as Recording;
      this.log(method, p, request, rec.status, rec.body, started, true);
      return this.unwrap(p, rec.status, rec.body);
    }
    const qs = method === "GET" ? new URLSearchParams(Object.entries(request).map(([k, v]) => [k, String(v)])).toString() : "";
    const url = `${this.keyless ? KEYLESS_BASE : API_BASE}${p}${qs ? `?${qs}` : ""}`;
    const headers: Record<string, string> = { Accept: "application/json" };
    if (!this.keyless) headers["X-CMC_PRO_API_KEY"] = this.key;
    if (method === "POST") headers["Content-Type"] = "application/json";
    let status = 0;
    let body: unknown = null;
    for (let attempt = 0; attempt < this.attempts; attempt++) {
      // 600 requests a minute on Startup: each call books the next slot 110 ms after the last, so parallel callers queue instead of bursting.
      // The anonymous tier is shared per IP: two seconds apart.
      const slot = Math.max(Date.now(), this.last + (this.keyless ? KEYLESS_SPACING_MS : 110));
      this.last = slot;
      if (slot > Date.now()) await this.sleep(slot - Date.now());
      const res = await this.fetcher(url, { method, headers, ...(method === "POST" ? { body: JSON.stringify(request) } : {}) });
      status = res.status;
      body = await res.json().catch(() => null);
      const throttled = this.keyless && KEYLESS_THROTTLE.has(String((body as { status?: { error_code?: unknown } } | null)?.status?.error_code ?? ""));
      if (!isRetryable(status, body) && !throttled) break;
      if (attempt === this.attempts - 1) break;
      // The anonymous tier wants a real pause: 15 s, 30 s, 60 s.
      await this.sleep(throttled || (this.keyless && status === 429) ? Math.min(60_000, 15_000 * 2 ** attempt) : Math.min(8000, 600 * 2 ** attempt));
    }
    const text = JSON.stringify(body);
    if (this.key && text.includes(this.key)) throw new Error("refusing to keep an answer that contains the API key");
    if (this.mode.kind === "record" && !isRetryable(status, body) && !(this.keyless && KEYLESS_THROTTLE.has(String((body as { status?: { error_code?: unknown } } | null)?.status?.error_code ?? "")))) {
      const rec: Recording = { method, path: p, request, status, recordedAt: new Date().toISOString(), body };
      writeFileSync(recordingFile(this.mode.dir, method, p, request, occurrence), gzipSync(JSON.stringify(rec)));
    }
    this.log(method, p, request, status, body, started, false);
    return this.unwrap(p, status, body);
  }

  private log(method: "GET" | "POST", p: string, request: Record<string, unknown>, status: number, body: unknown, started: number, replayed: boolean) {
    const s = (body as { status?: { credit_count?: unknown } } | null)?.status;
    const c: CallLog = { method, path: p, request, status, credits: Number(s?.credit_count ?? 0) || 0, ms: Date.now() - started, at: new Date().toISOString(), replayed };
    this.calls.push(c);
    this.onCall?.(c);
  }

  private unwrap(p: string, status: number, body: unknown): unknown {
    const s = (body as { status?: { error_code?: unknown; error_message?: unknown } } | null)?.status;
    const code = String(s?.error_code ?? (status === 200 ? "0" : status));
    if (status !== 200 || (code !== "0" && code !== "")) throw new CmcError(p, status, code, String(s?.error_message || `HTTP ${status}`));
    return (body as { data?: unknown }).data;
  }
}
