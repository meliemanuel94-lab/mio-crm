import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BellRing, Check, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiDelete, apiPut, errorMessage } from "@/lib/api";
import { fmtDate, todayLocal } from "@/lib/queries";
import type { CallbackIn, Client } from "@/lib/types";
import { cn } from "@/lib/utils";

const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const PRESETS = [
  { label: "Domani", days: 1 },
  { label: "Tra 3 giorni", days: 3 },
  { label: "Tra 1 settimana", days: 7 },
  { label: "Tra 2 settimane", days: 14 },
];

function useInvalidate(clientId: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["client", clientId] });
    qc.invalidateQueries({ queryKey: ["clients"] });
    qc.invalidateQueries({ queryKey: ["callbacks"] });
  };
}

function CallbackForm({ client, onDone }: { client: Client; onDone: () => void }) {
  const invalidate = useInvalidate(client.id);
  const [date, setDate] = useState(client.callback_date ?? addDays(1));
  const [note, setNote] = useState(client.callback_note ?? "");
  const save = useMutation({
    mutationFn: (body: CallbackIn) => apiPut<Client>(`/clients/${client.id}/callback`, body),
    onSuccess: (c) => {
      invalidate();
      toast.success(`Richiamo impostato per il ${fmtDate(c.callback_date ?? date)}`);
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!date) return toast.error("Scegli una data"); save.mutate({ date, note }); }}>
      <div className="grid grid-cols-2 gap-2">
        {PRESETS.map((p) => {
          const v = addDays(p.days);
          return (
            <button key={p.days} type="button" onClick={() => setDate(v)} data-testid={`callback-preset-${p.days}`}
              className={cn("h-11 rounded-xl border text-sm font-semibold transition-colors duration-150",
                date === v ? "border-primary bg-accent text-accent-foreground" : "hover:bg-muted")}>
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="callback-date" className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">Richiamare il</Label>
        <Input id="callback-date" type="date" min={todayLocal()} className="h-12 text-base" value={date}
          onChange={(e) => setDate(e.target.value)} data-testid="callback-date-input" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="callback-note" className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">Promemoria (facoltativo)</Label>
        <Textarea id="callback-note" className="min-h-20 text-base" placeholder="Es. sentire se ha deciso sullo sconto" maxLength={500}
          value={note} onChange={(e) => setNote(e.target.value)} data-testid="callback-note-input" />
      </div>
      <p className="text-xs text-muted-foreground">Lo troverai nella tua email del mattino del giorno scelto (se l'hai attivata in Scadenze).</p>
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" className="h-12" onClick={onDone} data-testid="callback-cancel-button">Annulla</Button>
        <Button type="submit" className="h-12 px-6" disabled={save.isPending} data-testid="callback-save-button">
          {save.isPending ? "Salvataggio…" : "Salva richiamo"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function CallbackPanel({ client }: { client: Client }) {
  const [open, setOpen] = useState(false);
  const invalidate = useInvalidate(client.id);
  const done = useMutation({
    mutationFn: () => apiDelete<Client>(`/clients/${client.id}/callback`),
    onSuccess: () => { invalidate(); toast.success("Richiamo completato"); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const today = todayLocal();
  const d = client.callback_date;
  const tone = !d ? "" : d < today ? "late" : d === today ? "today" : "future";

  return (
    <>
      {d ? (
        <div data-testid="callback-banner" data-tone={tone}
          className={cn("mt-4 flex flex-wrap items-center gap-3 rounded-xl border p-3",
            tone === "late" && "border-red-200 bg-red-50", tone === "today" && "border-amber-200 bg-amber-50",
            tone === "future" && "border-sky-200 bg-sky-50")}>
          <BellRing className={cn("size-5 shrink-0", tone === "late" ? "text-red-600" : tone === "today" ? "text-amber-700" : "text-sky-700")} />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold" data-testid="callback-banner-date">
              {tone === "late" ? `Richiamo in ritardo · era il ${fmtDate(d)}` : tone === "today" ? "Da richiamare oggi" : `Richiamare il ${fmtDate(d)}`}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              impostato da {client.callback_by_name}{client.callback_note ? ` · ${client.callback_note}` : ""}
            </p>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button variant="outline" className="h-11 flex-1 bg-white sm:flex-none" onClick={() => setOpen(true)} data-testid="callback-edit-button">Modifica</Button>
            <Button className="h-11 flex-1 gap-1.5 sm:flex-none" disabled={done.isPending} onClick={() => done.mutate()} data-testid="callback-done-button">
              <Check className="size-4" /> Fatto
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" className="mt-4 h-12 w-full gap-2 sm:w-auto" onClick={() => setOpen(true)} data-testid="set-callback-button">
          <PhoneCall className="size-5" /> Imposta un richiamo
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-testid="callback-dialog" className="max-h-[92svh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl">Richiamare {client.company_name}</DialogTitle>
            <DialogDescription>Scegli quando ricontattare il cliente.</DialogDescription>
          </DialogHeader>
          {open && <CallbackForm client={client} onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
