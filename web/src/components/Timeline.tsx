import { useMemo, useState } from "react";
import { clock, usd, type Report } from "../api";

const SUB = "₀₁₂₃₄₅₆₇₈₉";
/** Small prices the way traders read them: $0.0₆29 is 0.00000029, six zeros after the point, then 29. */
export function fmtPrice(p: number): string {
  if (p >= 1) return `$${p.toFixed(2)}`;
  if (p >= 0.001) return `$${p.toPrecision(3)}`;
  // Zeros between the point and the first significant digit: 0.00000029 has six.
  const zeros = Math.floor(-Math.log10(p));
  const digits = Math.round(p * 10 ** (zeros + 3)).toString().slice(0, 3).replace(/0+$/, "") || "0";
  return `$0.0${String(zeros).split("").map((d) => SUB[Number(d)]).join("")}${digits}`;
}

/** The same price for HTML text, with a real subscript instead of a Unicode one (display fonts lack those glyphs). */
export function Price({ p }: { p: number }) {
  if (p >= 0.001) return <>{fmtPrice(p)}</>;
  const zeros = Math.floor(-Math.log10(p));
  const digits = Math.round(p * 10 ** (zeros + 3)).toString().slice(0, 3).replace(/0+$/, "") || "0";
  return (
    <>
      $0.0<sub className="text-[0.45em]">{zeros}</sub>
      {digits}
    </>
  );
}

const W = 1000;
const H = 300;
const PAD = { l: 84, r: 20, t: 22, b: 70 };

/**
 * The coin's price around your trades, your buys and sells on it, the linked group's
 * sells as a strip underneath, and every insider pull as a marked line.
 */
export function Timeline({ r }: { r: Report }) {
  const [hover, setHover] = useState<number | null>(null);
  const m = useMemo(() => {
    const pts = r.prices.length ? r.prices : r.timeline.filter((t) => t.price > 0).map((t) => ({ ts: t.ts, price: t.price }));
    const ts = [...pts.map((p) => p.ts), ...r.timeline.map((t) => t.ts)];
    if (!ts.length) return null;
    const t0 = Math.min(...ts);
    const t1 = Math.max(...ts, t0 + 60_000);
    const prices = pts.map((p) => p.price).filter((p) => p > 0);
    const lo = Math.min(...prices);
    const hi = Math.max(...prices);
    const log = hi / Math.max(lo, 1e-30) > 15;
    const fy = (p: number) => (log ? Math.log(p) : p);
    const y0 = fy(lo);
    const y1 = fy(hi) === y0 ? y0 + 1 : fy(hi);
    const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
    const y = (p: number) => PAD.t + (1 - (fy(Math.max(p, lo)) - y0) / (y1 - y0)) * (H - PAD.t - PAD.b);
    const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.ts).toFixed(1)},${y(p.price).toFixed(1)}`).join("");
    const groupSells = r.timeline.filter((t) => t.who !== "you" && t.side === "sell");
    const maxSell = Math.max(1, ...groupSells.map((t) => t.usd));
    const ticks = Array.from({ length: 5 }, (_, i) => t0 + ((t1 - t0) * i) / 4);
    const yTicks = [hi, log ? Math.exp((y0 + y1) / 2) : (lo + hi) / 2, lo];
    return { x, y, line, groupSells, maxSell, ticks, yTicks, t0, t1, log };
  }, [r]);

  if (!m) return null;
  const you = r.timeline.filter((t) => t.who === "you");
  const pulls = r.pulls.filter((p) => p.byCreator || p.group);
  const stripTop = H - PAD.b + 18;
  const stripH = 30;
  const hasStrip = m.groupSells.length > 0;
  const youSold = you.some((t) => t.side === "sell");
  const events = [...you.map((t) => ({ ...t, kind: "you" as const })), ...m.groupSells.map((t) => ({ ...t, kind: "group" as const }))];
  const hv = hover !== null ? events[hover] : null;

  return (
    <figure className="card overflow-hidden p-4 md:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-ink-2">
        <span className="flex items-center gap-2">
          <svg width="22" height="8"><path d="M1 4h20" stroke="#0b1a0e" strokeWidth="2" /></svg>price
        </span>
        <span className="flex items-center gap-2">
          <svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="#d9ff00" stroke="#0b1a0e" strokeWidth="1.5" /></svg>your buys
        </span>
        {youSold && (
          <span className="flex items-center gap-2">
            <svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="#fff" stroke="#0b1a0e" strokeWidth="1.5" /></svg>your sells
          </span>
        )}
        {hasStrip && (
          <span className="flex items-center gap-2">
            <svg width="12" height="12"><rect x="3" y="0" width="6" height="12" fill="#ff4d00" /></svg>sells by linked wallets
          </span>
        )}
        {pulls.length > 0 && (
          <span className="flex items-center gap-2">
            <svg width="12" height="14"><path d="M6 0v14" stroke="#ff4d00" strokeWidth="2" strokeDasharray="3 2" /></svg>liquidity pulled
          </span>
        )}
        {m.log && <span className="text-ink-3">price on a log scale</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label="Price timeline with your trades and insider activity">
        {r.you.window && <rect x={m.x(r.you.window.start)} y={PAD.t} width={Math.max(2, m.x(r.you.window.end) - m.x(r.you.window.start))} height={H - PAD.t - PAD.b} fill="#d9ff00" opacity="0.18" />}
        {m.yTicks.map((p, i) => (
          <g key={i}>
            <line x1={PAD.l} x2={W - PAD.r} y1={m.y(p)} y2={m.y(p)} stroke="#d6d1c6" strokeWidth="1" />
            <text x={PAD.l - 8} y={m.y(p) + 4} textAnchor="end" fontSize="11" fill="#5d675f" fontFamily="IBM Plex Mono">
              {fmtPrice(p)}
            </text>
          </g>
        ))}
        {m.ticks.map((t, i) => (
          <text key={i} x={m.x(t)} y={H - 6} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"} fontSize="11" fill="#5d675f" fontFamily="IBM Plex Mono">
            {clock(t).slice(0, 5)} UTC
          </text>
        ))}
        <path d={m.line} fill="none" stroke="#0b1a0e" strokeWidth="1.8" strokeLinejoin="round" />
        {pulls.map((p, i) => (
          <g key={i}>
            <line x1={m.x(p.ts)} x2={m.x(p.ts)} y1={PAD.t - 6} y2={H - PAD.b} stroke="#ff4d00" strokeWidth="2" strokeDasharray="5 4" />
            <text x={m.x(p.ts) > W - 260 ? m.x(p.ts) - 8 : m.x(p.ts) + 8} y={PAD.t + (H - PAD.t - PAD.b) / 2} textAnchor={m.x(p.ts) > W - 260 ? "end" : "start"} fontSize="12" fill="#b83600" fontFamily="IBM Plex Mono" fontWeight="500" stroke="#f6f4ef" strokeWidth="5" paintOrder="stroke">
              {p.byCreator ? "creator" : "group"} pulled {usd(p.usd)}
            </text>
          </g>
        ))}
        {hasStrip && (
          <>
            <line x1={PAD.l} x2={W - PAD.r} y1={stripTop + stripH} y2={stripTop + stripH} stroke="#d6d1c6" />
            <text x={PAD.l - 8} y={stripTop + stripH - 2} textAnchor="end" fontSize="10" fill="#5d675f" fontFamily="IBM Plex Mono">
              sold
            </text>
          </>
        )}
        {m.groupSells.map((t, i) => {
          const h = Math.max(2, (t.usd / m.maxSell) * stripH);
          return <rect key={i} x={m.x(t.ts) - 2} y={stripTop + stripH - h} width="4" height={h} fill="#ff4d00" onMouseEnter={() => setHover(you.length + i)} onMouseLeave={() => setHover(null)} />;
        })}
        {you.map((t, i) => (
          <circle key={i} cx={m.x(t.ts)} cy={m.y(t.price)} r="7" fill={t.side === "buy" ? "#d9ff00" : "#fff"} stroke="#0b1a0e" strokeWidth="2" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        ))}
      </svg>
      <figcaption className="mt-2 min-h-5 text-[12px] text-ink-2 num">
        {hv ? (
          <>
            {clock(hv.ts)} UTC · {hv.kind === "you" ? `you ${hv.side === "buy" ? "bought" : "sold"}` : `linked wallet sold`} {usd(hv.usd)} at {fmtPrice(hv.price)}
          </>
        ) : r.you.window ? (
          <>The shaded band is when you were buying, plus two minutes either side.</>
        ) : null}
      </figcaption>
    </figure>
  );
}
