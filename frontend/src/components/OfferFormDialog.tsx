import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiPatch, apiUpload, errorMessage } from "@/lib/api";
import { fmtSize, parseAmount, todayLocal, useSettings } from "@/lib/queries";
import { DEALS } from "@/lib/deal";
import type { DealStatus, Offer, OfferUpdate } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  offer?: Offer;
}

const labelCls = "text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground";

function OfferForm({ clientId, offer, onDone }: { clientId: string; offer?: Offer; onDone: () => void }) {
  const qc = useQueryClient();
  const settings = useSettings();
  const maxMb = settings.data?.max_pdf_mb ?? 20;
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(offer?.name ?? "");
  const [issue, setIssue] = useState(offer?.issue_date ?? todayLocal());
  const [expiry, setExpiry] = useState(offer?.expiry_date ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [amount, setAmount] = useState(offer?.amount != null ? String(offer.amount).replace(".", ",") : "");
  const [note, setNote] = useState("");
  const [deal, setDeal] = useState<DealStatus>(offer?.deal_status ?? "sent");

  const save = useMutation({
    mutationFn: () => {
      if (offer) {
        const body: OfferUpdate = { name, issue_date: issue, expiry_date: expiry, deal_status: deal };
        const n = parseAmount(amount);
        if (n != null) body.amount = n;
        return apiPatch<Offer>(`/offers/${offer.id}`, body);
      }
      const fd = new FormData();
      fd.append("name", name);
      fd.append("issue_date", issue);
      fd.append("expiry_date", expiry);
      fd.append("deal_status", deal);
      fd.append("note", note);
      fd.append("amount", String(parseAmount(amount) ?? ""));
      if (file) fd.append("file", file);
      return apiUpload<Offer>(`/clients/${clientId}/offers`, fd);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["offers", clientId] });
      qc.invalidateQueries({ queryKey: ["expiring"] });
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["client", clientId] });
      toast.success(offer ? "Offerta aggiornata" : "Offerta salvata");
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    if (!(f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"))) {
      toast.error("Seleziona un file PDF");
      return;
    }
    if (f.size > maxMb * 1024 * 1024) {
      toast.error(`Il PDF supera il limite di ${maxMb} MB`);
      return;
    }
    setFile(f);
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return toast.error("Inserisci il nome dell'offerta");
        if (!issue || !expiry) return toast.error("Imposta data di emissione e di scadenza");
        if (expiry < issue) return toast.error("La scadenza deve essere successiva all'emissione");
        if (Number.isNaN(parseAmount(amount)))
          return toast.error("Importo non valido (es. 12.500,00)");
        save.mutate();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="offer-name" className={labelCls}>Nome offerta *</Label>
        <Input id="offer-name" data-testid="offer-form-name-input" className="h-12 text-base" placeholder="Es. Preventivo impianto 2025"
          value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="offer-amount" className={labelCls}>Importo (€)</Label>
        <div className="relative">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-muted-foreground">€</span>
          <Input id="offer-amount" inputMode="decimal" data-testid="offer-form-amount-input" className="h-12 pl-9 font-mono text-base"
            placeholder="12.500,00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="offer-issue" className={labelCls}>Emissione *</Label>
          <Input id="offer-issue" type="date" data-testid="offer-form-issue-date-input" className="h-12 text-base"
            value={issue} onChange={(e) => setIssue(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="offer-expiry" className={labelCls}>Scadenza *</Label>
          <Input id="offer-expiry" type="date" data-testid="offer-form-expiry-date-input" className="h-12 text-base"
            value={expiry} min={issue} onChange={(e) => setExpiry(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <span className={labelCls}>Stato trattativa</span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
          {DEALS.map((d) => (
            <button key={d.value} type="button" role="radio" aria-checked={deal === d.value} onClick={() => setDeal(d.value)}
              data-testid={`offer-form-deal-${d.value}`}
              className={cn("flex h-11 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors duration-150",
                deal === d.value ? "border-primary bg-accent text-accent-foreground" : "hover:bg-muted")}>
              <span className={cn("size-2 rounded-full", d.dot)} />{d.label}
            </button>
          ))}
        </div>
      </div>
      {!offer && <div className="space-y-1.5">
        <Label htmlFor="offer-note" className={labelCls}>Nota sull'offerta (facoltativa)</Label>
        <Textarea id="offer-note" data-testid="offer-form-note-input" className="min-h-24 text-base" maxLength={2000}
          placeholder="Es. sconto concordato, condizioni di pagamento, cosa ha chiesto il cliente…"
          value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="text-xs text-muted-foreground">Potrai aggiungere altre note in qualsiasi momento dalla scheda dell'offerta.</p>
      </div>}
      {!offer && (
        <div className="space-y-1.5">
          <span className={labelCls}>Documento PDF</span>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" className="sr-only" data-testid="offer-pdf-upload-input"
            onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
          {file ? (
            <div className="flex items-center gap-3 rounded-xl border bg-muted/50 p-3" data-testid="offer-selected-file">
              <span className="flex size-11 items-center justify-center rounded-lg bg-red-50 text-red-600"><FileText className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{file.name}</p>
                <p className="font-mono text-xs text-muted-foreground">{fmtSize(file.size)}</p>
              </div>
              <Button type="button" variant="ghost" size="icon-lg" onClick={() => setFile(null)} data-testid="offer-remove-file-button" aria-label="Rimuovi file">
                <X className="size-5" />
              </Button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="offer-pick-file-button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files?.[0]); }}
              className="flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-muted/40 px-4 py-6 text-center transition-colors duration-150 hover:border-primary hover:bg-accent/50"
            >
              <Paperclip className="size-6 text-primary" />
              <span className="text-sm font-semibold">Allega PDF dal telefono o dal PC</span>
              <span className="text-xs text-muted-foreground">Tocca per scegliere da File/Galleria · max {maxMb} MB</span>
            </button>
          )}
        </div>
      )}
      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" className="h-12" onClick={onDone} data-testid="offer-form-cancel-button">Annulla</Button>
        <Button type="submit" className="h-12 px-6" disabled={save.isPending} data-testid="offer-form-submit-button">
          {save.isPending ? (file ? "Caricamento…" : "Salvataggio…") : offer ? "Salva modifiche" : "Salva offerta"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function OfferFormDialog({ open, onOpenChange, clientId, offer }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="offer-form-dialog" className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl">{offer ? "Modifica offerta" : "Nuova offerta"}</DialogTitle>
          <DialogDescription>Imposta la scadenza: riceverai un avviso visivo quando si avvicina.</DialogDescription>
        </DialogHeader>
        {open && <OfferForm clientId={clientId} offer={offer} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
