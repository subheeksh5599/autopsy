// Sends a live watch's warnings where people actually look: a Telegram chat, or any
// webhook. Configured from the environment; with nothing set, nothing is sent.
//
//   TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID   a bot message per warning
//   WATCH_WEBHOOK_URL                        a JSON POST per warning (Discord, Slack, your own)
import type { Alert, Snapshot } from "./watcher.js";
import { CHAINS } from "./env.js";

export type Post = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number }>;

/** The warnings worth waking someone for. A holder's own trade confirmation is not one. */
export const PUSHED: ReadonlySet<Alert["kind"]> = new Set(["pool_pull", "creator_selling", "group_selling", "bundle_exit", "known_puller"]);

const TITLE: Record<Alert["kind"], string> = {
  pool_pull: "Liquidity pulled",
  creator_selling: "Creator selling",
  group_selling: "Linked wallets selling",
  bundle_exit: "Launch bundle leaving",
  known_puller: "Creator has emptied pools before",
  you_traded: "Your trade",
};

/** The message text, the same for every channel. */
export function message(a: Alert, s: Pick<Snapshot, "token" | "chain">): string {
  const chain = CHAINS[s.chain.platform];
  const tx = a.tx && chain ? `\n${chain.tx(a.tx)}` : "";
  return `⚠️ ${s.token.symbol || "coin"} on ${s.chain.name}: ${TITLE[a.kind]}\n${a.text}${tx}`;
}

export interface Notifier {
  /** Where warnings go, for the startup line. Never includes a token. */
  targets: string[];
  send(a: Alert, s: Pick<Snapshot, "token" | "chain">): Promise<void>;
}

export function notifier(env: Record<string, string | undefined> = process.env, post: Post = fetch as unknown as Post): Notifier {
  const tg = env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID ? { token: env.TELEGRAM_BOT_TOKEN, chat: env.TELEGRAM_CHAT_ID } : null;
  const hook = env.WATCH_WEBHOOK_URL && /^https:\/\//.test(env.WATCH_WEBHOOK_URL) ? env.WATCH_WEBHOOK_URL : null;
  const targets = [...(tg ? [`Telegram chat ${tg.chat}`] : []), ...(hook ? [`webhook ${new URL(hook).host}`] : [])];
  return {
    targets,
    async send(a, s) {
      if (!PUSHED.has(a.kind)) return;
      const text = message(a, s);
      const jobs: Promise<unknown>[] = [];
      if (tg) jobs.push(post(`https://api.telegram.org/bot${tg.token}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: tg.chat, text, disable_web_page_preview: true }) }));
      // `content` is what Discord reads, `text` what Slack reads; the rest is for your own code.
      if (hook) jobs.push(post(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: text, text, alert: a, coin: { chain: s.chain.platform, address: s.token.address, symbol: s.token.symbol } }) }));
      // A failed delivery never stops the watch.
      await Promise.allSettled(jobs);
    },
  };
}
