import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ErrorNote } from "@/components/bits";
import { ReportView } from "@/components/ReportView";
import { get, type Report } from "@/lib/api-types";
import { go, type Route } from "@/lib/router";
import { useStore } from "@/lib/store";

export const CHAINS = [
  { id: "solana", label: "Solana" },
  { id: "bsc", label: "BNB Chain" },
  { id: "base", label: "Base" },
];

export function AutopsyPage({ route }: { route: Route }) {
  const q = route.query;
  const health = useStore((s) => s.health);
  const cases = useStore((s) => s.cases);
  const [chain, setChain] = useState(q.get("chain") ?? "solana");
  const [token, setToken] = useState(q.get("token") ?? "");
  const [wallet, setWallet] = useState(q.get("wallet") ?? "");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  // The query string is the state: a shared link runs the same autopsy.
  const key = `${q.get("chain")}|${q.get("token")}|${q.get("wallet")}`;
  useEffect(() => {
    const t = q.get("token");
    const w = q.get("wallet");
    if (!t || !w) return;
    const c = q.get("chain") ?? "solana";
    setChain(c);
    setToken(t);
    setWallet(w);
    setBusy(true);
    setError(null);
    setReport(null);
    const started = Date.now();
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 500);
    get<Report>(`/api/autopsy?${new URLSearchParams({ chain: c, token: t, wallet: w })}`)
      .then((r) => {
        setReport(r);
        toast.add({ title: r.verdict === "PULLED" ? "Pool emptied" : r.verdict === "EXIT" ? "Insiders sold into you" : "Autopsy done", description: `${r.calls.length} CoinMarketCap calls, ${r.credits} credits`, type: r.verdict === "PULLED" || r.verdict === "EXIT" ? "error" : "success" });
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => {
        clearInterval(tick);
        setBusy(false);
      });
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim() || !wallet.trim()) return;
    go(`/autopsy?${new URLSearchParams({ chain, token: token.trim(), wallet: wallet.trim() })}`);
  };

  const fill = (id: string) => {
    const c = cases?.find((x) => x.id === id);
    if (c) go(`/autopsy?${new URLSearchParams({ chain: c.chain.platform, token: c.token.address, wallet: c.wallet })}`);
  };

  return (
    <div className="grid gap-4">
      <Card>
        <CardContent>
          <form onSubmit={submit} className="grid gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Tabs value={chain} onValueChange={(v) => setChain(String(v))}>
                <TabsList>
                  {CHAINS.map((c) => (
                    <TabsTrigger key={c.id} value={c.id}>
                      {c.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              {cases && cases.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  Try a real case:
                  {cases.map((c) => (
                    <Button key={c.id} type="button" variant="outline" size="xs" onClick={() => fill(c.id)}>
                      {c.token.symbol}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
              <div className="grid gap-1.5">
                <Label htmlFor="token">Coin address</Label>
                <Input id="token" className="num" value={token} onChange={(e) => setToken(e.target.value)} placeholder="the token you bought" spellCheck={false} autoComplete="off" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="wallet">Your wallet</Label>
                <Input id="wallet" className="num" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="the wallet that bought it" spellCheck={false} autoComplete="off" />
              </div>
              <Button type="submit" size="lg" disabled={busy || !token.trim() || !wallet.trim()}>
                {busy ? (
                  <>
                    <Spinner /> Reading trades {elapsed}s
                  </>
                ) : (
                  "Run autopsy"
                )}
              </Button>
            </div>
            {health?.mode === "replay" && <p className="text-xs text-muted-foreground">This server runs on recorded cases only, so only the real cases above can be opened.</p>}
            {health?.mode === "keyless" && <p className="text-xs text-muted-foreground">This server has no API key, so it reads CoinMarketCap&apos;s public tier: an autopsy takes a minute or two, one at a time.</p>}
          </form>
        </CardContent>
      </Card>
      {error && <ErrorNote>{error}</ErrorNote>}
      {busy && <div className="py-10 text-center text-sm text-muted-foreground">Reading every trade on the coin from CoinMarketCap. A live autopsy takes about {health?.mode === "keyless" ? "a minute or two without an API key" : "30 seconds"}.</div>}
      {report && <ReportView r={report} />}
    </div>
  );
}
