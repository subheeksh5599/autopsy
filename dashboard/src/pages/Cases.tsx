import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorNote, Loading, VerdictBadge } from "@/components/bits";
import { ReportView } from "@/components/ReportView";
import type { Report } from "@/lib/api-types";
import { day, short, usdFull } from "@/lib/format";
import { go, href, type Route } from "@/lib/router";
import { useStore } from "@/lib/store";

export function CasesPage({ route }: { route: Route }) {
  const id = route.segments[1];
  return id ? <CaseDetail id={id} /> : <CaseList />;
}

function CaseList() {
  const cases = useStore((s) => s.cases);
  if (!cases) return <Loading what="the recorded cases" />;
  return (
    <Card>
      <CardContent>
        <p className="mb-3 text-sm text-muted-foreground">Real losses, recorded from CoinMarketCap and replayable with no key. Every pull in them was confirmed on the chain.</p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Coin</TableHead>
              <TableHead>Chain</TableHead>
              <TableHead>Wallet</TableHead>
              <TableHead>Verdict</TableHead>
              <TableHead className="text-right">Lost</TableHead>
              <TableHead>Recorded (UTC)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cases.map((c) => (
              <TableRow key={c.id} className="cursor-pointer" onClick={() => go(`/cases/${c.id}`)}>
                <TableCell className="font-semibold">
                  <a href={href(`/cases/${c.id}`)}>{c.token.symbol}</a>
                </TableCell>
                <TableCell>{c.chain.name}</TableCell>
                <TableCell className="num text-muted-foreground">{short(c.wallet)}</TableCell>
                <TableCell>
                  <VerdictBadge verdict={c.verdict} />
                </TableCell>
                <TableCell className="num text-right">{c.lossUsd > 0 ? usdFull(c.lossUsd) : "n/a"}</TableCell>
                <TableCell className="num text-muted-foreground">{day(c.ranAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function CaseDetail({ id }: { id: string }) {
  const load = useStore((s) => s.report);
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setR(null);
    setError(null);
    load(`case:${id}`, `/api/cases/${id}`).then(setR, (e: Error) => setError(e.message));
  }, [id, load]);
  return (
    <div className="grid gap-4">
      <div>
        <Button variant="ghost" size="sm" nativeButton={false} render={<a href={href("/cases")} />}>
          <ArrowLeft /> All cases
        </Button>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!r && !error && <Loading what="the case" />}
      {r && <ReportView r={r} />}
    </div>
  );
}
