import { useEffect, useRef, useState } from "react";
import { navigate, A } from "../App";
import { get, pct, short, usd, type CaseSummary, type Census, type Health, type Report } from "../api";
import { ReportView } from "../components/ReportView";

const CHAINS = [
  { id: "solana", label: "Solana" },
  { id: "bsc", label: "BNB Chain" },
  { id: "base", label: "Base" },
];

export function AutopsyPage({ health }: { health: Health | null }) {
  const params = new URLSearchParams(location.search);
  const caseId = /^\/case\/([a-z0-9-]+)/.exec(location.pathname)?.[1] ?? null;
  const [chain, setChain] = useState(params.get("chain") ?? "solana");
  const [token, setToken] = useState(params.get("token") ?? "");
  const [wallet, setWallet] = useState(params.get("wallet") ?? "");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [census, setCensus] = useState<Census | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    get<CaseSummary[]>("/api/cases").then(setCases, () => setCases([]));
    get<Census>("/api/census").then(setCensus, () => setCensus(null));
  }, []);

  async function run(path: string) {
    setBusy(true);
    setError(null);
    setReport(null);
    setElapsed(0);
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 500);
    try {
      const r = await get<Report>(path);
      setReport(r);
      setChain(r.chain.platform);
      setToken(r.token.address);
      setWallet(r.wallet);
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      clearInterval(t);
      setBusy(false);
    }
  }

  // The URL is the state: a case or a query in the address bar runs on load and can be shared.
  useEffect(() => {
    if (caseId) void run(`/api/cases/${caseId}`);
    else if (params.get("token") && params.get("wallet")) void run(`/api/autopsy?${new URLSearchParams({ chain: params.get("chain") ?? "solana", token: params.get("token")!, wallet: params.get("wallet")! })}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId, location.search]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim() || !wallet.trim()) return;
    navigate(`/?${new URLSearchParams({ chain, token: token.trim(), wallet: wallet.trim() })}`);
  };

  const s = census?.summary;
  return (
    <div className="shell">
      <section className="pt-16 md:pt-24">
        <h1 className="display max-w-[15ch] text-[64px] md:text-[104px]">
          Who took <span className="serif-it text-[0.92em]">your</span> money?
        </h1>
        <p className="mt-6 max-w-[58ch] text-[16px] leading-relaxed text-ink-2">Paste the meme coin you lost on and your wallet. Autopsy reads every trade on that coin from CoinMarketCap and names who was on the other side: the creator, wallets funded by the same person, and anyone who emptied the pool.</p>

        <form onSubmit={submit} className="card mt-10 grid gap-4 p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="seg" role="group" aria-label="Chain">
              {CHAINS.map((c) => (
                <button key={c.id} type="button" aria-pressed={chain === c.id} onClick={() => setChain(c.id)}>
                  {c.label}
                </button>
              ))}
            </div>
            {health?.mode === "replay" && <span className="text-[12px] text-ink-3">This server has no CoinMarketCap key: pick a recorded case below.</span>}
          </div>
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
            <label className="grid gap-1.5">
              <span className="label">Coin address</span>
              <input className="field" value={token} onChange={(e) => setToken(e.target.value)} placeholder="the token you bought" spellCheck={false} autoComplete="off" />
            </label>
            <label className="grid gap-1.5">
              <span className="label">Your wallet</span>
              <input className="field" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="the wallet that bought it" spellCheck={false} autoComplete="off" />
            </label>
            <div className="flex items-end">
              <button className="btn btn-primary w-full md:w-auto" disabled={busy || !token.trim() || !wallet.trim()}>
                {busy ? `Reading trades ${elapsed}s` : "Run autopsy"}
              </button>
            </div>
          </div>
        </form>
      </section>

      {cases.length > 0 && (
        <section className="mt-10">
          <div className="label">Real cases, recorded from CoinMarketCap</div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {cases.map((c) => (
              <A key={c.id} href={`/case/${c.id}`} className={`card group block p-5 transition-colors hover:border-ink ${caseId === c.id ? "border-ink" : ""}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="display text-[22px]">{c.token.symbol}</span>
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] uppercase tracking-[0.08em] ${c.verdict === "PULLED" || c.verdict === "EXIT" ? "bg-danger text-ink" : "bg-volt text-ink"}`}>{c.verdict === "PULLED" ? "pool emptied" : c.verdict === "EXIT" ? "insider exit" : "no hidden seller"}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-[13px] text-ink-2">{c.headline}</p>
                <div className="mt-3 text-[12px] text-ink-3 num">
                  {c.chain.name} · wallet {short(c.wallet)} · lost {usd(Math.max(0, c.lossUsd))}
                </div>
              </A>
            ))}
          </div>
        </section>
      )}

      {error && <div className="mt-10 rounded-[14px] border border-danger bg-white px-5 py-4 text-[14px] text-danger-text">{error}</div>}
      <div ref={resultRef} className="scroll-mt-6">
        {report && <ReportView r={report} />}
      </div>

      {s && s.coinsCounted > 0 && (
        <section className="mt-20 border-t border-line pt-10">
          <div className="label">From the census of {s.coinsCounted} new coins</div>
          <div className="mt-4 grid gap-8 md:grid-cols-3">
            <div>
              <div className="display text-[64px] text-danger-text num">{pct(s.poolPulledByInsiders.share)}</div>
              <p className="mt-1 text-[14px] text-ink-2">had their pool emptied by the wallet that created the coin, or wallets tied to it.</p>
            </div>
            <div>
              <div className="display text-[64px] num">{Math.round(s.poolPulledByInsiders.medianMinutesToPull)} min</div>
              <p className="mt-1 text-[14px] text-ink-2">median time from launch to that pull.</p>
            </div>
            <div>
              <div className="display text-[64px] num">{usd(s.poolPulledByInsiders.takenFromBuyersUsd)}</div>
              <p className="mt-1 text-[14px] text-ink-2">taken out beyond what those wallets put in, across the coins counted.</p>
            </div>
          </div>
          <A href="/census" className="btn btn-ghost mt-8">
            See every coin
          </A>
        </section>
      )}
    </div>
  );
}
