import { describe, expect, it } from "vitest";
import { createBot, formatCensus, LIMITS, type Fetch, type StartWatch } from "../src/bot.js";
import type { Alert, Snapshot } from "../src/watcher.js";

const TOKEN = "123456:TEST-not-a-real-token";
const ELON = { chain: "bsc", token: "0xac1bf2a0ea7a93ab9a1ba9c807612704fe2b1cab", wallet: "0x605c1f229115c7312c286bf9eadaa39ec4b19c84" };

/** A fake Telegram: records every sendMessage, answers getMe and getUpdates. */
function telegram(updates: unknown[] = []) {
  const sent: { chat: number; text: string }[] = [];
  const urls: string[] = [];
  const fetch: Fetch = async (url, init) => {
    urls.push(url);
    const body = JSON.parse(init.body) as { chat_id?: number; text?: string };
    const method = url.split("/").pop();
    // The real getUpdates holds the request open until something arrives (long polling).
    if (method === "getUpdates") await new Promise((r) => setTimeout(r, 5));
    if (method === "sendMessage") sent.push({ chat: body.chat_id!, text: body.text! });
    const result = method === "getMe" ? { username: "autopsy_test_bot" } : method === "getUpdates" ? updates.splice(0) : true;
    return { ok: true, status: 200, json: async () => ({ ok: true, result }) };
  };
  return { fetch, sent, urls };
}
const say = (text: string, chat = 7) => ({ update_id: 1, message: { chat: { id: chat }, text } });

describe("telegram bot", () => {
  it("replays a recorded case through the same tool the agents use, with the verdict in words", async () => {
    const t = telegram();
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: null });
    await bot.update(say("/case slop"));
    const text = t.sent.at(-1)!.text;
    expect(text).toMatch(/^SLOP on Solana · Pool emptied/);
    expect(text).toContain("the coin's creator took $42,899");
    expect(text).toContain("This creator has done it before: Artificial ($35,115)");
    expect(text).toContain("Replayed from a recording.");
  });

  it("says when the match is the creator's funder, not the creator (UOFD on Base)", async () => {
    const t = telegram();
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: null });
    await bot.update(say("/case uofd"));
    const text = t.sent.at(-1)!.text;
    expect(text).toMatch(/^UOFD on Base · Pool emptied/);
    expect(text).toMatch(/The wallet that funded this creator also set up the creators who emptied (BLESS|SSR|CONCONAI)/);
    expect(text).not.toContain("This creator has done it before");
  });

  it("lists the recorded cases, answers the census from the committed file, and the creator record", async () => {
    const t = telegram();
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: null });
    await bot.update(say("/case"));
    expect(t.sent.at(-1)!.text).toContain("/case slop (solana)");
    await bot.update(say("/census@autopsy_test_bot"));
    expect(t.sent.at(-1)!.text).toMatch(/44 emptied by their creator or linked wallets \(68%\), a median 12 min after launch, \$1,251,556/);
    expect(t.sent.at(-1)!.text).toContain("44 of 44 pulls confirmed on-chain.");
    await bot.update(say("/creator solana B4FdybSLQhrNhHGwDkza4uwxWgXS7x1AzN47AumAzaTW"));
    expect(t.sent.at(-1)!.text).toMatch(/has emptied (a pool|\d+ pools) on record/);
  });

  it("refuses what the agent tools refuse: a URL for an address, a wrong chain, missing arguments", async () => {
    const t = telegram();
    let ran = 0;
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: null, call: async (name, args) => {
      const { callTool } = await import("../src/bot.js");
      if (name === "who_took_my_money") ran++;
      return name === "who_took_my_money" ? { ok: false, data: null, text: "token is not a BNB Chain address" } : callTool(name, args);
    } });
    await bot.update(say("/creator solana https://evil.example/x"));
    expect(t.sent.at(-1)!.text).toBe("wallet is not a Solana address");
    await bot.update(say("/creator dogechain abc"));
    expect(t.sent.at(-1)!.text).toMatch(/^unknown chain "dogechain"/);
    await bot.update(say("/check bsc 0xabc"));
    expect(t.sent.at(-1)!.text).toMatch(/^Usage: \/check/);
    expect(ran).toBe(0);
  });

  it("limits live lookups per chat, so a public bot cannot drain the plan", async () => {
    const t = telegram();
    let ran = 0;
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: null, now: () => 1_000, call: async () => {
      ran++;
      return { ok: false, data: null, text: "stub" };
    } });
    for (let i = 0; i < LIMITS.checksPerChat + 2; i++) await bot.update(say(`/check bsc ${ELON.token} ${ELON.wallet}`));
    expect(ran).toBe(LIMITS.checksPerChat);
    expect(t.sent.at(-1)!.text).toMatch(/live lookups per 10 minutes per chat/);
    // another chat still gets its own
    await bot.update(say(`/check bsc ${ELON.token} ${ELON.wallet}`, 8));
    expect(ran).toBe(LIMITS.checksPerChat + 1);
  });

  it("pushes a watch's warnings to the chat that asked, skips the holder's own trades, and /stop ends it", async () => {
    const t = telegram();
    let stopped = 0;
    let fire: ((a: Alert, s: Snapshot) => void) | undefined;
    const snap = { token: { symbol: "HUBLEND", address: "x" }, chain: { platform: "solana", name: "Solana" }, groups: [{ wallets: [1, 2, 3] }] } as unknown as Snapshot;
    const startWatch: StartWatch = async (o) => {
      fire = o.onAlert;
      return { handle: { stop: () => void stopped++ }, snap };
    };
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch });
    await bot.update(say("/watch solana 9oPyXKfsCmvB3ZGmF3r2Rzfbk8GZBVA2CNmuF1yUpump"));
    expect(t.sent.at(-1)!.text).toMatch(/^Watching HUBLEND on Solana: the creator and 3 linked wallets in 1 group\./);
    await bot.update(say("/watch solana 9oPyXKfsCmvB3ZGmF3r2Rzfbk8GZBVA2CNmuF1yUpump"));
    expect(t.sent.at(-1)!.text).toMatch(/already has a watch running/);
    const base = { ts: 0, usd: 104_341, group: null, wallets: [], tx: "3KG9DhB1wq" };
    fire!({ ...base, kind: "you_traded", text: "You sold." }, snap);
    fire!({ ...base, kind: "pool_pull", text: "The coin's creator removed $104,341 of liquidity from the pool." }, snap);
    await new Promise((r) => setTimeout(r, 0));
    const pushed = t.sent.filter((m) => m.text.startsWith("⚠️"));
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.text).toContain("HUBLEND on Solana: Liquidity pulled");
    expect(pushed[0]!.text).toContain("https://solscan.io/tx/3KG9DhB1wq");
    await bot.update(say("/stop"));
    expect(stopped).toBe(1);
    expect(bot.watches.size).toBe(0);
  });

  it("caps live watches across every chat, and says so without a key", async () => {
    const t = telegram();
    const snap = { token: { symbol: "X" }, chain: { name: "Solana" }, groups: [] } as unknown as Snapshot;
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: async () => ({ handle: { stop() {} }, snap }) });
    for (let chat = 1; chat <= LIMITS.watches + 1; chat++) await bot.update(say("/watch solana 9oPyXKfsCmvB3ZGmF3r2Rzfbk8GZBVA2CNmuF1yUpump", chat));
    expect(bot.watches.size).toBe(LIMITS.watches);
    expect(t.sent.at(-1)!.text).toMatch(/runs 2 watches at once/);
    const keyless = createBot({ token: TOKEN, fetch: t.fetch, startWatch: null });
    await keyless.update(say("/watch solana 9oPyXKfsCmvB3ZGmF3r2Rzfbk8GZBVA2CNmuF1yUpump"));
    expect(t.sent.at(-1)!.text).toMatch(/need a CoinMarketCap key/);
  });

  it("logs each command and whether it was answered, but never its arguments", async () => {
    const t = telegram();
    const logs: string[] = [];
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: null, log: (l) => logs.push(l) });
    await bot.update(say("/creator solana B4FdybSLQhrNhHGwDkza4uwxWgXS7x1AzN47AumAzaTW", 42));
    expect(logs[0]).toBe("← chat 42 /creator");
    expect(logs[1]).toMatch(/^→ chat 42 \/creator answered in \d+ ms$/);
    expect(logs.join(" ")).not.toContain("B4Fdyb");
  });

  it("polls getUpdates, answers each message, and never logs the token", async () => {
    const t = telegram([say("/help")]);
    const logs: string[] = [];
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: null, log: (l) => logs.push(l) });
    const stop = new AbortController();
    const run = bot.run(stop.signal);
    await new Promise((r) => setTimeout(r, 20));
    stop.abort();
    await run;
    expect(t.sent[0]!.text).toMatch(/^Autopsy: who took your money/);
    expect(logs.join("\n")).toContain("bot @autopsy_test_bot polling");
    expect(logs.join("\n")).not.toContain(TOKEN);
    expect(t.urls.every((u) => u.startsWith(`https://api.telegram.org/bot${TOKEN}/`))).toBe(true);
  });

  it("answers every wrong input with a usage line instead of a guess", async () => {
    const t = telegram();
    const snap = { token: { symbol: "X" }, chain: { name: "Solana" }, groups: [] } as unknown as Snapshot;
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: async () => ({ handle: { stop() {} }, snap }) });
    const reply = async (text: string) => {
      await bot.update({ update_id: 2, edited_message: { chat: { id: 9 }, text } });
      return t.sent.at(-1)!.text;
    };
    expect(await reply("/stop")).toBe("No watch running in this chat.");
    expect(await reply("/creator solana")).toMatch(/^Usage: \/creator/);
    expect(await reply("/watch solana")).toMatch(/^Usage: \/watch/);
    expect(await reply("/watch dogechain abc")).toMatch(/^unknown chain "dogechain"/);
    expect(await reply("/watch bsc not-an-address")).toBe("That is not a BNB Chain address.");
    expect(await reply("/case nope")).toMatch(/^no recorded case "nope"/);
    expect(await reply("/frobnicate")).toMatch(/^Unknown command\./);
    const before = t.sent.length;
    // A message with no text (a sticker) is ignored; plain text gets the commands, never silence.
    await bot.update({ update_id: 3, message: { chat: { id: 9 } } });
    expect(t.sent.length).toBe(before);
    await bot.update({ update_id: 4, message: { chat: { id: 9 }, text: "just chatting" } });
    expect(t.sent.at(-1)!.text).toMatch(/^Autopsy: who took your money/);
  });

  it("a watch that fails to start frees its slot and says why", async () => {
    const t = telegram();
    const bot = createBot({ token: TOKEN, fetch: t.fetch, startWatch: async () => {
      throw new Error("the coin has no trades this week");
    } });
    await bot.update(say("/watch solana 9oPyXKfsCmvB3ZGmF3r2Rzfbk8GZBVA2CNmuF1yUpump"));
    expect(t.sent.at(-1)!.text).toBe("Could not start the watch: the coin has no trades this week");
    expect(bot.watches.size).toBe(0);
  });

  it("formats the census without inventing a field the file does not have", () => {
    const text = formatCensus({ ranAt: "2026-11-20T10:16:20Z", coinsCounted: 3, emptied: { coins: 1, share: 1 / 3, medianMinutesToPull: 5, takenFromBuyersUsd: 900 }, confirmedOnChain: null, putBackAfterwards: null, largest: [] });
    expect(text).toContain("1 emptied by their creator or linked wallets (33%), a median 5 min after launch, $900 taken");
    expect(text).not.toMatch(/undefined|NaN/);
  });
});
