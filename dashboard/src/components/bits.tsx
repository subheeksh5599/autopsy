import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { Verdict } from "@/lib/api-types";
import { priceParts } from "@/lib/format";
import { cn } from "@/lib/utils";

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "danger" | "brand" }) {
  return (
    <Card size="sm">
      <CardContent>
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <div className={cn("num mt-1 text-2xl font-semibold tracking-tight", tone === "danger" && "text-destructive", tone === "brand" && "text-brand")}>{value ?? "…"}</div>
        {sub && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  );
}

export const VERDICT: Record<Verdict, { label: string; tone: "danger" | "ok" | "plain" }> = {
  PULLED: { label: "Pool emptied", tone: "danger" },
  EXIT: { label: "Insiders sold into you", tone: "danger" },
  NO_HIDDEN_SELLER: { label: "No hidden seller", tone: "ok" },
  NOT_FOUND: { label: "No trades found", tone: "plain" },
  NO_BUYS: { label: "No buys found", tone: "plain" },
};

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const v = VERDICT[verdict];
  return (
    <Badge variant={v.tone === "danger" ? "destructive" : v.tone === "ok" ? "secondary" : "outline"} className={cn(v.tone === "ok" && "bg-success/10 text-success")}>
      {v.label}
    </Badge>
  );
}

export function Price({ p }: { p: number }) {
  const { lead, zeros, digits } = priceParts(p);
  return (
    <span className="num">
      {lead}
      {zeros !== null && <sub className="text-[0.6em]">{zeros}</sub>}
      {digits}
    </span>
  );
}

export function Loading({ what }: { what: string }) {
  return <div className="py-16 text-center text-sm text-muted-foreground">Reading {what}…</div>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">{children}</div>;
}
