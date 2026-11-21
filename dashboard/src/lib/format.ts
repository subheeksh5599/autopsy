// Display helpers shared by every page.

export const usd = (n: number) => {
  const a = Math.abs(n);
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(2)}M` : a >= 10_000 ? `${(a / 1000).toFixed(1)}k` : Math.round(a).toLocaleString("en-US");
  return `${n < 0 ? "-" : ""}$${s}`;
};
export const usdFull = (n: number) => `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
export const clock = (ts: number) => new Date(ts).toISOString().slice(11, 19);
export const day = (ts: number | string) => new Date(ts).toISOString().slice(0, 16).replace("T", " ");
export const chainName = (c: string) => (c === "bsc" ? "BNB Chain" : c === "base" ? "Base" : "Solana");

export function ago(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${(s / 3600).toFixed(1)} h`;
}

/** Tiny prices as traders read them: 0.00000029 → $0.0₆29. */
export function priceParts(p: number): { lead: string; zeros: number | null; digits: string } {
  if (p >= 1) return { lead: `$${p.toFixed(2)}`, zeros: null, digits: "" };
  if (p >= 0.001) return { lead: `$${p.toPrecision(3)}`, zeros: null, digits: "" };
  // Zeros after the decimal point: 0.000178 → 3, and exactly 0.0001 → 3 as well.
  const zeros = -Math.floor(Math.log10(p) + 1e-9) - 1;
  const digits = Math.round(p * 10 ** (zeros + 3)).toString().slice(0, 3).replace(/0+$/, "") || "0";
  return { lead: "$0.0", zeros, digits };
}
const SUB = "₀₁₂₃₄₅₆₇₈₉";
export function priceText(p: number): string {
  const { lead, zeros, digits } = priceParts(p);
  return zeros === null ? lead : `${lead}${String(zeros).split("").map((d) => SUB[Number(d)]).join("")}${digits}`;
}

const EXPLORERS: Record<string, { tx: string; address: string }> = {
  solana: { tx: "https://solscan.io/tx/", address: "https://solscan.io/account/" },
  bsc: { tx: "https://bscscan.com/tx/", address: "https://bscscan.com/address/" },
  base: { tx: "https://basescan.org/tx/", address: "https://basescan.org/address/" },
};
export const txUrl = (chain: string, tx: string) => `${EXPLORERS[chain]?.tx ?? ""}${tx}`;
export const addrUrl = (chain: string, a: string) => `${EXPLORERS[chain]?.address ?? ""}${a}`;
