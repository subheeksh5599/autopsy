// Settings and the chains Autopsy supports.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Mode } from "./cmc.js";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** Where live runs keep what they learn. Tests point it at a temporary folder. */
export const DATA_DIR = process.env.AUTOPSY_DATA_DIR ? path.resolve(process.env.AUTOPSY_DATA_DIR) : path.join(ROOT, ".autopsy");

/** Loads .env from the project root without overriding variables already set. */
export function loadEnv(): void {
  const file = path.join(ROOT, ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
}

export function modeFromArgs(argv: string[]): { mode: Mode; rest: string[] } {
  let mode: Mode = { kind: "live" };
  const rest: string[] = [];
  for (const a of argv) {
    const m = /^--(replay|record)(?:=(.+))?$/.exec(a);
    if (m) mode = { kind: m[1] as "replay" | "record", dir: path.resolve(m[2] ?? path.join(ROOT, "fixtures", "recorded")) };
    else rest.push(a);
  }
  return { mode, rest };
}

export interface Chain {
  /** The platform name CoinMarketCap's DEX endpoints take. */
  platform: string;
  /** CoinMarketCap's numeric platform id, used by the WebSocket. */
  platformId: number;
  name: string;
  evm: boolean;
  tx: (hash: string) => string;
  address: (a: string) => string;
}

export const CHAINS: Record<string, Chain> = {
  solana: { platform: "solana", platformId: 16, name: "Solana", evm: false, tx: (h) => `https://solscan.io/tx/${h}`, address: (a) => `https://solscan.io/account/${a}` },
  bsc: { platform: "bsc", platformId: 14, name: "BNB Chain", evm: true, tx: (h) => `https://bscscan.com/tx/${h}`, address: (a) => `https://bscscan.com/address/${a}` },
  base: { platform: "base", platformId: 199, name: "Base", evm: true, tx: (h) => `https://basescan.org/tx/${h}`, address: (a) => `https://basescan.org/address/${a}` },
};

const SOLANA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;

/** Checks an address against its chain's format; EVM addresses compare in lower case. */
export function normAddress(chain: Chain, a: string): string | null {
  const s = a.trim();
  if (chain.evm) return EVM.test(s) ? s.toLowerCase() : null;
  return SOLANA.test(s) ? s : null;
}

/** Same wallet or token, whatever the case on EVM chains. */
export const sameAddress = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
