import { useMemo, useState } from "react";
import type { GroupReport, Link } from "@/lib/api-types";
import { addrUrl, short, usd } from "@/lib/format";
import { cn } from "@/lib/utils";

// How each kind of link is drawn, and what it means in words.
const EDGE: Record<Link["kind"], { label: string; dash?: string; strong: boolean }> = {
  same_funder: { label: "funded by the same wallet within hours", strong: true },
  funded_by: { label: "funded directly by a member", strong: true },
  cmc_bundler: { label: "tagged by CoinMarketCap as a launch bundler", strong: true },
  creator: { label: "launch bundle held with the creator", strong: true },
  first_block: { label: "bought in the first block", dash: "4 4", strong: false },
  co_sell: { label: "sold in the same blocks", dash: "2 5", strong: false },
};

interface Node {
  id: string;
  x: number;
  y: number;
  r: number;
  kind: "creator" | "funder" | "tag" | "wallet";
  sold: number;
  label: string;
}

interface Edge {
  a: string;
  b: string;
  kind: Link["kind"];
}

const W = 760;
const H = 420;

function layout(g: GroupReport, creator: string | null) {
  const sold = new Map(g.wallets.map((w) => [w.wallet, w.soldInWindowUsd]));
  const members = g.wallets.map((w) => w.wallet);
  const hubs = new Map<string, Node["kind"]>();
  const edges: Edge[] = [];
  const isCreator = (w: string) => !!creator && w.toLowerCase() === creator.toLowerCase();
  for (const l of g.links) {
    if (l.kind === "same_funder" && l.detail) {
      hubs.set(l.detail, "funder");
      edges.push({ a: l.a, b: l.detail, kind: l.kind }, { a: l.b, b: l.detail, kind: l.kind });
    } else if (l.kind === "cmc_bundler") {
      hubs.set("cmc:bundler", "tag");
      edges.push({ a: l.a, b: "cmc:bundler", kind: l.kind }, { a: l.b, b: "cmc:bundler", kind: l.kind });
    } else edges.push({ a: l.a, b: l.b, kind: l.kind });
  }
  for (const m of members) if (isCreator(m)) hubs.set(m, "creator");
  const ring = members.filter((m) => !hubs.has(m));
  const cx = W / 2;
  const cy = H / 2;
  const maxSold = Math.max(1, ...ring.map((m) => sold.get(m) ?? 0));
  const nodes = new Map<string, Node>();
  const hubList = [...hubs.entries()];
  hubList.forEach(([id, kind], i) => {
    const a = (i / Math.max(1, hubList.length)) * Math.PI * 2 - Math.PI / 2;
    const rr = hubList.length > 1 ? 70 : 0;
    nodes.set(id, { id, x: cx + rr * Math.cos(a), y: cy + rr * Math.sin(a), r: kind === "wallet" ? 8 : 14, kind, sold: sold.get(id) ?? 0, label: kind === "tag" ? "CMC bundle tag" : kind === "creator" ? "creator" : `funder ${short(id)}` });
  });
  // Members on an outer ring, grouped next to the hub they hang from.
  const hubOf = (m: string) => edges.find((e) => (e.a === m && hubs.has(e.b)) || (e.b === m && hubs.has(e.a)));
  ring.sort((p, q) => String(hubOf(p)?.b ?? "").localeCompare(String(hubOf(q)?.b ?? "")) || (sold.get(q) ?? 0) - (sold.get(p) ?? 0));
  const R = Math.min(W, H) / 2 - 40;
  ring.forEach((m, i) => {
    const a = (i / Math.max(1, ring.length)) * Math.PI * 2 - Math.PI / 2;
    const s = sold.get(m) ?? 0;
    nodes.set(m, { id: m, x: cx + R * 1.35 * Math.cos(a), y: cy + R * Math.sin(a), r: 5 + 11 * Math.sqrt(s / maxSold), kind: "wallet", sold: s, label: short(m) });
  });
  return { nodes, edges: edges.filter((e) => nodes.has(e.a) && nodes.has(e.b)) };
}

export function WalletMap({ groups, creator, chain }: { groups: GroupReport[]; creator: string | null; chain: string }) {
  const [gi, setGi] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const g = groups[Math.min(gi, groups.length - 1)];
  const m = useMemo(() => (g ? layout(g, creator) : null), [g, creator]);
  if (!g || !m) return null;
  const kinds = [...new Set(m.edges.map((e) => e.kind))];
  const near = hover ? new Set(m.edges.filter((e) => e.a === hover || e.b === hover).flatMap((e) => [e.a, e.b])) : null;
  const hn = hover ? m.nodes.get(hover) : null;
  return (
    <div className="grid gap-3">
      {groups.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {groups.map((x, i) => (
            <button key={x.id} type="button" onClick={() => setGi(i)} className={cn("rounded-md border px-2.5 py-1 text-xs", i === gi ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>
              {x.wallets.length} wallets{x.hasCreator ? " · creator" : ""}
            </button>
          ))}
        </div>
      )}
      <div className="relative overflow-hidden rounded-lg border bg-[radial-gradient(ellipse_at_center,#ffffff,#eef1fd)]">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Map of ${g.wallets.length} linked wallets and what ties them together`}>
          {m.edges.map((e, i) => {
            const a = m.nodes.get(e.a)!;
            const b = m.nodes.get(e.b)!;
            const on = !near || (near.has(e.a) && near.has(e.b));
            return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={EDGE[e.kind].strong ? "#183ec2" : "#4a5378"} strokeOpacity={on ? 0.55 : 0.08} strokeWidth={EDGE[e.kind].strong ? 1.6 : 1.1} strokeDasharray={EDGE[e.kind].dash} />;
          })}
          {[...m.nodes.values()].map((n) => {
            const on = !near || near.has(n.id);
            const fill = n.kind === "creator" ? "#d42f2f" : n.kind === "funder" ? "#010d3e" : n.kind === "tag" ? "#183ec2" : n.sold > 0 ? "#f08c8c" : "#c9d2f5";
            return (
              <g key={n.id} opacity={on ? 1 : 0.25} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} onClick={() => n.kind !== "tag" && window.open(addrUrl(chain, n.id), "_blank", "noreferrer")} className="cursor-pointer">
                <circle cx={n.x} cy={n.y} r={n.r} fill={fill} stroke="#fff" strokeWidth={2} />
                {n.kind !== "wallet" && (
                  <text x={n.x} y={n.y + n.r + 14} textAnchor="middle" fontSize={11} fill="#010d3e" fontWeight={600} stroke="#ffffff" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">
                    {n.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {hn && (
          <div className="pointer-events-none absolute top-2 left-2 rounded-md border bg-background/95 px-3 py-2 text-xs shadow-sm">
            <div className="num font-medium">{hn.kind === "tag" ? "CoinMarketCap bundle tag" : hn.id}</div>
            <div className="text-muted-foreground">
              {hn.kind === "creator" ? "the coin's creator" : hn.kind === "funder" ? `funded ${m.edges.filter((e) => e.b === hn.id).length} of these wallets` : hn.kind === "tag" ? "wallets CoinMarketCap tagged as launch bundlers" : hn.sold > 0 ? `sold ${usd(hn.sold)} while you bought` : "did not sell while you bought"}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#d42f2f]" /> creator</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#010d3e]" /> funding wallet</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#f08c8c]" /> sold while you bought (size = how much)</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-[#c9d2f5]" /> did not sell</span>
        {kinds.map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <svg width="22" height="6" aria-hidden>
              <line x1="0" y1="3" x2="22" y2="3" stroke={EDGE[k].strong ? "#183ec2" : "#4a5378"} strokeWidth="1.6" strokeDasharray={EDGE[k].dash} />
            </svg>
            {EDGE[k].label}
          </span>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">Hover a dot to see what ties it to the rest; click it to open the wallet on the explorer.</p>
    </div>
  );
}
