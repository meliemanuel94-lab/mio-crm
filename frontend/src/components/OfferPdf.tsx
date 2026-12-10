import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Paperclip, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiDelete, apiUpload, errorMessage } from "@/lib/api";
import { fmtSize, openOfferPdf, useSettings } from "@/lib/queries";
import type { Offer } from "@/lib/types";

function useOfferInvalidate(offer: Offer) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["offers", offer.client_id] });
    qc.invalidateQueries({ queryKey: ["expiring"] });
  };
}

// Attach, replace or remove the PDF straight from the offer card.
export default function OfferPdf({ offer, canManage }: { offer: Offer; canManage?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const invalidate = useOfferInvalidate(offer);
  const maxMb = useSettings().data?.max_pdf_mb ?? 20;

  const upload = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiUpload<Offer>(`/offers/${offer.id}/file`, fd);
    },
    onSuccess: () => { invalidate(); toast.success(offer.file_name ? "PDF sostituito" : "PDF allegato"); },
    onError: (e) => toast.error(errorMessage(e, "Caricamento non riuscito")),
  });
  const remove = useMutation({
    mutationFn: () => apiDelete<Offer>(`/offers/${offer.id}/file`),
    onSuccess: () => { invalidate(); toast.success("PDF rimosso"); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!(f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"))) return toast.error("Seleziona un file PDF");
    if (f.size > maxMb * 1024 * 1024) return toast.error(`Il PDF supera il limite di ${maxMb} MB`);
    upload.mutate(f);
  };

  const input = (
    <input ref={inputRef} type="file" accept="application/pdf,.pdf" className="sr-only" data-testid="offer-card-pdf-input"
      onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
  );

  if (!offer.file_name) {
    if (!canManage) return <span className="flex-1 text-sm text-muted-foreground">Nessun PDF allegato</span>;
    return (
      <>
        {input}
        <Button variant="outline" disabled={upload.isPending} onClick={() => inputRef.current?.click()}
          className="h-11 min-w-0 flex-1 justify-start gap-2 border-dashed" data-testid="offer-attach-pdf-button">
          <Paperclip className="size-5 shrink-0 text-primary" />
          {upload.isPending ? "Caricamento…" : "Allega PDF"}
        </Button>
      </>
    );
  }

  return (
    <>
      {input}
      <Button variant="outline" className="h-11 min-w-0 flex-1 justify-start gap-2" onClick={() => openOfferPdf(offer.id)} data-testid="offer-open-pdf-button">
        <FileText className="size-5 shrink-0 text-red-600" />
        <span className="truncate">{upload.isPending ? "Caricamento…" : offer.file_name}</span>
        <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">{fmtSize(offer.file_size)}</span>
      </Button>
      {canManage && (
        <>
          <Button variant="ghost" size="icon-lg" className="size-11" disabled={upload.isPending} onClick={() => inputRef.current?.click()}
            aria-label="Sostituisci PDF" title="Sostituisci PDF" data-testid="offer-replace-pdf-button">
            <RefreshCw className="size-5" />
          </Button>
          <Button variant="ghost" size="icon-lg" className="size-11 text-slate-500 hover:bg-red-50 hover:text-red-600" disabled={remove.isPending}
            onClick={() => window.confirm("Rimuovere il PDF da questa offerta?") && remove.mutate()}
            aria-label="Rimuovi PDF" title="Rimuovi PDF" data-testid="offer-remove-pdf-button">
            <X className="size-5" />
          </Button>
        </>
      )}
    </>
  );
}
