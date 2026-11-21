import { Activity, ArrowRight, FileSearch } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Loading, Stat, VerdictBadge } from "@/components/bits";
import { PullTimingChart, counted } from "@/pages/Census";
import { day, pct, usd, usdFull } from "@/lib/format";
import { go, href } from "@/lib/router";
import { useStore } from "@/lib/store";

export function OverviewPage() {
  const health = useStore((s) => s.health);
  const cases = useStore((s) => s.cases);
  const sessions = useStore((s) => s.sessions);
  const census = useStore((s) => s.census);
  const p = census?.summary.poolPulledByInsiders;
  const pulls = sessions?.filter((s) => (s.alerts.pool_pull ?? 0) > 0).length;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="New coins emptied by their creator" value={p ? pct(p.share) : null} tone="danger" sub={census ? `${p!.coins} of ${census.summary.coinsCounted} in the census` : "reading the census"} />
        <Stat label="Taken from buyers" value={p ? usd(p.takenFromBuyersUsd) : null} tone="danger" sub={p ? `median ${Math.round(p.medianMinutesToPull)} min after launch` : undefined} />
        <Stat label="Real cases" value={cases?.length ?? null} sub="recorded, replay with no key" />
        <Stat label="Recorded live watches" value={sessions?.length ?? null} sub={pulls !== undefined ? `${pulls} caught a pull as it happened` : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSearch className="size-4" /> Lost money on a coin?
            </CardTitle>
            <CardDescription>Paste the coin and your wallet. Autopsy names who was on the other side, with the transactions.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button nativeButton={false} render={<a href={href("/autopsy")} />}>
              Run an autopsy <ArrowRight />
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="size-4" /> Still holding?
            </CardTitle>
            <CardDescription>Watch the creator&apos;s wallets live and get warned the moment they sell or pull the pool.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" nativeButton={false} render={<a href={href("/watch")} />}>
              Start a live watch <ArrowRight />
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Real cases</CardTitle>
            <CardDescription>Recorded losses; open one to see the full report.</CardDescription>
          </CardHeader>
          <CardContent>
            {!cases ? (
              <Loading what="cases" />
            ) : (
              <Table>
                <TableBody>
                  {cases.map((c) => (
                    <TableRow key={c.id} className="cursor-pointer" onClick={() => go(`/cases/${c.id}`)}>
                      <TableCell className="font-semibold">{c.token.symbol}</TableCell>
                      <TableCell>{c.chain.name}</TableCell>
                      <TableCell>
                        <VerdictBadge verdict={c.verdict} />
                      </TableCell>
                      <TableCell className="num text-right">{c.lossUsd > 0 ? usdFull(c.lossUsd) : "n/a"}</TableCell>
                      <TableCell className="num text-right text-muted-foreground">{day(c.ranAt).slice(0, 10)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>How soon the pool is emptied</CardTitle>
            <CardDescription>
              <a className="underline underline-offset-4" href={href("/census")}>
                From the census
              </a>
              , time after launch.
            </CardDescription>
          </CardHeader>
          <CardContent>{census ? <PullTimingChart coins={counted(census.coins)} /> : <Loading what="the census" />}</CardContent>
        </Card>
      </div>

      {health && (
        <p className="num text-xs text-muted-foreground">
          Server: {health.mode === "live" ? "live" : health.mode === "keyless" ? "live, no API key" : "recorded only"} · {health.chains.join(", ")} · {health.creditsUsed} credits used since it started
        </p>
      )}
    </div>
  );
}
