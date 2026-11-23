import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { CheckCircle2, ExternalLink } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loading, Stat } from "@/components/bits";
import type { CensusCoin } from "@/lib/api-types";
import { chainName, day, pct, short, txUrl, usd, usdFull } from "@/lib/format";
import { useStore } from "@/lib/store";

export const isPulled = (r: CensusCoin) => r.insiderPullUsd >= 200 && r.netFromPoolUsd >= 0;
// The census rule, mirrored from src/census-rule.ts (test/surfaces.test.ts keeps the copies equal).
export const counted = (coins: CensusCoin[]) => coins.filter((r) => !r.error && (r.sellUsd >= 1000 || (r.buyUsd ?? 0) >= 1000));

const BUCKETS = [
  { label: "< 1 min", max: 1 },
  { label: "1–5 min", max: 5 },
  { label: "5–15 min", max: 15 },
  { label: "15–60 min", max: 60 },
  { label: "1–6 h", max: 360 },
  { label: "> 6 h", max: Infinity },
];
const config = { coins: { label: "Coins", color: "var(--chart-2)" } } satisfies ChartConfig;

export function PullTimingChart({ coins }: { coins: CensusCoin[] }) {
  const data = useMemo(() => {
    const ms = coins.filter(isPulled).map((r) => r.minutesToPull ?? Infinity);
    let lo = -Infinity;
    return BUCKETS.map((b) => {
      const n = ms.filter((m) => m > lo && m <= b.max).length;
      lo = b.max;
      return { bucket: b.label, coins: n };
    });
  }, [coins]);
  return (
    <ChartContainer config={config} className="aspect-auto h-[220px] w-full">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="bucket" tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
        <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent hideIndicator />} />
        <Bar dataKey="coins" fill="var(--color-coins)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}

const mins = (m: number | null) => (m === null ? "n/a" : m < 1.5 ? `${Math.round(m * 60)}s` : m < 120 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`);

export function CensusPage() {
  const census = useStore((s) => s.census);
  const [filter, setFilter] = useState("pulled");
  if (!census) return <Loading what="the census" />;
  const s = census.summary;
  const all = counted(census.coins);
  const rows = (filter === "pulled" ? all.filter(isPulled) : filter === "clean" ? all.filter((r) => !isPulled(r)) : all).sort((a, b) => b.netFromPoolUsd - a.netFromPoolUsd);
  const p = s.poolPulledByInsiders;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Pool emptied by creator or linked wallets" value={pct(p.share)} tone="danger" sub={`${p.coins} of ${s.coinsCounted} coins`} />
        <Stat label="Median time to the pull" value={`${Math.round(p.medianMinutesToPull)} min`} sub="after launch" />
        <Stat label="Taken beyond what they put in" value={usd(p.takenFromBuyersUsd)} tone="danger" sub={`median ${usd(p.medianTakenUsd)} a coin`} />
        <Stat
          label="Pulls confirmed on-chain"
          value={s.onchain ? `${s.onchain.confirmed}/${s.onchain.pulls}` : "not checked"}
          tone="brand"
          sub={s.onchain ? `read from public nodes ${day(s.onchain.checkedAt)} UTC` : undefined}
        />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Put back afterwards"
          value={census.putBack ? (census.putBack.noReadd === census.putBack.pulls ? "None" : `${census.putBack.pulls - census.putBack.noReadd}`) : "not checked"}
          sub={census.putBack ? `of ${census.putBack.pulls} pulling wallets re-added to any pool of the coin · checked ${day(census.putBack.checkedAt)} UTC` : undefined}
        />
        <Stat label="Creators who did it twice" value={census.creators ? `${census.creators.repeat.length} of ${census.creators.wallets}` : "n/a"} tone="danger" sub="emptied two coins within a day" />
        {census.creators && census.creators.repeat.length > 0 && (
          <Card size="sm" className="col-span-2">
            <CardContent>
              <div className="text-xs font-medium text-muted-foreground">Same wallet, two coins</div>
              <div className="mt-2 grid gap-1.5 text-sm">
                {census.creators.repeat.map((ps) => (
                  <div key={ps[0]!.wallet} className="flex flex-wrap items-baseline gap-x-2">
                    <span className="addr">{short(ps[0]!.wallet)}</span>
                    {ps.map((p, i) => (
                      <span key={p.tx}>
                        {i > 0 && <span className="text-muted-foreground">then </span>}
                        <span className="font-semibold">{p.symbol}</span> <span className="num text-destructive">{usd(p.usd)}</span>
                      </span>
                    ))}
                    <span className="num text-xs text-muted-foreground">{Math.round((ps[ps.length - 1]!.ts - ps[0]!.ts) / 60_000)} min apart</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader>
            <CardTitle>How soon after launch</CardTitle>
            <CardDescription>Time from the first trade to the creator&apos;s first removal, emptied coins only.</CardDescription>
          </CardHeader>
          <CardContent>
            <PullTimingChart coins={all} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Method</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm text-muted-foreground">
            <p>{s.sample}</p>
            <p>{s.rule}</p>
            <p className="num text-xs">
              Run {day(s.ranAt)} UTC on {s.chains.map(chainName).join(" and ")} · first {s.windowHours} h of each coin · {s.calls.toLocaleString("en-US")} calls · {s.credits.toLocaleString("en-US")} credits
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Every coin</CardTitle>
            <Tabs value={filter} onValueChange={(v) => setFilter(String(v))}>
              <TabsList>
                <TabsTrigger value="pulled">Emptied ({all.filter(isPulled).length})</TabsTrigger>
                <TabsTrigger value="clean">Not emptied ({all.filter((r) => !isPulled(r)).length})</TabsTrigger>
                <TabsTrigger value="all">All ({all.length})</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Coin</TableHead>
                <TableHead>Chain</TableHead>
                <TableHead className="text-right">Put in</TableHead>
                <TableHead className="text-right">Took out</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead>After</TableHead>
                <TableHead>Pull</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.token}>
                  <TableCell className="font-semibold">{r.symbol || short(r.token)}</TableCell>
                  <TableCell>{chainName(r.chain)}</TableCell>
                  <TableCell className="num text-right">{usdFull(r.insiderAddUsd)}</TableCell>
                  <TableCell className="num text-right">{usdFull(r.insiderPullUsd)}</TableCell>
                  <TableCell className={`num text-right font-medium ${isPulled(r) ? "text-destructive" : ""}`}>{usdFull(r.netFromPoolUsd)}</TableCell>
                  <TableCell className="num">{isPulled(r) ? mins(r.minutesToPull) : ""}</TableCell>
                  <TableCell>
                    {r.pullTx ? (
                      <span className="inline-flex items-center gap-2">
                        <a className="addr inline-flex items-center gap-1" href={txUrl(r.chain, r.pullTx)} target="_blank" rel="noreferrer">
                          {short(r.pullTx)} <ExternalLink className="size-3" />
                        </a>
                        {r.onchain?.signedByWallet && r.onchain.succeeded && r.onchain.removesLiquidity && (
                          <Badge variant="secondary" className="bg-success/10 text-success" title={r.onchain.evidence ?? undefined}>
                            <CheckCircle2 /> on-chain
                          </Badge>
                        )}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">no removal</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
