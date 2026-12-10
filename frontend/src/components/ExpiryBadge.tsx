import { AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import type { OfferStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

function badgeLabel(status: OfferStatus, daysLeft: number): string {
  if (status === "expired") return daysLeft < 0 ? `Scaduta da ${-daysLeft} gg` : "Scaduta";
  if (status === "expiring") return daysLeft === 0 ? "Scade oggi" : `In scadenza · ${daysLeft} gg`;
  return `Attiva · ${daysLeft} gg`;
}

const ICONS = { expired: AlertTriangle, expiring: Clock, active: CheckCircle2 } as const;

export default function ExpiryBadge({ status, daysLeft }: { status: OfferStatus; daysLeft: number }) {
  if (status === "closed") return null; // won/lost deals: no expiry warnings
  const label = badgeLabel(status, daysLeft);
  const Icon = ICONS[status];
  return (
    <span
      data-testid="offer-expiry-badge"
      data-status={status}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold",
        status === "expired" && "bg-red-100 text-red-800",
        status === "expiring" && "bg-amber-100 text-amber-800",
        status === "active" && "bg-emerald-100 text-emerald-800",
      )}
    >
      <Icon className="size-3.5" />
      {label}
    </span>
  );
}
