// HTTP API and the built website, on one port.
//
//   npx tsx src/server.ts [--port=8790] [--replay]
//
// Without CMC_API_KEY (or with --replay) the server answers from the recorded real
// cases only, so the site works for anyone with no key and no credits.
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { Cmc, CmcError } from "./cmc.js";
import { autopsy, InputError, type Report } from "./autopsy.js";
import { CHAINS, ROOT, loadEnv } from "./env.js";
import { Playback, Stream, streamFile } from "./stream.js";
import { Watcher, type Snapshot } from "./watcher.js";
import { notifier } from "./notify.js";
import { PULLERS_FILE, type PastPull } from "./pullers.js";

loadEnv();
const argv = process.argv.slice(2);
const port = Number(argv.find((a) => a.startsWith("--port="))?.split("=")[1] ?? process.env.PORT ?? 8790);
const forceKeyless = process.env.CMC_KEYLESS === "1";
const key = forceKeyless ? "" : (process.env.CMC_API_KEY ?? "");
const replayOnly = argv.includes("--replay") || process.env.AUTOPSY_MODE === "replay";
/** With a key: everything live. Without one: live autopsies over CoinMarketCap's keyless tier, recorded watches. */
const live = !!key && !replayOnly;
const keylessLive = !key && !replayOnly;
const MODE: "live" | "keyless" | "replay" = live ? "live" : keylessLive ? "keyless" : "replay";
/** Answers that mean the key cannot make this call (plan limits, a reverted or invalid key): retry it keyless. */
const PLAN_CODES = new Set(["1001", "1002", "1005", "1006", "1013"]);
const FIXTURES = path.join(ROOT, "fixtures");
/** The landing page (Next.js static export) at /, the dashboard (Vite) at /dashboard/. */
const LANDING = path.join(ROOT, "landing", "out");
const DASHBOARD = path.join(ROOT, "dashboard", "dist");
/** Links from the earlier one-site layout, kept working. */
const MOVED: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^\/case\/([a-z0-9-]+)\/?$/, (m) => `/dashboard/#/cases/${m[1]}`],
  [/^\/(watch|census)\/?$/, (m) => `/dashboard/#/${m[1]}`],
];

// --- recorded cases ---------------------------------------------------------

interface CaseFile {
  platform: string;
  token: string;
  wallet: string;
  now: number;
}

const cases = new Map<string, { file: CaseFile; report: Report }>();
async function loadCases() {
  if (!existsSync(FIXTURES)) return;
  for (const id of readdirSync(FIXTURES).sort()) {
    const f = path.join(FIXTURES, id, "case.json");
    if (!existsSync(f)) continue;
    const file = JSON.parse(readFileSync(f, "utf8")) as CaseFile;
    const report = await autopsy(new Cmc({ mode: { kind: "replay", dir: path.join(FIXTURES, id) } }), file);
    cases.set(id, { file, report });
  }
}

// --- live autopsies: cached, and rate-limited per address so a public URL cannot burn the plan ---

const cache = new Map<string, { at: number; report: Report }>();
const hits = new Map<string, number[]>();
let creditsLive = 0;
const CACHE_MS = 10 * 60_000;
const PER_MINUTE = 6;

function limited(ip: string): boolean {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(ip, list);
  return list.length > PER_MINUTE;
}

/** The anonymous tier is shared per IP, so keyless autopsies run one at a time. */
let keylessQueue: Promise<unknown> = Promise.resolve();
function keylessAutopsy(q: { platform: string; token: string; wallet: string }): Promise<Report> {
  const run = keylessQueue.then(() => autopsy(new Cmc({ keyless: true }), q));
  keylessQueue = run.catch(() => undefined);
  return run;
}

async function liveAutopsy(q: { platform: string; token: string; wallet: string }): Promise<Report> {
  if (!live) return keylessAutopsy(q);
  const cmc = new Cmc({ key });
  try {
    const report = await autopsy(cmc, q);
    creditsLive += cmc.creditsUsed;
    return report;
  } catch (e) {
    // The key cannot make this call any more (a plan that reverted, a revoked key): the keyless tier can.
    if (e instanceof CmcError && PLAN_CODES.has(e.code)) {
      const r = await keylessAutopsy(q);
      r.notes.unshift(`The API key was refused (${e.message}), so this ran on CoinMarketCap's keyless tier instead.`);
      return r;
    }
    throw e;
  }
}

// --- live watches --------------------------------------------------------------

interface WatchEntry {
  id: string;
  watcher: Watcher;
  clients: Set<ServerResponse>;
  lastViewer: number;
  replay: boolean;
}
const watches = new Map<string, WatchEntry>();
const MAX_WATCHES = 3;
/** Live watches also post warnings to Telegram or a webhook when those are configured. */
const notify = notifier();
const IDLE_MS = 5 * 60_000;
setInterval(() => {
  for (const [id, w] of watches) {
    if (w.clients.size === 0 && Date.now() - w.lastViewer > IDLE_MS) {
      w.watcher.stop();
      watches.delete(id);
    }
  }
}, 30_000).unref();

function sse(res: ServerResponse, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function attach(entry: WatchEntry, res: ServerResponse) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  entry.clients.add(res);
  entry.lastViewer = Date.now();
  sse(res, "snapshot", entry.watcher.snapshot());
  const beat = setInterval(() => res.write(": keep-alive\n\n"), 15_000);
  res.on("close", () => {
    clearInterval(beat);
    entry.clients.delete(res);
    entry.lastViewer = Date.now();
  });
}

function wire(entry: WatchEntry) {
  let pending = false;
  entry.watcher.on("update", () => {
    if (pending) return;
    pending = true;
    // At most four snapshots a second to each viewer.
    setTimeout(() => {
      pending = false;
      const s: Snapshot = entry.watcher.snapshot();
      for (const c of entry.clients) sse(c, "snapshot", s);
    }, 250);
  });
  entry.watcher.on("alert", (a) => {
    for (const c of entry.clients) sse(c, "alert", a);
    if (!entry.replay) void notify.send(a, entry.watcher.snapshot());
  });
  entry.watcher.on("budget", (spent: number) => {
    for (const c of entry.clients) sse(c, "ended", { reason: `This watch stopped at its credit cap after spending ${spent.toFixed(0)} credits.` });
  });
  entry.watcher.on("error", () => {
    // Catch-up errors are retried on the next tick; the stream keeps running.
  });
}

// Recorded live sessions, summarised once at start by playing each through the watcher.
interface SessionSummary {
  id: string;
  symbol: string;
  chain: string;
  recordedAt: number;
  messages: number;
  alerts: Record<string, number>;
  firstPull: string | null;
}
const sessions: SessionSummary[] = [];
async function loadSessions() {
  if (!existsSync(FIXTURES)) return;
  for (const id of readdirSync(FIXTURES).sort()) {
    const dir = path.join(FIXTURES, id);
    if (!existsSync(path.join(dir, "watch.json")) || !streamFile(dir)) continue;
    const c = JSON.parse(readFileSync(path.join(dir, "watch.json"), "utf8")) as { platform: string; token: string; now: number };
    try {
      const src = new Playback(streamFile(dir)!, 0);
      const w = new Watcher(new Cmc({ mode: { kind: "replay", dir } }), src, { platform: c.platform, token: c.token, now: () => c.now, discoverAt: c.now });
      await w.start();
      await src.done;
      const s = w.snapshot();
      w.stop();
      sessions.push({ id, symbol: s.token.symbol, chain: s.chain.name, recordedAt: c.now, messages: s.stream.messages, alerts: s.alerts.reduce<Record<string, number>>((m, a) => ({ ...m, [a.kind]: (m[a.kind] ?? 0) + 1 }), {}), firstPull: s.alerts.filter((a) => a.kind === "pool_pull").pop()?.text ?? null });
    } catch (e) {
      console.error(`session ${id}: ${(e as Error).message}`);
    }
  }
  // Sessions with a pull first: that is the moment the watcher exists for.
  sessions.sort((a, b) => Number(!!b.firstPull) - Number(!!a.firstPull) || b.recordedAt - a.recordedAt);
}

async function startReplayWatch(session?: string): Promise<WatchEntry | null> {
  const id = session && sessions.some((s) => s.id === session) ? session : sessions[0]?.id;
  if (!id) return null;
  const dir = path.join(FIXTURES, id);
  const c = JSON.parse(readFileSync(path.join(dir, "watch.json"), "utf8")) as { platform: string; token: string; you?: string; now: number };
  const source = new Playback(streamFile(dir)!, 8);
  const watcher = new Watcher(new Cmc({ mode: { kind: "replay", dir } }), source, { platform: c.platform, token: c.token, you: c.you, now: () => c.now, discoverAt: c.now });
  await watcher.start();
  const entry: WatchEntry = { id: `replay-${Date.now().toString(36)}`, watcher, clients: new Set(), lastViewer: Date.now(), replay: true };
  wire(entry);
  watches.set(entry.id, entry);
  return entry;
}

// --- routing -------------------------------------------------------------------------

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let s = "";
  for await (const c of req) {
    s += c;
    if (s.length > 10_000) throw new InputError("request too large");
  }
  return s ? (JSON.parse(s) as Record<string, unknown>) : {};
}

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".mp4": "video/mp4", ".webm": "video/webm", ".json": "application/json", ".txt": "text/plain", ".ico": "image/x-icon", ".woff": "font/woff", ".jpg": "image/jpeg" };

function sendFile(res: ServerResponse, file: string, status = 200) {
  const ext = path.extname(file);
  const immutable = file.includes(`${path.sep}assets${path.sep}`) || file.includes(`${path.sep}_next${path.sep}static${path.sep}`);
  res.writeHead(status, { "Content-Type": TYPES[ext] ?? "application/octet-stream", "Cache-Control": immutable ? "public, max-age=31536000, immutable" : "no-cache" });
  createReadStream(file).pipe(res);
}

/** A file inside root, or null; never escapes root. */
function inside(root: string, urlPath: string): string | null {
  const file = path.join(root, path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, ""));
  if (!file.startsWith(root)) return null;
  if (existsSync(file) && statSync(file).isFile()) return file;
  const html = path.join(file, "index.html");
  return existsSync(html) ? html : null;
}

function serveStatic(res: ServerResponse, urlPath: string) {
  for (const [re, to] of MOVED) {
    const m = re.exec(urlPath);
    if (m) {
      res.writeHead(301, { Location: to(m) });
      return res.end();
    }
  }
  if (urlPath === "/dashboard") {
    res.writeHead(301, { Location: "/dashboard/" });
    return res.end();
  }
  if (urlPath.startsWith("/dashboard/")) {
    if (!existsSync(DASHBOARD)) return json(res, 404, { error: "the dashboard is not built: run `npm run build:web`" });
    // Routes live in the hash, so every other path under /dashboard/ is the app itself.
    return sendFile(res, inside(DASHBOARD, urlPath.slice("/dashboard".length)) ?? path.join(DASHBOARD, "index.html"));
  }
  if (!existsSync(LANDING)) return json(res, 404, { error: "the landing page is not built: run `npm run build:web`" });
  const file = inside(LANDING, urlPath);
  return file ? sendFile(res, file) : sendFile(res, path.join(LANDING, "404.html"), 404);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  const ip = String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress ?? "").split(",")[0]!.trim();
  try {
    if (url.pathname === "/api/health") {
      return json(res, 200, { mode: MODE, chains: Object.keys(CHAINS), cases: cases.size, sessions: sessions.length, watches: watches.size, creditsUsed: creditsLive });
    }
    if (url.pathname === "/api/cases") {
      return json(res, 200, [...cases.entries()].map(([id, c]) => ({ id, chain: c.report.chain, token: c.report.token, wallet: c.file.wallet, verdict: c.report.verdict, headline: c.report.headline, lossUsd: c.report.you.lossUsd, ranAt: c.report.ranAt })));
    }
    const caseMatch = /^\/api\/cases\/([a-z0-9-]+)$/.exec(url.pathname);
    if (caseMatch) {
      const c = cases.get(caseMatch[1]!);
      return c ? json(res, 200, c.report) : json(res, 404, { error: "no such case" });
    }
    if (url.pathname === "/api/autopsy") {
      const chain = url.searchParams.get("chain") ?? "solana";
      const token = (url.searchParams.get("token") ?? "").trim();
      const wallet = (url.searchParams.get("wallet") ?? "").trim();
      const recorded = [...cases.values()].find((c) => c.file.platform === chain && c.file.token === token && c.file.wallet === wallet);
      if (MODE === "replay") {
        if (recorded) return json(res, 200, recorded.report);
        return json(res, 503, { error: "This server runs on recorded cases only, so it can only show those." });
      }
      const k = `${chain}:${token}:${wallet}`;
      const hit = cache.get(k);
      if (hit && Date.now() - hit.at < CACHE_MS) return json(res, 200, hit.report);
      if (limited(ip)) return json(res, 429, { error: "Too many autopsies from this address in the last minute. Try again shortly." });
      const report = await liveAutopsy({ platform: chain, token, wallet });
      cache.set(k, { at: Date.now(), report });
      return json(res, 200, report);
    }
    if (url.pathname === "/api/census") {
      const f = path.join(ROOT, "docs", "census", "latest.json");
      if (!existsSync(f)) return json(res, 404, { error: "no census has been run yet" });
      const extra = (name: string) => (existsSync(name) ? JSON.parse(readFileSync(name, "utf8")) : null);
      const readd = extra(path.join(ROOT, "docs", "census", "readd-check.json")) as { summary: unknown } | null;
      const reg = extra(PULLERS_FILE) as { wallets: number; walletsWithMoreThanOne: number; pulls: PastPull[] } | null;
      const counts = new Map<string, PastPull[]>();
      for (const p of reg?.pulls ?? []) counts.set(p.wallet, [...(counts.get(p.wallet) ?? []), p]);
      return json(res, 200, {
        ...JSON.parse(readFileSync(f, "utf8")),
        putBack: readd?.summary ?? null,
        creators: reg ? { wallets: reg.wallets, repeat: [...counts.values()].filter((x) => x.length > 1) } : null,
      });
    }
    if (url.pathname === "/api/watch" && req.method === "POST") {
      const b = await body(req);
      const replay = !live || b.replay === true;
      if (replay) {
        const entry = await startReplayWatch(typeof b.session === "string" ? b.session : undefined);
        return entry ? json(res, 200, { id: entry.id, replay: true }) : json(res, 404, { error: "no recorded watch session" });
      }
      const chain = String(b.chain ?? "");
      const token = String(b.token ?? "").trim();
      const you = typeof b.wallet === "string" && b.wallet.trim() ? b.wallet.trim() : undefined;
      const existing = [...watches.values()].find((w) => !w.replay && w.watcher.snapshot().token.address === token);
      if (existing) return json(res, 200, { id: existing.id, replay: false });
      if ([...watches.values()].filter((w) => !w.replay).length >= MAX_WATCHES) return json(res, 429, { error: `This server watches at most ${MAX_WATCHES} coins at once. Try again in a few minutes.` });
      if (limited(ip)) return json(res, 429, { error: "Too many requests from this address in the last minute." });
      // A busy coin streams hundreds of messages a minute at 0.025 credits each: each public watch is capped.
      const watcher = new Watcher(new Cmc({ key }), new Stream(key), { platform: chain, token, you, creditCap: Number(process.env.WATCH_CREDIT_CAP ?? 300) });
      await watcher.start();
      const entry: WatchEntry = { id: Math.random().toString(36).slice(2, 10), watcher, clients: new Set(), lastViewer: Date.now(), replay: false };
      wire(entry);
      watches.set(entry.id, entry);
      return json(res, 200, { id: entry.id, replay: false });
    }
    if (url.pathname === "/api/watch/sessions") return json(res, 200, sessions);
    const watchMatch = /^\/api\/watch\/([a-z0-9-]+)\/stream$/.exec(url.pathname);
    if (watchMatch) {
      const entry = watches.get(watchMatch[1]!);
      return entry ? attach(entry, res) : json(res, 404, { error: "this watch has ended" });
    }
    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "not found" });
    return serveStatic(res, url.pathname);
  } catch (e) {
    if (e instanceof InputError) return json(res, 400, { error: e.message });
    if (e instanceof CmcError) return json(res, 502, { error: `CoinMarketCap answered: ${e.message}` });
    console.error(e);
    return json(res, 500, { error: (e as Error).message });
  }
});

await loadCases();
await loadSessions();
/** Behind a reverse proxy set HOST=127.0.0.1: the rate limit reads x-forwarded-for, which only the proxy may set. */
const host = process.env.HOST || undefined;
server.listen(port, host, () => console.log(`autopsy on http://localhost:${port} · ${MODE === "live" ? "live" : MODE === "keyless" ? "keyless (no key: live autopsies on the public tier, recorded watches)" : "recorded cases only"} · ${cases.size} recorded cases`));
