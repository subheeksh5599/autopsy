// Autopsy as a Telegram bot. Long-polls getUpdates; every command goes through the same tool
// handler as the MCP server, so the bot accepts exactly what the agent tools accept and can say
// nothing the tools did not return.
//
//   TELEGRAM_BOT_TOKEN=... npm run bot
//
//   /check <chain> <coin> <wallet>   who took my money
//   /creator <chain> <wallet>        has this wallet emptied pools before?
//   /census                          how often new coins get emptied
//   /case [id]                       a recorded real case, replayed
//   /watch <chain> <coin> [wallet]   live warnings in this chat (needs a CoinMarketCap key)
//   /stop                            end this chat's watch
//
// The token only ever appears inside the request URL, and no URL is ever logged.
import { Cmc } from "./cmc.js";
import { CHAINS, loadEnv, normAddress } from "./env.js";
import { handle } from "./mcp.js";
import { message, PUSHED } from "./notify.js";
import { Stream } from "./stream.js";
import { Watcher, type Alert, type Snapshot } from "./watcher.js";

type Json = Record<string, unknown>;
export type Fetch = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;
export type CallTool = (name: string, args: Json) => Promise<{ ok: boolean; data: Json | null; text: string }>;

/** Live watches the bot runs; `stop` ends one. Injected so tests never open a socket. */
export interface WatchHandle {
  stop(): void;
}
export type StartWatch = (o: { chain: string; token: string; you?: string; onAlert: (a: Alert, s: Snapshot) => void; onEnd: (why: string) => void }) => Promise<{ handle: WatchHandle; snap: Snapshot }>;

export const LIMITS = {
  /** Live lookups (/check) per chat per 10 minutes. */
  checksPerChat: 3,
  /** Live lookups across every chat per hour: what a public bot may spend. */
  checksPerHour: 40,
  /** Live watches at once, across every chat. */
  watches: 2,
  /** A watch ends after this long. */
  watchMs: 30 * 60_000,
};

const VERDICT: Record<string, string> = {
  PULLED: "Pool emptied",
  EXIT: "Insiders sold into you",
  NO_HIDDEN_SELLER: "No hidden seller",
  NOT_FOUND: "No trades found",
  NO_BUYS: "No buys found",
};

const HELP = [
  "Autopsy: who took your money on a meme coin, from CoinMarketCap's on-chain data.",
  "",
  "/check <chain> <coin> <wallet> · what happened to your money",
  "/creator <chain> <wallet> · has this wallet emptied pools before?",
  "/census · how often new coins get emptied",
  "/case · real recorded losses, replayed",
  "/watch <chain> <coin> [your wallet] · warnings here when the creator or its wallets sell or pull the pool",
  "/stop · end your watch",
  "",
  "Chains: solana, bsc, base. Coins and wallets from the last seven days.",
].join("\n");

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** A report from who_took_my_money / recorded_case as a chat message. */
export function formatReport(r: Json): string {
  const coin = r.coin as { chain: string; symbol: string };
  const you = r.you as { boughtUsd: number; soldUsd: number; notGotBackUsd: number; holdingUsd: number } | null;
  const pulls = (r.pulls as { usd: number; by: string; explorer: string }[]) ?? [];
  const past = (r.creatorHistory as { symbol: string; tookUsd: number; tx: string; by: string }[]) ?? [];
  const groups = (r.linkedGroups as { wallets: number; shareOfSellingWhileYouBought: number; hasCreator: boolean }[]) ?? [];
  const lines = [`${coin.symbol} on ${coin.chain} · ${VERDICT[String(r.verdict)] ?? String(r.verdict)}`, "", String(r.headline)];
  if (you) lines.push("", `You put in ${usd(you.boughtUsd)}, got back ${usd(you.soldUsd)}, still hold ${usd(you.holdingUsd)}.`);
  for (const p of pulls.slice(0, 3)) lines.push(`Pool pull by the ${p.by}: ${usd(p.usd)}\n${p.explorer}`);
  const own = past.filter((p) => p.by === "this creator");
  const kin = past.filter((p) => p.by !== "this creator");
  if (own.length) lines.push("", `This creator has done it before: ${own.map((p) => `${p.symbol} (${usd(p.tookUsd)})`).join(", ")}.`);
  if (kin.length) lines.push("", `The wallet that funded this creator also set up the creators who emptied ${kin.map((p) => `${p.symbol} (${usd(p.tookUsd)})`).join(", ")}.`);
  const top = groups[0];
  if (top && !pulls.length) lines.push("", `Biggest linked group: ${top.wallets} wallets, ${Math.round(top.shareOfSellingWhileYouBought * 100)}% of the selling while you bought${top.hasCreator ? ", creator included" : ""}.`);
  const src = r.source as { calls: number; credits: number; replayed: boolean };
  lines.push("", src.replayed ? "Replayed from a recording." : `${src.calls} CoinMarketCap calls.`);
  return lines.join("\n");
}

export function formatTrackRecord(r: Json): string {
  const pulls = (r.pulls as { symbol: string; putInUsd: number; tookUsd: number; minutesAfterLaunch: number | null; at: string; explorer: string }[]) ?? [];
  if (!pulls.length) return `No pulls on record for ${String(r.wallet)}.\nAutopsy's record holds the pulls its census and earlier autopsies confirmed on-chain; it is not every pull on the chain.`;
  return [`${String(r.wallet)} has emptied ${pulls.length === 1 ? "a pool" : `${pulls.length} pools`} on record:`, ...pulls.map((p) => `· ${p.symbol}: put in ${usd(p.putInUsd)}, took ${usd(p.tookUsd)}${p.minutesAfterLaunch !== null ? `, ${Math.round(p.minutesAfterLaunch)} min after launch` : ""} (${p.at.slice(0, 16).replace("T", " ")} UTC)\n  ${p.explorer}`)].join("\n");
}

export function formatCensus(r: Json): string {
  const e = r.emptied as { coins: number; share: number; medianMinutesToPull: number; takenFromBuyersUsd: number } | undefined;
  const chain = r.confirmedOnChain as { pulls: number; confirmed: number } | null;
  const largest = (r.largest as { symbol: string; chain: string; tookBeyondPutInUsd: number; minutesAfterLaunch: number | null }[]) ?? [];
  const back = r.putBackAfterwards as { pulls: number; noReadd: number } | null;
  const lines = [`Census of ${String(r.coinsCounted)} new coins (${String(r.ranAt).slice(0, 10)}):`];
  if (e) lines.push(`${e.coins} emptied by their creator or linked wallets (${Math.round(e.share * 100)}%), a median ${Math.round(e.medianMinutesToPull)} min after launch, ${usd(e.takenFromBuyersUsd)} taken beyond what was put in.`);
  if (chain) lines.push(`${chain.confirmed} of ${chain.pulls} pulls confirmed on-chain.`);
  if (back) lines.push(`${back.noReadd} of ${back.pulls} pulling wallets never put it back.`);
  lines.push("", "Largest:", ...largest.map((c) => `· ${c.symbol} (${c.chain}): ${usd(c.tookBeyondPutInUsd)}${c.minutesAfterLaunch !== null ? `, ${Math.round(c.minutesAfterLaunch)} min after launch` : ""}`));
  return lines.join("\n");
}

/** Through the MCP handler: same schema checks, same refusals. */
export const callTool: CallTool = async (name, args) => {
  const out = (await handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } })) as { result?: { isError?: boolean; structuredContent?: Json; content?: { text: string }[] } } | null;
  const res = out?.result;
  return { ok: !!res && !res.isError, data: res?.structuredContent ?? null, text: res?.content?.[0]?.text ?? "failed" };
};

export interface BotDeps {
  token: string;
  fetch: Fetch;
  call?: CallTool;
  startWatch?: StartWatch | null;
  now?: () => number;
  log?: (line: string) => void;
}

export function createBot(d: BotDeps) {
  const call = d.call ?? callTool;
  const now = d.now ?? Date.now;
  const log = d.log ?? ((l: string) => console.log(l));
  const api = (method: string, body: Json) => d.fetch(`https://api.telegram.org/bot${d.token}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const checks: { chat: number; ts: number }[] = [];
  const busy = new Set<number>();
  const watches = new Map<number, WatchHandle>();

  async function send(chat: number, text: string) {
    // Telegram's limit is 4096 characters.
    const r = await api("sendMessage", { chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true }).catch((e: Error) => {
      log(`sendMessage to ${chat} failed: ${e.message}`);
      return null;
    });
    if (r && !r.ok) {
      const why = ((await r.json().catch(() => null)) as { description?: string } | null)?.description;
      log(`sendMessage to ${chat} failed (HTTP ${r.status}${why ? `: ${why}` : ""})`);
    }
  }

  function allowCheck(chat: number): string | null {
    const t = now();
    while (checks.length && t - checks[0]!.ts > 3_600_000) checks.shift();
    if (checks.length >= LIMITS.checksPerHour) return "The bot has run its live lookups for this hour. /case and /census still answer; try /check again later.";
    if (checks.filter((c) => c.chat === chat && t - c.ts < 600_000).length >= LIMITS.checksPerChat) return `${LIMITS.checksPerChat} live lookups per 10 minutes per chat. Try again shortly.`;
    checks.push({ chat, ts: t });
    return null;
  }

  async function command(chat: number, text: string): Promise<void> {
    const [head = "", ...args] = text.trim().split(/\s+/);
    const cmd = head.toLowerCase().replace(/@.*$/, "");
    if (cmd === "/start" || cmd === "/help") return send(chat, HELP);
    if (cmd === "/case" && args[0]) await send(chat, "Replaying the recorded case…");
    if (cmd === "/census") {
      const r = await call("rug_census", { top: 5 });
      return send(chat, r.ok && r.data ? formatCensus(r.data) : r.text);
    }
    if (cmd === "/case") {
      if (!args[0]) {
        const r = await call("recorded_case", {});
        const cases = ((r.data?.cases as { id: string; chain: string }[]) ?? []).map((c) => `/case ${c.id} (${c.chain})`);
        return send(chat, ["Real recorded losses, replayed with no network:", ...cases].join("\n"));
      }
      const r = await call("recorded_case", { id: args[0] });
      return send(chat, r.ok && r.data ? formatReport(r.data) : r.text);
    }
    if (cmd === "/creator") {
      if (args.length !== 2) return send(chat, "Usage: /creator <solana|bsc|base> <wallet>");
      const r = await call("creator_track_record", { chain: args[0]!.toLowerCase(), wallet: args[1]! });
      return send(chat, r.ok && r.data ? formatTrackRecord(r.data) : r.text);
    }
    if (cmd === "/check") {
      if (args.length !== 3) return send(chat, "Usage: /check <solana|bsc|base> <coin address> <your wallet>");
      if (busy.has(chat)) return send(chat, "Your last lookup is still running.");
      const refused = allowCheck(chat);
      if (refused) return send(chat, refused);
      busy.add(chat);
      await send(chat, "Reading the coin's trades from CoinMarketCap. This takes 20 seconds to a couple of minutes.");
      try {
        const r = await call("who_took_my_money", { chain: args[0]!.toLowerCase(), token: args[1]!, wallet: args[2]! });
        return await send(chat, r.ok && r.data ? formatReport(r.data) : r.text);
      } finally {
        busy.delete(chat);
      }
    }
    if (cmd === "/watch") {
      if (!d.startWatch) return send(chat, "Live watches need a CoinMarketCap key on this server. /check still works.");
      if (args.length < 2 || args.length > 3) return send(chat, "Usage: /watch <solana|bsc|base> <coin address> [your wallet]");
      if (watches.has(chat)) return send(chat, "This chat already has a watch running. /stop ends it.");
      if (watches.size >= LIMITS.watches) return send(chat, `The bot runs ${LIMITS.watches} watches at once and both are taken. Try again later.`);
      const chain = CHAINS[args[0]!.toLowerCase()];
      if (!chain) return send(chat, `unknown chain "${args[0]}": use ${Object.keys(CHAINS).join(", ")}`);
      const token = normAddress(chain, args[1]!);
      const you = args[2] ? normAddress(chain, args[2]) : undefined;
      if (!token || (args[2] && !you)) return send(chat, `That is not a ${chain.name} address.`);
      const platform = args[0]!.toLowerCase();
      watches.set(chat, { stop() {} });
      await send(chat, "Finding the creator's wallets and the groups tied to it…");
      try {
        let timer: NodeJS.Timeout | undefined;
        const end = (why: string) => {
          if (timer) clearTimeout(timer);
          watches.get(chat)?.stop();
          if (watches.delete(chat)) void send(chat, `Watch ended: ${why}`);
        };
        const { handle: h, snap } = await d.startWatch({
          chain: platform,
          token: chain.evm ? token : args[1]!.trim(),
          you: you && !chain.evm ? args[2]!.trim() : (you ?? undefined),
          onAlert: (a, s) => {
            if (PUSHED.has(a.kind)) void send(chat, message(a, s));
          },
          onEnd: end,
        });
        watches.set(chat, h);
        timer = setTimeout(() => end(`${LIMITS.watchMs / 60_000} minutes are up. /watch again to keep going.`), LIMITS.watchMs);
        timer.unref?.();
        const wallets = snap.groups.reduce((n, g) => n + g.wallets.length, 0);
        return await send(chat, `Watching ${snap.token.symbol || "the coin"} on ${snap.chain.name}: the creator and ${wallets} linked wallets in ${snap.groups.length} ${snap.groups.length === 1 ? "group" : "groups"}. You'll get a message here when they sell or pull the pool. /stop ends it.`);
      } catch (e) {
        watches.delete(chat);
        return send(chat, `Could not start the watch: ${(e as Error).message}`);
      }
    }
    if (cmd === "/stop") {
      const h = watches.get(chat);
      if (!h) return send(chat, "No watch running in this chat.");
      h.stop();
      watches.delete(chat);
      return send(chat, "Watch stopped.");
    }
    if (cmd.startsWith("/")) return send(chat, `Unknown command. ${HELP.split("\n").slice(2, 9).join("\n")}`);
    // Anything else (a pasted address, a question) gets the commands, so the chat is never silent.
    return send(chat, HELP);
  }

  /** One Telegram update. Exported for tests. */
  async function update(u: Json): Promise<void> {
    const m = (u.message ?? u.edited_message) as { chat?: { id: number }; text?: string } | undefined;
    if (!m?.chat || typeof m.text !== "string") return;
    // The command name only: arguments are wallets and coins, and never the token.
    const name = m.text.trim().split(/\s+/)[0]!.toLowerCase().replace(/@.*$/, "").slice(0, 20);
    const started = now();
    log(`← chat ${m.chat.id} ${name.startsWith("/") ? name : "(text)"}`);
    try {
      await command(m.chat.id, m.text);
      log(`→ chat ${m.chat.id} ${name.startsWith("/") ? name : "(text)"} answered in ${now() - started} ms`);
    } catch (e) {
      log(`command failed: ${(e as Error).message}`);
      await send(m.chat.id, "Something went wrong reading that. Try again in a minute.");
    }
  }

  /** Long-polls until `signal` aborts. */
  async function run(signal?: AbortSignal): Promise<void> {
    let offset = 0;
    const me = (await (await api("getMe", {})).json()) as { ok: boolean; result?: { username: string } };
    if (!me.ok) throw new Error("Telegram refused the bot token (getMe)");
    log(`bot @${me.result?.username} polling · live watches ${d.startWatch ? "on" : "off (no key)"}`);
    while (!signal?.aborted) {
      const r = await api("getUpdates", { offset, timeout: 50, allowed_updates: ["message"] }).catch(() => null);
      const body = r?.ok ? ((await r.json()) as { ok: boolean; result: (Json & { update_id: number })[] }) : null;
      if (!body?.ok) {
        await new Promise((res) => setTimeout(res, 5_000));
        continue;
      }
      for (const u of body.result) {
        offset = u.update_id + 1;
        void update(u);
      }
    }
  }

  return { update, run, watches };
}

/** Live watches on the real WebSocket, with the server's credit cap. */
export function liveWatches(key: string): StartWatch {
  return async ({ chain, token, you, onAlert, onEnd }) => {
    const w = new Watcher(new Cmc({ key }), new Stream(key), { platform: chain, token, you, creditCap: Number(process.env.WATCH_CREDIT_CAP ?? 300) });
    w.on("alert", (a: Alert) => onAlert(a, w.snapshot()));
    w.on("budget", (spent: number) => onEnd(`it reached its credit cap (${Math.round(spent)} credits).`));
    w.on("error", () => {});
    const snap = await w.start();
    return { handle: { stop: () => w.stop() }, snap };
  };
}

// Run as a bot when started directly.
if (process.argv[1] && /(^|[\\/])bot\.(ts|js|mjs)$/.test(process.argv[1])) {
  loadEnv();
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error("set TELEGRAM_BOT_TOKEN (from @BotFather) in .env");
    process.exit(2);
  }
  const key = process.env.CMC_KEYLESS === "1" ? "" : (process.env.CMC_API_KEY ?? "");
  const bot = createBot({ token, fetch: fetch as unknown as Fetch, startWatch: key ? liveWatches(key) : null });
  await bot.run();
}
