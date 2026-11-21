// The HTTP server as a judge or a buyer meets it: started for real, on recorded cases
// only (no key, no network), and exercised route by route.
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROOT } from "../src/env.js";

const PORT = 18_790 + Math.floor(Math.random() * 500);
const base = `http://127.0.0.1:${PORT}`;
let server: ChildProcess;
let log = "";

beforeAll(async () => {
  server = spawn(process.execPath, ["--import", "tsx", path.join(ROOT, "src", "server.ts"), "--replay", `--port=${PORT}`], {
    cwd: ROOT,
    // No key and no watch targets reach this server, whatever the developer's .env holds.
    env: { ...process.env, CMC_API_KEY: "", AUTOPSY_MODE: "replay", TELEGRAM_BOT_TOKEN: "", WATCH_WEBHOOK_URL: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout!.on("data", (d: Buffer) => (log += d.toString()));
  server.stderr!.on("data", (d: Buffer) => (log += d.toString()));
  for (let i = 0; i < 200 && !log.includes("autopsy on http"); i++) await new Promise((r) => setTimeout(r, 100));
  if (!log.includes("autopsy on http")) throw new Error(`server did not start:\n${log}`);
}, 30_000);

afterAll(() => {
  server?.kill();
});

const get = (p: string, init?: RequestInit) => fetch(base + p, { redirect: "manual", ...init });

describe("the server, on recorded cases only", () => {
  it("says what it is running on", async () => {
    const h = (await (await get("/api/health")).json()) as { mode: string; cases: number };
    expect(h.mode).toBe("replay");
    expect(h.cases).toBeGreaterThanOrEqual(5);
    expect(log).toContain("recorded cases only");
  });

  it("lists the recorded cases and serves each report, creator history included", async () => {
    const list = (await (await get("/api/cases")).json()) as { id: string; verdict: string }[];
    expect(list.map((c) => c.id)).toEqual(expect.arrayContaining(["apocrycoin", "dot", "elon", "fiona", "slop"]));
    const slop = (await (await get("/api/cases/slop")).json()) as { verdict: string; creatorHistory: { symbol: string }[] };
    expect(slop.verdict).toBe("PULLED");
    expect(slop.creatorHistory[0]!.symbol).toBe("Artificial");
    expect((await get("/api/cases/nope")).status).toBe(404);
  });

  it("answers a recorded autopsy by its addresses, and refuses a new one without saying anything false", async () => {
    const ok = await get("/api/autopsy?chain=bsc&token=0xac1bf2a0ea7a93ab9a1ba9c807612704fe2b1cab&wallet=0x605c1f229115c7312c286bf9eadaa39ec4b19c84");
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { verdict: string }).verdict).toBe("PULLED");
    const no = await get("/api/autopsy?chain=solana&token=So11111111111111111111111111111111111111112&wallet=So11111111111111111111111111111111111111112");
    expect(no.status).toBe(503);
    expect(((await no.json()) as { error: string }).error).toMatch(/recorded cases only/);
  });

  it("serves the census", async () => {
    const c = (await (await get("/api/census")).json()) as { summary: { coinsCounted: number } };
    expect(c.summary.coinsCounted).toBeGreaterThan(0);
  });

  it("never serves a file outside the built site, however the path is written", async () => {
    for (const p of ["/../.env", "/..%2f.env", "/%2e%2e/%2e%2e/.env", "/dashboard/../../.env", "/dashboard/..%2f..%2f.env", "/..%5c.env"]) {
      const r = await get(p);
      const body = await r.text();
      expect(body, p).not.toMatch(/CMC_API_KEY\s*=/);
    }
  });

  it("redirects the old one-site links into the dashboard", async () => {
    const r = await get("/case/elon");
    expect(r.status).toBe(301);
    expect(r.headers.get("location")).toBe("/dashboard/#/cases/elon");
    expect((await get("/watch")).headers.get("location")).toBe("/dashboard/#/watch");
  });

  it("plays a recorded live watch back over server-sent events", async () => {
    const sessions = (await (await get("/api/watch/sessions")).json()) as { id: string; symbol: string }[];
    const hub = sessions.find((s) => s.symbol === "HUBLEND")!;
    const start = (await (await get("/api/watch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ replay: true, session: hub.id }) })).json()) as { id: string; replay: boolean };
    expect(start.replay).toBe(true);
    const res = await get(`/api/watch/${start.id}/stream`);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const reader = res.body!.getReader();
    let text = "";
    const until = Date.now() + 10_000;
    while (!text.includes("event: snapshot") && Date.now() < until) text += new TextDecoder().decode((await reader.read()).value);
    await reader.cancel();
    expect(text).toContain("event: snapshot");
    expect(text).toContain('"symbol":"HUBLEND"');
  }, 20_000);

  it("refuses a request body over the size limit", async () => {
    const r = await get("/api/watch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pad: "x".repeat(20_000) }) });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });
});
