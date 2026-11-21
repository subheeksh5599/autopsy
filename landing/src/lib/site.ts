// The landing's numbers, generated from the census by scripts/data.mjs.
import census from "@/data/census.json";

export const data = census;

export const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
export const usdK = (n: number) => (Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 10_000 ? `$${Math.round(n / 1000)}k` : usd(n));
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const chainName = (c: string) => (c === "bsc" ? "BNB Chain" : c === "base" ? "Base" : "Solana");
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const after = (minutes: number) => (minutes < 1.5 ? `${Math.round(minutes * 60)} seconds` : `${Math.round(minutes)} minutes`);
export const txUrl = (chain: string, tx: string) => (chain === "bsc" ? `https://bscscan.com/tx/${tx}` : chain === "base" ? `https://basescan.org/tx/${tx}` : `https://solscan.io/tx/${tx}`);

/** Links into the dashboard, which lives at /dashboard/ on the same origin. */
export const app = (route = "") => `/dashboard/#/${route}`;
