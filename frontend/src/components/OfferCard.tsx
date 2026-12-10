import { Link } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Check, ChevronDown, Pencil, Trash2 } from "lucide-react";
import OfferNotes from "@/components/OfferNotes";
import OfferPdf from "@/components/OfferPdf";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import ExpiryBadge from "@/components/ExpiryBadge";
import { apiPatch, errorMessage } from "@/lib/api";
import { DEALS, dealMeta } from "@/lib/deal";
import { fmtDate, fmtEuro } from "@/lib/queries";
import type { DealStatus, Offer, OfferUpdate } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  offer: Offer;
  showClient?: boolean;
  canManage?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}

function DealChip({ offer, canManage }: { offer: Offer; canManage?: boolean }) {
  const qc = useQueryClient();
  const meta = dealMeta(offer.deal_status);
  const change = useMutation({
    mutationFn: (deal_status: DealStatus) => apiPatch<Offer>(`/offers/${offer.id}`, { deal_status } satisfies OfferUpdate),
    onSuccess: (o) => {
      qc.invalidateQueries({ queryKey: ["offers", offer.client_id] });
      qc.invalidateQueries({ queryKey: ["expiring"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      toast.success(`Trattativa: ${dealMeta(o.deal_status).label}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const chip = cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold", meta.cls);
  if (!canManage)
    return (
      <span className={chip} data-testid="offer-deal-status" data-status={offer.deal_status}>
        <span className={cn("size-2 rounded-full", meta.dot)} />{meta.label}
      </span>
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(chip, "transition-opacity duration-150 hover:opacity-80")} data-testid="offer-deal-status"
        data-status={offer.deal_status} disabled={change.isPending} aria-label="Cambia stato trattativa">
        <span className={cn("size-2 rounded-full", meta.dot)} />{meta.label}<ChevronDown className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {DEALS.map((d) => (
          <DropdownMenuItem key={d.value} className="h-11 gap-2" onClick={() => d.value !== offer.deal_status && change.mutate(d.value)}
            data-testid={`offer-deal-option-${d.value}`}>
            <span className={cn("size-2.5 rounded-full", d.dot)} />
            <span className="flex-1">{d.label}</span>
            {d.value === offer.deal_status && <Check className="size-4" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function OfferCard({ offer, showClient, canManage, onEdit, onDelete }: Props) {
  const closed = offer.status === "closed";
  return (
    <article
      data-testid="offer-card-item"
      data-deal={offer.deal_status}
      className={cn(
        "animate-fade-up min-w-0 rounded-2xl border bg-card p-4 transition-shadow duration-150 hover:shadow-sm sm:p-5",
        offer.status === "expired" && "border-l-4 border-l-red-500",
        offer.status === "expiring" && "border-l-4 border-l-amber-500",
        offer.deal_status === "won" && "border-l-4 border-l-emerald-500",
        offer.deal_status === "lost" && "border-l-4 border-l-rose-300 bg-slate-50/60",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {showClient && offer.client_name && (
            <Link to={`/clienti/${offer.client_id}`} data-testid="offer-client-link"
              className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-primary hover:underline">
              <Building2 className="size-3.5" />{offer.client_name}
            </Link>
          )}
          <h3 className={cn("truncate text-base font-bold tracking-tight", offer.deal_status === "lost" && "text-muted-foreground")}
            data-testid="offer-name">{offer.name}</h3>
        </div>
        <ExpiryBadge status={offer.status} daysLeft={offer.days_left} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <DealChip offer={offer} canManage={canManage} />
        {offer.amount != null && (
          <span className="font-mono text-base font-medium" data-testid="offer-amount">{fmtEuro(offer.amount)}</span>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Emissione</dt>
          <dd className="font-mono font-medium" data-testid="offer-issue-date">{fmtDate(offer.issue_date)}</dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Scadenza</dt>
          <dd className={cn("font-mono font-medium", closed && "text-muted-foreground")} data-testid="offer-expiry-date">
            {fmtDate(offer.expiry_date)}
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex items-center gap-2">
        <OfferPdf offer={offer} canManage={canManage} />
      </div>
      <OfferNotes offer={offer} />
      <div className="mt-3 flex items-center gap-2 border-t pt-2">
        <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">Inserita da {offer.created_by_name || "—"}</p>
        {canManage && (
          <>
            <Button variant="ghost" className="h-10 gap-1.5 px-3 text-sm" onClick={onEdit} aria-label="Modifica offerta" data-testid="offer-edit-button">
              <Pencil className="size-4" /> Modifica
            </Button>
            <Button variant="ghost" size="icon-lg" className="size-10 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={onDelete}
              aria-label="Elimina offerta" data-testid="offer-delete-button">
              <Trash2 className="size-5" />
            </Button>
          </>
        )}
      </div>
    </article>
  );
}
