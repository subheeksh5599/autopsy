import { useEffect } from "react";
import { Activity, BarChart3, FileSearch, FolderOpen, LayoutDashboard, ArrowLeft } from "lucide-react";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Toaster } from "@/components/ui/toast";
import { href, useRoute } from "@/lib/router";
import { startPolling, useStore } from "@/lib/store";
import { OverviewPage } from "@/pages/Overview";
import { AutopsyPage } from "@/pages/Autopsy";
import { CasesPage } from "@/pages/Cases";
import { WatchPage } from "@/pages/Watch";
import { CensusPage } from "@/pages/Census";

const NAV = [
  { path: "/", label: "Overview", icon: LayoutDashboard },
  { path: "/autopsy", label: "Autopsy", icon: FileSearch },
  { path: "/cases", label: "Real cases", icon: FolderOpen },
  { path: "/watch", label: "Live watch", icon: Activity },
  { path: "/census", label: "Census", icon: BarChart3 },
];

function Status() {
  const health = useStore((s) => s.health);
  const offline = useStore((s) => s.offline);
  if (offline) return <span className="flex items-center gap-2 text-xs text-destructive"><span className="size-2 rounded-full bg-destructive" />Server not reachable: start it with npm start</span>;
  if (!health) return <span className="text-xs text-muted-foreground">Connecting…</span>;
  return (
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className={`size-2 rounded-full ${health.mode === "live" ? "bg-success live-dot" : health.mode === "keyless" ? "bg-warning live-dot" : "bg-muted-foreground"}`} />
      {health.mode === "live" ? "Live CoinMarketCap data" : health.mode === "keyless" ? "Live data, no API key (slower)" : "Recorded cases only"}
    </span>
  );
}

function AppSidebar({ active }: { active: string }) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<a href="/" aria-label="Autopsy home page" />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <svg viewBox="0 0 32 32" className="size-5" aria-hidden>
                  <path d="M5 19h6l3-9 4 14 3-8h6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="grid flex-1 text-left leading-tight">
                <span className="truncate text-base font-bold tracking-tight">Autopsy</span>
                <span className="truncate text-xs text-muted-foreground">who took your money</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((n) => (
                <SidebarMenuItem key={n.path}>
                  <SidebarMenuButton isActive={n.path === active} tooltip={n.label} render={<a href={href(n.path)} />}>
                    <n.icon />
                    <span>{n.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Back to site" render={<a href="/" />}>
              <ArrowLeft />
              <span>Back to site</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

export function App() {
  const route = useRoute();
  useEffect(() => startPolling(), []);
  const first = route.segments[0] ?? "";
  const active = NAV.find((n) => n.path === `/${first}`)?.path ?? "/";
  const title = NAV.find((n) => n.path === active)?.label ?? "Overview";
  const page =
    first === "autopsy" ? <AutopsyPage route={route} /> : first === "cases" ? <CasesPage route={route} /> : first === "watch" ? <WatchPage route={route} /> : first === "census" ? <CensusPage /> : <OverviewPage />;
  return (
    <Toaster>
      <SidebarProvider>
        <AppSidebar active={active} />
        <SidebarInset>
          <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mx-1 h-4" />
            <h1 className="text-sm font-semibold">{title}</h1>
            <div className="ml-auto">
              <Status />
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1280px] flex-1 p-4 md:p-6">{page}</main>
        </SidebarInset>
      </SidebarProvider>
    </Toaster>
  );
}
