import { useEffect, useMemo, useState } from "react";
import { addrUrl, day, get, pct, short, txUrl, usd, type Census, type CensusCoin } from "../api";

type Sort = "taken" | "minutes" | "share" | "launched";

export function CensusPage() {
  const [c, setC] = useState<Census | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("taken");
  const [chain, setChain] = useState<string>("all");
  useEffect(() => {
    get<Census>("/api/census").then(setC, (e: Error) => setError(e.message));
  }, []);

  const rows = useMemo(() => {
    if (!c) return [];
    const list = c.coins.filter((r) => !r.error && r.sellUsd >= 1000 && (chain === "all" || r.chain === chain));
    const key: Record<Sort, (r: CensusCoin) => number> = {
      taken: (r) => -(r.insiderPullUsd >= 200 && r.netFromPoolUsd >= 0 ? r.netFromPoolUsd : -1),
      minutes: (r) => r.minutesToPull ?? 1e9,
      share: (r) => -r.topGroupShare,
      launched: (r) => -new Date(r.launchedAt).getTime(),
    };
    return [...list].sort((a, b) => key[sort](a) - key[sort](b));
  }, [c, sort, chain]);

  const pulls = rows.filter((r) => r.insiderPullUsd >= 200 && r.netFromPoolUsd >= 0 && r.minutesToPull !== null);
  const buckets = [5, 15, 30, 60, 120, Infinity];
  const hist = buckets.map((b, i) => pulls.filter((r) => r.minutesToPull! <= b && r.minutesToPull! > (i ? buckets[i - 1]! : -1)).length);
  const maxH = Math.max(1, ...hist);

  if (error) return <div className="shell pt-16 text-[14px] text-danger-text">{error}</div>;
  if (!c) return <div className="shell pt-16 text-[14px] text-ink-3">Loading the census</div>;
  const s = c.summary;
  const chains = [...new Set(c.coins.map((r) => r.chain))];

  return (
    <div className="shell">
      <section className="pt-16 md:pt-24">
        <h1 className="display max-w-[18ch] text-[52px] md:text-[84px]">
          What happens to a <span className="serif-it text-[0.92em]">new</span> coin.
        </h1>
        <p className="mt-6 max-w-[64ch] text-[16px] leading-relaxed text-ink-2">
          {s.coinsCounted} coins CoinMarketCap listed as new on {s.chains.map((x) => (x === "bsc" ? "BNB Chain" : x[0]!.toUpperCase() + x.slice(1))).join(" and ")}, read trade by trade over their first {s.windowHours} hours. Run {day(s.ranAt)} UTC.
        </p>
        <div className="mt-12 grid gap-8 md:grid-cols-4">
          <div>
            <div className="display text-[58px] text-danger-text num">{pct(s.poolPulledByInsiders.share)}</div>
            <p className="mt-1 text-[13px] text-ink-2">had liquidity pulled by the creator or wallets tied to it, taking out at least what they put in</p>
          </div>
          <div>
            <div className="display text-[58px] num">{Math.round(s.poolPulledByInsiders.medianMinutesToPull)} min</div>
            <p className="mt-1 text-[13px] text-ink-2">median time from launch to the first pull</p>
          </div>
          <div>
            <div className="display text-[58px] num">{usd(s.poolPulledByInsiders.medianTakenUsd)}</div>
            <p className="mt-1 text-[13px] text-ink-2">median taken from buyers per pulled coin, beyond what was put in</p>
          </div>
          <div>
            <div className="display text-[58px] num">{pct(s.dumpedByOneGroup.share)}</div>
            <p className="mt-1 text-[13px] text-ink-2">where one group of linked wallets did at least 30% of the early selling</p>
          </div>
        </div>
      </section>

      {pulls.length > 0 && (
        <section className="mt-14">
          <div className="label">Minutes from launch to the pull</div>
          <div className="card mt-3 grid grid-cols-6 items-end gap-3 p-5" style={{ height: 200 }}>
            {hist.map((n, i) => (
              <div key={i} className="flex h-full flex-col items-center justify-end gap-2">
                <span className="text-[12px] num">{n}</span>
                <div className="w-full rounded-t-[6px] bg-danger" style={{ height: `${(n / maxH) * 120}px`, minHeight: n ? 4 : 0 }} />
                <span className="text-[11px] text-ink-3">{i === 0 ? "≤5" : buckets[i] === Infinity ? ">120" : `≤${buckets[i]}`}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-14">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="display text-[26px]">Every coin</h2>
          <div className="flex flex-wrap gap-3">
            <div className="seg" role="group" aria-label="Chain">
              {["all", ...chains].map((x) => (
                <button key={x} aria-pressed={chain === x} onClick={() => setChain(x)}>
                  {x === "all" ? "All" : x === "bsc" ? "BNB" : x}
                </button>
              ))}
            </div>
            <div className="seg" role="group" aria-label="Sort">
              {(
                [
                  ["taken", "Most taken"],
                  ["minutes", "Fastest pull"],
                  ["share", "Group share"],
                  ["launched", "Newest"],
                ] as [Sort, string][]
              ).map(([k, l]) => (
                <button key={k} aria-pressed={sort === k} onClick={() => setSort(k)}>
                  {l}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-[13px] num">
            <thead className="label">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-normal">Coin</th>
                <th className="px-4 py-3 font-normal">Launched (UTC)</th>
                <th className="px-4 py-3 font-normal text-right">Sold, first {s.windowHours}h</th>
                <th className="px-4 py-3 font-normal text-right">Insiders put in</th>
                <th className="px-4 py-3 font-normal text-right">Took out</th>
                <th className="px-4 py-3 font-normal text-right">After</th>
                <th className="px-4 py-3 font-normal text-right">Linked group share</th>
                <th className="px-4 py-3 font-normal">Pull</th>
                <th className="px-4 py-3 font-normal">On-chain</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const pulled = r.insiderPullUsd >= 200 && r.netFromPoolUsd >= 0;
                return (
                  <tr key={r.chain + r.token} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <a className="addr !text-ink" href={addrUrl(r.chain, r.token)} target="_blank" rel="noreferrer">
                        {r.symbol || short(r.token)}
                      </a>{" "}
                      <span className="text-[11px] text-ink-3">{r.chain === "bsc" ? "BNB" : r.chain}</span>
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">{day(r.launchedAt).slice(5)}</td>
                    <td className="px-4 py-2.5 text-right">{usd(r.sellUsd)}</td>
                    <td className="px-4 py-2.5 text-right text-ink-2">{r.insiderAddUsd ? usd(r.insiderAddUsd) : ""}</td>
                    <td className={`px-4 py-2.5 text-right ${pulled ? "font-medium text-danger-text" : "text-ink-2"}`}>{r.insiderPullUsd ? usd(r.insiderPullUsd) : ""}</td>
                    <td className="px-4 py-2.5 text-right text-ink-2">{r.minutesToPull !== null ? `${Math.round(r.minutesToPull)} min` : ""}</td>
                    <td className="px-4 py-2.5 text-right">{r.topGroupShare ? pct(r.topGroupShare) : ""}</td>
                    <td className="px-4 py-2.5">
                      {r.pullTx && (
                        <a className="addr" href={txUrl(r.chain, r.pullTx)} target="_blank" rel="noreferrer">
                          {short(r.pullTx)}
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[12px]">{r.onchain ? (r.onchain.signedByWallet && r.onchain.succeeded && r.onchain.removesLiquidity ? <span className="text-calm">signed by that wallet{r.onchain.nativeReceived ? `, +${r.onchain.nativeReceived.toFixed(2)} SOL` : ""}</span> : <span className="text-ink-3">not confirmed</span>) : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-[90ch] text-[12px] leading-relaxed text-ink-3">
          {s.sample} {s.rule} {s.calls.toLocaleString("en-US")} CoinMarketCap calls, {s.credits.toLocaleString("en-US")} credits.
          {s.onchain ? ` Each pull was then read back from the chain's own public RPC: ${s.onchain.confirmed} of ${s.onchain.pulls} were signed by the named wallet, succeeded, and removed liquidity.` : ""}
        </p>
      </section>
    </div>
  );
}
