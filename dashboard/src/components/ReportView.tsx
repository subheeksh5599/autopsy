import { useMemo } from "react";
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, Scatter, XAxis, YAxis } from "recharts";
import { ExternalLink } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Price, Stat, VerdictBadge } from "@/components/bits";
import type { Report } from "@/lib/api-types";
import { WalletMap } from "@/components/WalletMap";
import { addrUrl, clock, day, pct, priceText, short, txUrl, usd, usdFull } from "@/lib/format";

const config = {
  price: { label: "Price", color: "var(--chart-1)" },
  you: { label: "Your trades", color: "#000000" },
  group: { label: "Linked wallets selling", color: "var(--destructive)" },
} satisfies ChartConfig;

function TimelineChart({ r }: { r: Report }) {
  const m = useMemo(() => {
    const prices = r.prices.length ? r.prices : r.timeline.filter((t) => t.price > 0).map((t) => ({ ts: t.ts, price: t.price }));
    const you = r.timeline.filter((t) => t.who === "you" && t.price > 0).map((t) => ({ ts: t.ts, price: t.price, side: t.side, usd: t.usd }));
    const group = r.timeline.filter((t) => t.who !== "you" && t.side === "sell" && t.price > 0).map((t) => ({ ts: t.ts, price: t.price, usd: t.usd }));
    const ps = [...prices, ...you, ...group].map((p) => p.price);
    const lo = Math.min(...ps);
    const hi = Math.max(...ps);
    const log = hi / Math.max(lo, 1e-30) > 15;
    const ts = [...prices, ...you, ...group].map((p) => p.ts).concat(r.pulls.map((p) => p.ts));
    const t0 = Math.min(...ts);
    const t1 = Math.max(...ts);
    const xTicks = Array.from({ length: 7 }, (_, i) => Math.round(t0 + ((t1 - t0) * i) / 6));
    // Log scales get one tick per power of ten; recharts' own log ticks bunch up.
    const yTicks = log ? Array.from({ length: Math.ceil(Math.log10(hi)) - Math.floor(Math.log10(lo)) + 1 }, (_, i) => 10 ** (Math.floor(Math.log10(lo)) + i)) : undefined;
    return { prices, you, group, log, xTicks, yTicks, t0, t1, lo, hi };
  }, [r]);
  const pulls = r.pulls.filter((p) => p.byCreator || p.group);
  if (!m.prices.length && !m.you.length) return null;
  return (
    <ChartContainer config={config} className="aspect-auto h-[300px] w-full">
      <ComposedChart margin={{ top: 20, right: 12, left: 4, bottom: 6 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="ts" type="number" domain={[m.t0, m.t1]} ticks={m.xTicks} tickFormatter={(t: number) => clock(t).slice(0, 5)} tickLine={false} axisLine={false} allowDataOverflow />
        <YAxis dataKey="price" type="number" scale={m.log ? "log" : "auto"} domain={m.log ? [m.yTicks![0]!, m.yTicks![m.yTicks!.length - 1]!] : ["auto", "auto"]} ticks={m.yTicks} tickFormatter={(p: number) => (p >= 0.001 ? `$${Number(p.toPrecision(3))}` : priceText(p))} width={84} tickLine={false} axisLine={false} />
        {r.you.window && <ReferenceArea x1={Math.max(r.you.window.start, m.t0)} x2={Math.min(r.you.window.end, m.t1)} fill="var(--chart-1)" fillOpacity={0.08} ifOverflow="hidden" />}
        {pulls.map((p) => (
          <ReferenceLine key={p.tx} x={p.ts} stroke="var(--destructive)" strokeDasharray="5 4" strokeWidth={2} label={{ value: `${p.byCreator ? "creator" : "group"} pulled ${usd(p.usd)}`, position: "insideTopRight", fill: "var(--destructive)", fontSize: 12 }} />
        ))}
        <Line data={m.prices} dataKey="price" type="linear" stroke="var(--color-price)" strokeWidth={1.8} dot={false} isAnimationActive={false} />
        <Scatter data={m.group} dataKey="price" fill="var(--color-group)" shape="diamond" isAnimationActive={false} />
        <Scatter data={m.you} dataKey="price" fill="var(--color-you)" isAnimationActive={false} />
        <ChartTooltip
          cursor={false}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as { ts: number; price: number; usd?: number; side?: string } | undefined) : undefined;
            if (!p) return null;
            return (
              <div className="rounded-lg border bg-background px-3 py-2 text-xs shadow-sm">
                <div className="num">{clock(p.ts)} UTC</div>
                <div className="num">{priceText(p.price)}</div>
                {p.usd !== undefined && <div>{p.side ? `you ${p.side === "buy" ? "bought" : "sold"}` : "linked wallet sold"} {usd(p.usd)}</div>}
              </div>
            );
          }}
        />
      </ComposedChart>
    </ChartContainer>
  );
}

export function ReportView({ r }: { r: Report }) {
  const chain = r.chain.platform;
  const pulls = r.pulls.filter((p) => p.byCreator || p.group);
  const pulled = pulls.reduce((n, p) => n + p.usd, 0);
  const top = r.groups[0];
  const s = r.you.stats;
  return (
    <div className="grid gap-4">
      <Card>
        <CardContent className="grid gap-4 md:grid-cols-[1fr_auto] md:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {r.token.logo && <img src={r.token.logo} alt="" onError={(e) => (e.currentTarget.style.display = "none")} className="size-7 rounded-full border bg-white object-cover" />}
              <span className="text-lg font-bold tracking-tight">{r.token.symbol || short(r.token.address)}</span>
              <span className="text-xs text-muted-foreground">
                {r.chain.name} ·{" "}
                <a className="addr" href={addrUrl(chain, r.token.address)} target="_blank" rel="noreferrer">
                  {short(r.token.address)}
                </a>
                {" · wallet "}
                <a className="addr" href={addrUrl(chain, r.wallet)} target="_blank" rel="noreferrer">
                  {short(r.wallet)}
                </a>
              </span>
              <VerdictBadge verdict={r.verdict} />
            </div>
            <p className="mt-3 max-w-[72ch] text-lg leading-snug text-balance">{r.headline}</p>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <div>{r.calls.every((c) => c.replayed) ? "Recorded" : "Run"} {day(r.ranAt)} UTC</div>
            <div className="num">
              {r.calls.length} CoinMarketCap calls · {r.credits} credits
            </div>
          </div>
        </CardContent>
      </Card>

      {r.exitToo && (
        <Card className="ring-destructive/40 bg-destructive/[0.04]">
          <CardHeader>
            <CardTitle className="text-destructive">And insiders were selling to you first</CardTitle>
            <CardDescription>
              Before the pool was emptied, {r.exitToo.hasCreator ? `the creator and ${r.exitToo.wallets - 1} linked wallet${r.exitToo.wallets === 2 ? "" : "s"}` : `${r.exitToo.wallets} linked wallets`} made {pct(r.exitToo.shareOfSelling)} of the selling while you bought: {usd(r.exitToo.soldUsd)} sold into your buys, {usd(r.exitToo.realizedUsd)} made on the coin. The group and the reason each wallet is in it are below.
            </CardDescription>
          </CardHeader>
        </Card>
      )}
      {r.creatorHistory?.length > 0 && (
        <Card className="ring-destructive/40 bg-destructive/[0.04]">
          <CardHeader>
            <CardTitle className="text-destructive">{r.creatorHistory.some((p) => p.via !== "funder") ? "This creator has done it before" : "Whoever funded this creator has done it before"}</CardTitle>
            <CardDescription>
              {(() => {
                const own = r.creatorHistory.filter((p) => p.via !== "funder").length;
                const kin = r.creatorHistory.length - own;
                const funder = r.creatorHistory.find((p) => p.via === "funder")?.funder;
                const n = (k: number) => (k === 1 ? "another coin's pool" : `the pools of ${k} other coins`);
                return [
                  own ? `The wallet that created ${r.token.symbol || "this coin"} emptied ${n(own)}.` : "",
                  kin ? `The wallet that funded it${funder ? ` (${short(funder)})` : ""} also set up the creators who emptied ${n(kin)}: a new wallet for every coin is still one operator.` : "",
                  "Every one is confirmed on the chain.",
                ].filter(Boolean).join(" ");
              })()}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Coin</TableHead>
                  <TableHead className="text-right">Put in</TableHead>
                  <TableHead className="text-right">Took out</TableHead>
                  <TableHead>After launch</TableHead>
                  <TableHead>When (UTC)</TableHead>
                  <TableHead>Pull</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.creatorHistory.map((p) => (
                  <TableRow key={p.tx}>
                    <TableCell className="font-semibold">
                      {p.symbol}
                      {p.via === "funder" && <span className="ml-2 text-xs font-normal text-muted-foreground">same funder</span>}
                    </TableCell>
                    <TableCell className="num text-right">{usdFull(p.addedUsd)}</TableCell>
                    <TableCell className="num text-right font-medium text-destructive">{usdFull(p.usd)}</TableCell>
                    <TableCell className="num">{p.minutesAfterLaunch === null ? "n/a" : p.minutesAfterLaunch < 1.5 ? `${Math.round(p.minutesAfterLaunch * 60)} s` : `${Math.round(p.minutesAfterLaunch)} min`}</TableCell>
                    <TableCell className="num text-muted-foreground">{day(p.ts)}</TableCell>
                    <TableCell>
                      <a className="addr inline-flex items-center gap-1" href={txUrl(p.platform, p.tx)} target="_blank" rel="noreferrer">
                        {short(p.tx)} <ExternalLink className="size-3" />
                      </a>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {s && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat
            label="Put in and never got back"
            value={usdFull(Math.max(0, s.boughtUsd - s.soldUsd))}
            tone={s.boughtUsd > s.soldUsd ? "danger" : undefined}
            sub={`bought ${usd(s.boughtUsd)}, sold ${usd(s.soldUsd)}${r.you.holdingAtPriceUsd > 1 ? r.you.holdingUsd < r.you.holdingAtPriceUsd - 1 ? `; ${usd(r.you.holdingAtPriceUsd)} of tokens left, but the pools could pay ${r.you.holdingUsd < 1 ? "under $1" : usd(r.you.holdingUsd)}` : `, tokens left worth ${usd(r.you.holdingUsd)}` : ""}`}
          />
          <Stat label="Sold while you bought" value={usd(r.window.sellUsd)} sub={`by ${r.window.sellers} ${r.window.sellers === 1 ? "wallet" : "wallets"}`} />
          {pulled > 0 ? (
            <Stat label="Pulled from the pool" value={usdFull(pulled)} tone="danger" sub={`by ${pulls.every((p) => p.byCreator) ? "the creator" : "insiders"}${r.insiderAddedUsd > 0 ? `, who had put in ${usd(r.insiderAddedUsd)}` : ""} · ${r.insiderReaddedUsd > 0 ? `${usd(r.insiderReaddedUsd)} put back` : "none put back"}`} />
          ) : (
            <Stat label="Biggest linked group" value={top ? pct(top.shareOfSelling) : "none"} sub={top ? `of the selling, ${top.wallets.length} ${top.wallets.length === 1 ? "wallet" : "wallets"}` : "no wallets tied together"} />
          )}
          <Stat label="Your average entry" value={s.avgBuy ? <Price p={s.avgBuy} /> : "n/a"} sub={top?.total.avgBuy && s.avgBuy ? `linked group paid ${(s.avgBuy / top.total.avgBuy).toFixed(1)}× less` : `${s.buys} buy${s.buys === 1 ? "" : "s"}`} />
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Timeline</CardTitle>
          <CardDescription>Price, your trades (black), linked wallets selling (red) and every pull. The shaded band is when you were buying.</CardDescription>
        </CardHeader>
        <CardContent>
          <TimelineChart r={r} />
        </CardContent>
      </Card>

      {pulls.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Liquidity taken out</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When (UTC)</TableHead>
                  <TableHead>Who</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Pool</TableHead>
                  <TableHead>Transaction</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pulls.map((p) => (
                  <TableRow key={p.tx}>
                    <TableCell className="num">{day(p.ts)}:{clock(p.ts).slice(6)}</TableCell>
                    <TableCell>
                      <a className="addr" href={addrUrl(chain, p.wallet)} target="_blank" rel="noreferrer">
                        {short(p.wallet)}
                      </a>{" "}
                      <Badge variant="destructive">{p.byCreator ? "creator" : `group ${p.group}`}</Badge>
                    </TableCell>
                    <TableCell className="num text-right font-medium">{usdFull(p.usd)}</TableCell>
                    <TableCell>{p.exchange}</TableCell>
                    <TableCell>
                      <a className="addr inline-flex items-center gap-1" href={txUrl(chain, p.tx)} target="_blank" rel="noreferrer">
                        {short(p.tx)} <ExternalLink className="size-3" />
                      </a>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {r.groups.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Wallets that look like one person</CardTitle>
            <CardDescription>Each wallet is listed with the evidence that ties it to the others.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <WalletMap groups={r.groups} creator={r.token.creator} chain={chain} />
            {r.groups.map((g) => (
              <div key={g.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{g.wallets.length} wallets</span>
                    <Badge variant={g.confidence === "strong" ? "default" : "outline"}>{g.confidence === "strong" ? "funding or tag evidence" : "behaviour only"}</Badge>
                    {g.hasCreator && <Badge variant="destructive">includes the creator</Badge>}
                  </div>
                  <span className="num text-xs text-muted-foreground">
                    {pct(g.shareOfSelling)} of the selling while you bought · {g.total.realized >= 0 ? "made" : "lost"} {usd(Math.abs(g.total.realized))} over the week
                  </span>
                </div>
                <Table className="mt-2">
                  <TableBody>
                    {g.wallets.slice(0, 10).map((w) => (
                      <TableRow key={w.wallet}>
                        <TableCell className="w-40">
                          <a className="addr" href={addrUrl(chain, w.wallet)} target="_blank" rel="noreferrer">
                            {short(w.wallet)}
                          </a>
                        </TableCell>
                        <TableCell className="num w-32">{w.soldInWindowUsd > 0 ? `sold ${usd(w.soldInWindowUsd)}` : "did not sell"}</TableCell>
                        <TableCell className="whitespace-normal text-muted-foreground">{w.reasons.join(" · ")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {g.wallets.length > 10 && <div className="pt-2 text-xs text-muted-foreground">and {g.wallets.length - 10} more</div>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {r.notes.length > 0 && (
        <Card size="sm">
          <CardContent className="grid gap-1 text-sm text-muted-foreground">
            {r.notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
