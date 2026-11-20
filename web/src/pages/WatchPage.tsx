import { useEffect, useRef, useState } from "react";
import { addrUrl, ago, clock, day, get, post, short, txUrl, usd, type Alert, type Health, type Session, type Snapshot } from "../api";

const CHAINS = [
  { id: "solana", label: "Solana" },
  { id: "bsc", label: "BNB Chain" },
  { id: "base", label: "Base" },
];

const KIND: Record<Alert["kind"], string> = {
  group_selling: "Linked wallets selling",
  creator_selling: "Creator selling",
  pool_pull: "Liquidity pulled",
  bundle_exit: "Launch bundle leaving",
  you_traded: "Your trade",
};

export function WatchPage({ health }: { health: Health | null }) {
  const params = new URLSearchParams(location.search);
  const [chain, setChain] = useState(params.get("chain") ?? "solana");
  const [token, setToken] = useState(params.get("token") ?? "");
  const [wallet, setWallet] = useState(params.get("wallet") ?? "");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [replay, setReplay] = useState(false);
  const [flash, setFlash] = useState<Alert | null>(null);
  const [notify, setNotify] = useState(typeof Notification !== "undefined" && Notification.permission === "granted");
  const es = useRef<EventSource | null>(null);
  const [now, setNow] = useState(Date.now());
  const [sessions, setSessions] = useState<Session[]>([]);

  useEffect(() => {
    get<Session[]>("/api/watch/sessions").then(setSessions, () => setSessions([]));
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(t);
      es.current?.close();
    };
  }, []);

  async function start(asReplay: boolean, session?: string) {
    setStarting(true);
    setError(null);
    setSnap(null);
    es.current?.close();
    try {
      const { id, replay: isReplay } = await post<{ id: string; replay: boolean }>("/api/watch", asReplay ? { replay: true, session } : { chain, token: token.trim(), wallet: wallet.trim() || undefined });
      setReplay(isReplay);
      const src = new EventSource(`/api/watch/${id}/stream`);
      es.current = src;
      src.addEventListener("snapshot", (e) => setSnap(JSON.parse((e as MessageEvent).data) as Snapshot));
      src.addEventListener("alert", (e) => {
        const a = JSON.parse((e as MessageEvent).data) as Alert;
        setFlash(a);
        setTimeout(() => setFlash((f) => (f === a ? null : f)), 6000);
        if (notify && typeof Notification !== "undefined" && document.visibilityState !== "visible") new Notification(KIND[a.kind], { body: a.text });
      });
      src.addEventListener("ended", (e) => {
        setError((JSON.parse((e as MessageEvent).data) as { reason: string }).reason);
        src.close();
      });
      src.onerror = () => {
        if (src.readyState === EventSource.CLOSED) setError("The watch ended.");
      };
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  }

  const live = health?.mode === "live";
  const s = snap?.stream;
  return (
    <div className="shell">
      <section className="pt-16 md:pt-24">
        <h1 className="display max-w-[16ch] text-[56px] md:text-[88px]">
          Know <span className="serif-it text-[0.92em]">before</span> they sell.
        </h1>
        <p className="mt-6 max-w-[60ch] text-[16px] leading-relaxed text-ink-2">Still holding? Watch the coin live. Autopsy finds the wallets tied to the creator, follows each one on CoinMarketCap's on-chain stream, and alerts you the moment they start selling or pull liquidity.</p>

        <div className="card mt-10 grid gap-4 p-5 md:p-6">
          <div className="seg w-fit" role="group" aria-label="Chain">
            {CHAINS.map((c) => (
              <button key={c.id} type="button" aria-pressed={chain === c.id} onClick={() => setChain(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto_auto]">
            <label className="grid gap-1.5">
              <span className="label">Coin address</span>
              <input className="field" value={token} onChange={(e) => setToken(e.target.value)} placeholder="the coin you hold" spellCheck={false} disabled={!live} />
            </label>
            <label className="grid gap-1.5">
              <span className="label">Your wallet (optional)</span>
              <input className="field" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="to mark your own trades" spellCheck={false} disabled={!live} />
            </label>
            <div className="flex items-end">
              <button className="btn btn-primary w-full" disabled={!live || starting || !token.trim()} onClick={() => start(false)}>
                {starting && !replay ? "Connecting" : "Watch live"}
              </button>
            </div>
            <div className="flex items-end">
              <button className="btn btn-ghost w-full" disabled={starting} onClick={() => start(true)}>
                Play a recorded session
              </button>
            </div>
          </div>
          {!live && <p className="text-[12px] text-ink-3">This server has no CoinMarketCap key, so only recorded sessions are available.</p>}
        </div>

        {sessions.length > 0 && (
          <div className="mt-8">
            <div className="label">Recorded live sessions, caught at launch</div>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              {sessions.slice(0, 6).map((x) => (
                <button key={x.id} onClick={() => start(true, x.id)} className="card block p-4 text-left transition-colors hover:border-ink">
                  <div className="flex items-center justify-between">
                    <span className="display text-[20px]">{x.symbol}</span>
                    <span className="text-[11px] text-ink-3">{day(x.recordedAt).slice(5)} UTC</span>
                  </div>
                  <p className={`mt-2 text-[13px] ${x.firstPull ? "text-danger-text" : "text-ink-2"}`}>{x.firstPull ?? `${Object.values(x.alerts).reduce((a, b) => a + b, 0)} alerts, no pull`}</p>
                  <div className="mt-2 text-[11px] text-ink-3 num">
                    {x.chain} · {x.messages.toLocaleString("en-US")} stream messages
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && <div className="mt-8 rounded-[14px] border border-danger bg-white px-5 py-4 text-[14px] text-danger-text">{error}</div>}

      {flash && (
        <div className="rise fixed bottom-6 left-1/2 z-40 w-[min(560px,calc(100%-32px))] -translate-x-1/2 rounded-[14px] bg-ink px-5 py-4 text-bone shadow-xl">
          <div className="label !text-volt">{KIND[flash.kind]}</div>
          <div className="mt-1 text-[15px]">{flash.text}</div>
        </div>
      )}

      {snap && s && (
        <section className="rise mt-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-center gap-3">
              {snap.token.logo && <img src={snap.token.logo} alt="" onError={(e) => (e.currentTarget.style.display = "none")} className="h-10 w-10 rounded-full border border-line bg-white object-cover" />}
              <div>
                <div className="display text-[30px]">{snap.token.symbol}</div>
                <div className="text-[12px] text-ink-3">
                  {snap.chain.name} ·{" "}
                  <a className="addr" href={addrUrl(snap.chain.platform, snap.token.address)} target="_blank" rel="noreferrer">
                    {short(snap.token.address)}
                  </a>
                  {replay ? " · recorded session, played at 8× speed" : ""}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-ink-2 num">
              <span className="flex items-center gap-2">
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${s.connected ? "live-dot bg-calm" : "bg-ink-3"}`} />
                {s.connected ? "stream connected" : "stream closed"}
              </span>
              <span>{s.messages.toLocaleString("en-US")} messages</span>
              <span>{s.subscriptions} subscriptions</span>
              <span>{(s.credits + snap.creditsRest).toFixed(1)} credits</span>
              {s.lastMessageAt && !replay && <span>last {ago(now - s.lastMessageAt)} ago</span>}
              {typeof Notification !== "undefined" && !notify && (
                <button className="underline" onClick={() => Notification.requestPermission().then((p) => setNotify(p === "granted"))}>
                  turn on notifications
                </button>
              )}
            </div>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div>
              <h3 className="display text-[22px]">Alerts</h3>
              <div className="mt-3 grid gap-2">
                {snap.alerts.length === 0 && <div className="card px-5 py-6 text-[13px] text-ink-3">No alerts yet. Linked wallets have not sold since the watch started.</div>}
                {snap.alerts.map((a, i) => (
                  <div key={`${a.ts}-${i}`} className={`card px-5 py-4 ${a.kind === "you_traded" ? "" : "border-danger"}`}>
                    <div className="flex items-center justify-between gap-3">
                      <span className={`label ${a.kind === "you_traded" ? "" : "!text-danger-text"}`}>{KIND[a.kind]}</span>
                      <span className="text-[12px] text-ink-3 num">{clock(a.ts)} UTC</span>
                    </div>
                    <div className="mt-1 text-[14px]">{a.text}</div>
                    {a.tx && (
                      <a className="addr mt-1 inline-block" href={txUrl(snap.chain.platform, a.tx)} target="_blank" rel="noreferrer">
                        transaction {short(a.tx)}
                      </a>
                    )}
                  </div>
                ))}
              </div>

              <h3 className="display mt-10 text-[22px]">Linked groups being watched</h3>
              <div className="mt-3 grid gap-2">
                {snap.groups.length === 0 && <div className="card px-5 py-6 text-[13px] text-ink-3">No wallets on this coin are tied together by funding, launch bundle or the creator.</div>}
                {snap.groups.slice(0, 8).map((g) => (
                  <div key={g.id} className="card px-5 py-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="display text-[18px]">
                        {g.wallets.length} wallets{g.hasCreator ? " with the creator" : ""}
                      </span>
                      <span className="text-[13px] num">{g.soldUsd > 0 ? <span className="text-danger-text">sold {usd(g.soldUsd)}</span> : "not selling"}</span>
                    </div>
                    <div className="mt-1 text-[12px] text-ink-2">{g.reasons.join(" · ")}</div>
                    {g.realizedUsd !== 0 && <div className="mt-1 text-[12px] text-ink-3 num">realised {usd(g.realizedUsd)} on this coin (per-wallet stream)</div>}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="display text-[22px]">Trades as they happen</h3>
              <div className="card mt-3 max-h-[640px] overflow-y-auto">
                <table className="w-full text-[12.5px] num">
                  <tbody>
                    {snap.swaps.map((t) => (
                      <tr key={t.id} className={`border-b border-line last:border-0 ${t.group ? "bg-danger/10" : t.you ? "bg-volt/40" : ""}`}>
                        <td className="px-3 py-2 text-ink-3">{clock(t.ts)}</td>
                        <td className={`px-3 py-2 uppercase ${t.side === "sell" ? "text-danger-text" : "text-calm"}`}>{t.side}</td>
                        <td className="px-3 py-2 text-right">{usd(t.usd)}</td>
                        <td className="px-3 py-2">
                          <a className="addr" href={txUrl(snap.chain.platform, t.tx)} target="_blank" rel="noreferrer">
                            {short(t.maker)}
                          </a>
                        </td>
                        <td className="px-3 py-2 text-[11px] text-ink-3">{t.you ? "you" : t.group ? "linked" : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
