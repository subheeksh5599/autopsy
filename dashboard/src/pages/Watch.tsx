import { useEffect, useRef, useState } from "react";
import { Bell, Play, Radio, Square } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ErrorNote, Price, Stat } from "@/components/bits";
import { CHAINS } from "@/pages/Autopsy";
import { post, type Alert, type Snapshot } from "@/lib/api-types";
import { addrUrl, ago, clock, day, pct, short, txUrl, usd } from "@/lib/format";
import type { Route } from "@/lib/router";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const KIND: Record<Alert["kind"], { label: string; danger: boolean }> = {
  known_puller: { label: "Creator emptied pools before", danger: true },
  pool_pull: { label: "Liquidity pulled", danger: true },
  creator_selling: { label: "Creator selling", danger: true },
  group_selling: { label: "Linked wallets selling", danger: true },
  bundle_exit: { label: "Launch bundle leaving", danger: true },
  you_traded: { label: "Your trade", danger: false },
};

export function WatchPage({ route }: { route: Route }) {
  const health = useStore((s) => s.health);
  const sessions = useStore((s) => s.sessions);
  const [chain, setChain] = useState("solana");
  const [token, setToken] = useState("");
  const [wallet, setWallet] = useState("");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [replay, setReplay] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [now, setNow] = useState(Date.now());
  const es = useRef<EventSource | null>(null);
  const live = health?.mode === "live";

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(t);
      es.current?.close();
    };
  }, []);

  const stop = () => {
    es.current?.close();
    es.current = null;
    setSnap(null);
    setAlerts([]);
    setReplay(null);
    setEnded(null);
  };

  const start = async (session?: string) => {
    stop();
    setError(null);
    setStarting(true);
    try {
      const { id, replay: isReplay } = await post<{ id: string; replay: boolean }>("/api/watch", session ? { replay: true, session } : { chain, token: token.trim(), wallet: wallet.trim() || undefined });
      setReplay(isReplay ? (session ?? "recorded") : null);
      if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
      const src = new EventSource(`/api/watch/${id}/stream`);
      es.current = src;
      src.addEventListener("snapshot", (e) => setSnap(JSON.parse((e as MessageEvent).data) as Snapshot));
      src.addEventListener("alert", (e) => {
        const a = JSON.parse((e as MessageEvent).data) as Alert;
        setAlerts((xs) => [a, ...xs].slice(0, 200));
        const k = KIND[a.kind];
        toast.add({ title: k.label, description: a.text, type: k.danger ? "error" : "info" });
        if (k.danger && document.hidden && "Notification" in window && Notification.permission === "granted") new Notification(`Autopsy: ${k.label}`, { body: a.text });
      });
      src.addEventListener("ended", (e) => {
        setEnded((JSON.parse((e as MessageEvent).data) as { reason: string }).reason);
        src.close();
      });
      src.onerror = () => {
        if (src.readyState === EventSource.CLOSED) setEnded((x) => x ?? "The watch ended.");
      };
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };

  // /watch?session=... opens a recorded session straight away.
  const auto = route.query.get("session");
  useEffect(() => {
    if (auto) void start(auto);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  const running = !!snap;
  const groups = snap ? [...snap.groups].sort((a, b) => b.soldUsd - a.soldUsd).slice(0, 8) : [];
  const lastPrice = snap?.swaps.find((s) => s.price > 0)?.price;

  return (
    <div className="grid gap-4">
      {!running && (
        <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Watch a coin you hold</CardTitle>
              <CardDescription>Autopsy follows every wallet tied to the creator over CoinMarketCap&apos;s on-chain stream and warns you the moment they move.</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="grid gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (token.trim()) void start();
                }}
              >
                <Tabs value={chain} onValueChange={(v) => setChain(String(v))}>
                  <TabsList>
                    {CHAINS.map((c) => (
                      <TabsTrigger key={c.id} value={c.id}>
                        {c.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
                <div className="grid gap-1.5">
                  <Label htmlFor="w-token">Coin address</Label>
                  <Input id="w-token" className="num" value={token} onChange={(e) => setToken(e.target.value)} placeholder="the token you hold" spellCheck={false} disabled={!live} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="w-wallet">Your wallet (optional)</Label>
                  <Input id="w-wallet" className="num" value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="to flag your own trades" spellCheck={false} disabled={!live} />
                </div>
                <Button type="submit" disabled={!live || !token.trim() || starting}>
                  {starting ? <Spinner /> : <Radio />} Start watching
                </Button>
                {!live && health && <p className="text-xs text-muted-foreground">This server has no CoinMarketCap key. Play back a recorded watch instead.</p>}
              </form>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Recorded live watches</CardTitle>
              <CardDescription>Real streams captured on new coins, played back at 8× speed.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2">
              {!sessions && <div className="text-sm text-muted-foreground">Reading…</div>}
              {sessions?.length === 0 && <div className="text-sm text-muted-foreground">No recorded watches on this server.</div>}
              {sessions?.map((s) => (
                <button key={s.id} type="button" onClick={() => void start(s.id)} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted">
                  <div>
                    <div className="font-semibold">{s.symbol}</div>
                    <div className="num text-xs text-muted-foreground">
                      {day(s.recordedAt)} UTC · {s.messages.toLocaleString("en-US")} messages
                    </div>
                    {s.firstPull && <div className="mt-1 text-xs text-destructive">{s.firstPull}</div>}
                  </div>
                  <Play className="size-4 shrink-0" />
                </button>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}
      {starting && !running && <div className="py-10 text-center text-sm text-muted-foreground">Finding the creator&apos;s wallets and opening the stream…</div>}

      {snap && (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn("size-2.5 rounded-full", ended ? "bg-muted-foreground" : snap.stream.connected ? "bg-success live-dot" : "bg-warning")} />
                <span className="text-lg font-bold tracking-tight">{snap.token.symbol}</span>
                <span className="text-xs text-muted-foreground">
                  {snap.chain.name} ·{" "}
                  <a className="addr" href={addrUrl(snap.chain.platform, snap.token.address)} target="_blank" rel="noreferrer">
                    {short(snap.token.address)}
                  </a>
                </span>
                {replay && <Badge variant="outline">recorded, 8× speed</Badge>}
                {ended && <Badge variant="secondary">{ended}</Badge>}
              </div>
              <Button variant="outline" size="sm" onClick={stop}>
                <Square /> Stop
              </Button>
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Last price" value={lastPrice ? <Price p={lastPrice} /> : "waiting"} sub={`${snap.swaps.length} swaps seen`} />
            <Stat label="Wallets followed" value={snap.groups.reduce((n, g) => n + g.wallets.length, 0)} sub={`in ${snap.groups.length} ${snap.groups.length === 1 ? "group" : "groups"}`} />
            <Stat label="Creator holds" value={snap.devShare !== null ? pct(snap.devShare) : "n/a"} sub={snap.bundleShare !== null ? `launch bundle holds ${pct(snap.bundleShare)}` : undefined} />
            <Stat
              label="Stream"
              value={snap.stream.messages.toLocaleString("en-US")}
              sub={`messages · ${!snap.stream.lastMessageAt ? "none yet" : replay ? `last at ${clock(snap.stream.lastMessageAt)}` : `last ${ago(Math.max(0, now - snap.stream.lastMessageAt))} ago`} · ${(snap.stream.credits + snap.creditsRest).toFixed(1)} credits`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr]">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Bell className="size-4" /> Alerts
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2">
                {alerts.length === 0 && <div className="text-sm text-muted-foreground">Nothing yet. You&apos;ll get an alert here and a notification the moment a linked wallet sells or the pool is pulled.</div>}
                {alerts.map((a, i) => {
                  const k = KIND[a.kind];
                  return (
                    <div key={`${a.ts}-${i}`} className={cn("rounded-lg border p-3", k.danger && "border-destructive/40 bg-destructive/5")}>
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={k.danger ? "destructive" : "secondary"}>{k.label}</Badge>
                        <span className="num text-xs text-muted-foreground">{clock(a.ts)}</span>
                      </div>
                      <p className="mt-2 text-sm">{a.text}</p>
                      {a.tx && (
                        <a className="addr mt-1 inline-block" href={txUrl(snap.chain.platform, a.tx)} target="_blank" rel="noreferrer">
                          {short(a.tx)}
                        </a>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            <div className="grid content-start gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>Groups being followed</CardTitle>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Group</TableHead>
                        <TableHead className="text-right">Sold</TableHead>
                        <TableHead>Last sell</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {groups.map((g) => (
                        <TableRow key={g.id}>
                          <TableCell className="whitespace-normal">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">{g.wallets.length} wallets</span>
                              {g.hasCreator && <Badge variant="destructive">creator</Badge>}
                            </div>
                            <div className="text-xs text-muted-foreground">{g.reasons.slice(0, 2).join(" · ")}</div>
                          </TableCell>
                          <TableCell className="num text-right">{usd(g.soldUsd)}</TableCell>
                          <TableCell className="num text-muted-foreground">{g.lastSellAt ? clock(g.lastSellAt) : "none"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Latest swaps</CardTitle>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableBody>
                      {snap.swaps.slice(0, 12).map((s) => (
                        <TableRow key={s.id}>
                          <TableCell className="num text-muted-foreground">{clock(s.ts)}</TableCell>
                          <TableCell className={cn("font-medium", s.side === "sell" ? "text-destructive" : "text-success")}>{s.side}</TableCell>
                          <TableCell className="num text-right">{usd(s.usd)}</TableCell>
                          <TableCell>
                            <a className="addr" href={addrUrl(snap.chain.platform, s.maker)} target="_blank" rel="noreferrer">
                              {short(s.maker)}
                            </a>
                          </TableCell>
                          <TableCell>{s.you ? <Badge>you</Badge> : s.group ? <Badge variant="destructive">group</Badge> : null}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
