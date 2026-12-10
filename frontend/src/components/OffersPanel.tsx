import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FilePlus2, FileStack } from "lucide-react";
import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ConfirmDialog";
import OfferCard from "@/components/OfferCard";
import OfferFormDialog from "@/components/OfferFormDialog";
import { apiDelete, errorMessage } from "@/lib/api";
import { useOffers } from "@/lib/queries";
import { isOpenDeal } from "@/lib/deal";
import type { Offer } from "@/lib/types";
import { cn } from "@/lib/utils";

type Filter = "all" | "open" | "won" | "lost";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Tutte" },
  { value: "open", label: "Aperte" },
  { value: "won", label: "Vinte" },
  { value: "lost", label: "Perse" },
];

export default function OffersPanel({ clientId, canManage }: { clientId: string; canManage: boolean }) {
  const qc = useQueryClient();
  const offers = useOffers(clientId);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Offer | undefined>();
  const [toDelete, setToDelete] = useState<Offer | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const del = useMutation({
    mutationFn: (id: string) => apiDelete(`/offers/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["offers", clientId] });
      qc.invalidateQueries({ queryKey: ["expiring"] });
      toast.success("Offerta eliminata");
      setToDelete(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const all = offers.data ?? [];
  const count = (f: Filter) =>
    f === "all" ? all.length : f === "open" ? all.filter((o) => isOpenDeal(o.deal_status)).length : all.filter((o) => o.deal_status === f).length;
  const list = all.filter((o) => filter === "all" || (filter === "open" ? isOpenDeal(o.deal_status) : o.deal_status === filter));
  const alerts = all.filter((o) => o.status === "expiring" || o.status === "expired").length;

  return (
    <section className="space-y-4" data-testid="offers-panel">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" data-testid="offers-summary">
          {count("open")} apert{count("open") === 1 ? "a" : "e"} su {all.length}
          {alerts > 0 && <span className="font-semibold text-amber-700"> · {alerts} da attenzionare</span>}
        </p>
        {canManage && (
          <Button className="h-11 gap-2 px-4" onClick={() => { setEditing(undefined); setFormOpen(true); }} data-testid="add-offer-button">
            <FilePlus2 className="size-5" /> Nuova offerta
          </Button>
        )}
      </div>

      {all.length > 0 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" data-testid="offers-filter">
          {FILTERS.map((f) => (
            <button key={f.value} type="button" role="tab" aria-selected={filter === f.value} onClick={() => setFilter(f.value)}
              data-testid={`offers-filter-${f.value}`}
              className={cn("h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors duration-150",
                filter === f.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
              {f.label} <span className="ml-1 font-mono text-xs opacity-75">{count(f.value)}</span>
            </button>
          ))}
        </div>
      )}

      {offers.isPending ? (
        <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted" />)}</div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center" data-testid="offers-empty-state">
          <FileStack className="mx-auto size-10 text-slate-300" />
          <p className="mt-3 font-semibold">{offers.isError ? "Offerte non disponibili" : all.length ? "Nessuna offerta in questo filtro" : "Nessuna offerta inviata"}</p>
          <p className="mt-1 text-sm text-muted-foreground">Aggiungi il primo preventivo con il PDF allegato.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((o) => (
            <OfferCard key={o.id} offer={o} canManage={canManage}
              onEdit={() => { setEditing(o); setFormOpen(true); }} onDelete={() => setToDelete(o)} />
          ))}
        </div>
      )}

      <OfferFormDialog open={formOpen} onOpenChange={setFormOpen} clientId={clientId} offer={editing} />
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Eliminare l'offerta?"
        description={`"${toDelete?.name ?? ""}" verrà rimossa per tutto il team.`}
        pending={del.isPending}
        onConfirm={() => toDelete && del.mutate(toDelete.id)}
      />
    </section>
  );
}
