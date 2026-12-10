import { NavLink, Outlet } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { CalendarClock, Hourglass, Users, Building2, TrendingUp } from "lucide-react";
import { useExpiring, useMe } from "@/lib/queries";
import { useRealtime, type SyncState } from "@/lib/realtime";
import { cn } from "@/lib/utils";

const SYNC_LABEL: Record<SyncState, string> = {
  live: "In tempo reale",
  connecting: "Connessione…",
  offline: "Non in linea",
};

function SyncPill({ state, online }: { state: SyncState; online: number }) {
  return (
    <span
      data-testid="sync-status-indicator"
      data-state={state}
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold",
        state === "live" && "border-emerald-200 bg-emerald-50 text-emerald-700",
        state === "connecting" && "border-sky-200 bg-sky-50 text-sky-700",
        state === "offline" && "border-amber-200 bg-amber-50 text-amber-800",
      )}
    >
      <span className="relative flex size-2">
        {state !== "offline" && (
          <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60",
            state === "live" ? "bg-emerald-500" : "bg-sky-500")} />
        )}
        <span className={cn("relative inline-flex size-2 rounded-full",
          state === "live" ? "bg-emerald-500" : state === "connecting" ? "bg-sky-500" : "bg-amber-500")} />
      </span>
      {SYNC_LABEL[state]}
      {state === "live" && online > 1 && <span className="hidden font-mono text-[11px] opacity-70 lg:inline">· {online} online</span>}
    </span>
  );
}

export default function AppShell() {
  const me = useMe();
  const member = me.data;
  const active = !!member?.is_active;
  const { state, online } = useRealtime(active);
  const expiring = useExpiring(active);
  const alertCount = expiring.data?.length ?? 0;

  const nav = [
    { to: "/", label: "Clienti", icon: Building2, testid: "nav-clients-link", end: true, badge: 0 },
    { to: "/scadenze", label: "Scadenze", icon: CalendarClock, testid: "expiring-offers-nav-link", end: false, badge: alertCount },
    { to: "/andamento", label: "Andamento", icon: TrendingUp, testid: "nav-stats-link", end: false, badge: 0 },
    ...(member?.is_admin ? [{ to: "/team", label: "Team", icon: Users, testid: "nav-team-link", end: false, badge: 0 }] : []),
  ];

  return (
    <div className="min-h-svh lg:pl-[260px]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col border-r bg-sidebar lg:flex">
        <div className="flex h-16 items-center gap-3 px-6">
          <img src="/icon-192.png" alt="" className="size-9 rounded-lg" />
          <span className="text-base font-bold tracking-tight">FollowMe</span>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-4">
          {nav.map(({ to, label, icon: Icon, testid, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              data-testid={`sidebar-${testid}`}
              className={({ isActive }) =>
                cn(
                  "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-semibold transition-colors duration-150",
                  isActive ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )
              }
            >
              <Icon className="size-5" />
              <span className="flex-1">{label}</span>
              {badge > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-xs font-medium text-amber-800">{badge}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-3 border-t p-4">
          <SyncPill state={active ? state : "connecting"} online={online} />
          <div className="flex items-center gap-3">
            <UserButton />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold" data-testid="current-user-name">{member?.name ?? "…"}</p>
              <p className="text-xs text-muted-foreground" data-testid="current-user-role">
                {member ? (member.is_admin ? "Amministratore" : "Collaboratore") : ""}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="pt-safe sticky top-0 z-30 border-b bg-background/85 backdrop-blur-xl lg:hidden">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <img src="/icon-192.png" alt="" className="size-8 rounded-lg" />
            <span className="font-bold tracking-tight">FollowMe</span>
          </div>
          <div className="flex items-center gap-3">
            <SyncPill state={active ? state : "connecting"} online={online} />
            <UserButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
        {member && !member.is_active ? (
          <div data-testid="pending-approval-card" className="mx-auto mt-10 max-w-md rounded-2xl border bg-card p-8 text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-amber-100">
              <Hourglass className="size-7 text-amber-700" />
            </span>
            <h1 className="mt-5 text-xl font-bold tracking-tight">Account in attesa di approvazione</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Ciao {member.name}, il tuo account ({member.email}) è stato creato. Un amministratore deve attivare il tuo
              accesso: la pagina si aggiornerà automaticamente.
            </p>
          </div>
        ) : (
          <Outlet />
        )}
      </main>

      {/* Mobile bottom dock */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/90 backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-md items-stretch justify-around">
          {nav.map(({ to, label, icon: Icon, testid, end, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              data-testid={`dock-${testid}`}
              className={({ isActive }) =>
                cn(
                  "relative flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors duration-150",
                  isActive ? "text-primary" : "text-slate-500",
                )
              }
            >
              <Icon className="size-6" />
              {label}
              {badge > 0 && (
                <span className="absolute right-[calc(50%-22px)] top-2 min-w-5 rounded-full bg-amber-500 px-1 font-mono text-[10px] leading-5 text-white">
                  {badge}
                </span>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
