import { addrUrl, clock, day, pct, short, txUrl, usd, type Report, type Verdict } from "../api";
import { Price, Timeline } from "./Timeline";

const VERDICT: Record<Verdict, { word: string; tone: string }> = {
  PULLED: { word: "Pool emptied", tone: "bg-danger text-ink" },
  EXIT: { word: "You were their exit", tone: "bg-danger text-ink" },
  NO_HIDDEN_SELLER: { word: "No hidden seller", tone: "bg-volt text-ink" },
  NOT_FOUND: { word: "No trades found", tone: "bg-paper text-ink border border-line" },
  NO_BUYS: { word: "No buys found", tone: "bg-paper text-ink border border-line" },
};

function Stat({ label, value, sub, danger }: { label: string; value: React.ReactNode; sub?: string; danger?: boolean }) {
  return (
    <div className="border-t border-line pt-3">
      <div className="label">{label}</div>
      <div className={`display mt-1 text-[34px] num ${danger ? "text-danger-text" : ""}`}>{value}</div>
      {sub && <div className="mt-1 text-[12px] text-ink-3">{sub}</div>}
    </div>
  );
}

export function ReportView({ r }: { r: Report }) {
  const v = VERDICT[r.verdict];
  const chain = r.chain.platform;
  const insiderPulls = r.pulls.filter((p) => p.byCreator || p.group);
  const pulled = insiderPulls.reduce((n, p) => n + p.usd, 0);
  const top = r.groups[0];
  const stats = r.you.stats;
  return (
    <section className="rise mt-12">
      <div className="flex flex-wrap items-center gap-3">
        {r.token.logo && <img src={r.token.logo} alt="" onError={(e) => (e.currentTarget.style.display = "none")} className="h-10 w-10 rounded-full border border-line bg-white object-cover" />}
        <div>
          <div className="display text-[28px]">{r.token.symbol || short(r.token.address)}</div>
          <div className="text-[12px] text-ink-3">
            {r.token.name} on {r.chain.name} ·{" "}
            <a className="addr" href={addrUrl(chain, r.token.address)} target="_blank" rel="noreferrer">
              {short(r.token.address)}
            </a>
            {r.token.firstTradeAt ? ` · first traded ${day(r.token.firstTradeAt)} UTC` : ""}
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:items-start">
        <div className={`rounded-[14px] px-6 py-7 ${v.tone}`}>
          <div className="label !text-ink/70">Verdict</div>
          <div className="display mt-2 text-[44px] md:text-[54px]">{v.word}</div>
        </div>
        <p className="font-serif text-[26px] leading-[1.18] md:text-[30px]">{r.headline}</p>
      </div>

      {stats && (
        <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-4">
          <Stat label="What this coin cost you" value={r.you.lossUsd > 0 ? usd(r.you.lossUsd) : usd(0)} sub={`bought ${usd(stats.boughtUsd)}, sold ${usd(stats.soldUsd)}, still holding ${usd(r.you.holdingUsd)}`} danger={r.you.lossUsd > 0} />
          <Stat label="Sold while you bought" value={usd(r.window.sellUsd)} sub={`by ${r.window.sellers} wallets`} />
          {pulled > 0 ? (
            <Stat label="Pulled from the pool" value={usd(pulled)} sub={`by ${insiderPulls.every((p) => p.byCreator) ? "the creator" : "insiders"}${r.insiderAddedUsd > 0 ? `, who had put in ${usd(r.insiderAddedUsd)}` : ""}`} danger />
          ) : (
            <Stat label="Biggest linked group" value={top ? pct(top.shareOfSelling) : "none"} sub={top ? `of the selling, ${top.wallets.length} wallets` : "no wallets tied together"} />
          )}
          <Stat label="Your average entry" value={stats.avgBuy ? <Price p={stats.avgBuy} /> : "n/a"} sub={top?.total.avgBuy && stats.avgBuy ? `linked group paid ${(stats.avgBuy / top.total.avgBuy).toFixed(1)}× less` : `${stats.buys} buy${stats.buys === 1 ? "" : "s"}`} />
        </div>
      )}

      {(r.prices.length > 0 || r.timeline.length > 0) && (
        <div className="mt-10">
          <Timeline r={r} />
        </div>
      )}

      {insiderPulls.length > 0 && (
        <div className="mt-10">
          <h3 className="display text-[24px]">Liquidity taken out</h3>
          <div className="card mt-3 overflow-x-auto">
            <table className="w-full text-left text-[13px] num">
              <thead className="label">
                <tr className="border-b border-line">
                  <th className="px-4 py-3 font-normal">When (UTC)</th>
                  <th className="px-4 py-3 font-normal">Who</th>
                  <th className="px-4 py-3 font-normal">Amount</th>
                  <th className="px-4 py-3 font-normal">Pool</th>
                  <th className="px-4 py-3 font-normal">Transaction</th>
                </tr>
              </thead>
              <tbody>
                {insiderPulls.map((p) => (
                  <tr key={p.tx} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">{day(p.ts)}:{clock(p.ts).slice(6)}</td>
                    <td className="px-4 py-3">
                      <a className="addr" href={addrUrl(chain, p.wallet)} target="_blank" rel="noreferrer">
                        {short(p.wallet)}
                      </a>{" "}
                      <span className="text-danger-text">{p.byCreator ? "creator" : `group ${p.group}`}</span>
                    </td>
                    <td className="px-4 py-3 font-medium">{usd(p.usd)}</td>
                    <td className="px-4 py-3">{p.exchange}</td>
                    <td className="px-4 py-3">
                      <a className="addr" href={txUrl(chain, p.tx)} target="_blank" rel="noreferrer">
                        {short(p.tx)}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {r.groups.length > 0 && (
        <div className="mt-10">
          <h3 className="display text-[24px]">Wallets that look like one person</h3>
          <p className="mt-1 text-[13px] text-ink-2">Each wallet is listed with the evidence that ties it to the others.</p>
          <div className="mt-4 grid gap-4">
            {r.groups.map((g) => (
              <div key={g.id} className="card p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="flex items-baseline gap-3">
                    <span className="display text-[22px]">{g.wallets.length} wallets</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] uppercase tracking-[0.08em] ${g.confidence === "strong" ? "bg-ink text-volt" : "border border-line text-ink-2"}`}>{g.confidence === "strong" ? "funding or tag evidence" : "behaviour only"}</span>
                    {g.hasCreator && <span className="text-[12px] text-danger-text">includes the creator</span>}
                  </div>
                  <div className="text-[13px] num text-ink-2">
                    {pct(g.shareOfSelling)} of the selling while you bought · {g.total.realized >= 0 ? "made" : "lost"} {usd(Math.abs(g.total.realized))} over the week
                  </div>
                </div>
                <div className="mt-4 divide-y divide-line">
                  {g.wallets.slice(0, 12).map((w) => (
                    <div key={w.wallet} className="grid gap-1 py-2.5 text-[13px] md:grid-cols-[180px_110px_1fr]">
                      <a className="addr" href={addrUrl(chain, w.wallet)} target="_blank" rel="noreferrer">
                        {short(w.wallet)}
                      </a>
                      <span className="num">{w.soldInWindowUsd > 0 ? `sold ${usd(w.soldInWindowUsd)}` : "did not sell"}</span>
                      <span className="text-ink-2">{w.reasons.join(" · ")}</span>
                    </div>
                  ))}
                  {g.wallets.length > 12 && <div className="pt-2.5 text-[12px] text-ink-3">and {g.wallets.length - 12} more</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {r.notes.length > 0 && (
        <div className="mt-10 grid gap-2">
          {r.notes.map((n) => (
            <p key={n} className="border-l-2 border-ink pl-3 text-[13px] text-ink-2">
              {n}
            </p>
          ))}
        </div>
      )}

      <details className="mt-10 text-[12px] text-ink-3">
        <summary className="cursor-pointer select-none">
          {r.calls.length} CoinMarketCap calls · {r.credits} credits · {r.calls.every((c) => c.replayed) ? `recorded ${day(r.ranAt)} UTC` : `run ${day(r.ranAt)} UTC`}
        </summary>
        <div className="mt-3 grid gap-1 font-mono num">
          {Object.entries(r.calls.reduce<Record<string, { n: number; c: number }>>((m, c) => ({ ...m, [`${c.method} ${c.path}`]: { n: (m[`${c.method} ${c.path}`]?.n ?? 0) + 1, c: (m[`${c.method} ${c.path}`]?.c ?? 0) + c.credits } }), {})).map(([k, v]) => (
            <div key={k}>
              {k} × {v.n} · {v.c} credits
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
