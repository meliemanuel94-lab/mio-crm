import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mic, MicOff, Plus, StickyNote, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiDelete, apiPost, errorMessage } from "@/lib/api";
import { fmtDateTime, useMe } from "@/lib/queries";
import { useDictation } from "@/lib/speech";
import type { Member, Offer, OfferNote, OfferNoteIn } from "@/lib/types";
import { cn } from "@/lib/utils";

const VISIBLE = 2;

function canDeleteNote(me: Member | undefined, n: OfferNote): boolean {
  if (!me) return false;
  if (me.is_admin || n.author_id === me.user_id) return true;
  return n.author_id === null && me.can_manage_offers;
}

function NoteComposer({ offer, onDone }: { offer: Offer; onDone: () => void }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const dictation = useDictation(
    (chunk) => chunk && setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${chunk}` : chunk.charAt(0).toUpperCase() + chunk.slice(1))),
    (msg) => toast.error(msg),
  );
  const save = useMutation({
    mutationFn: (body: OfferNoteIn) => apiPost<Offer>(`/offers/${offer.id}/notes`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["offers", offer.client_id] });
      qc.invalidateQueries({ queryKey: ["expiring"] });
      toast.success("Nota aggiunta all'offerta");
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const submit = () => {
    if (dictation.listening) dictation.stop();
    if (!text.trim()) return toast.error("La nota è vuota");
    save.mutate({ text: text.trim() });
  };
  return (
    <div className="space-y-2" data-testid="offer-note-composer">
      <Textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={2000}
        placeholder="Scrivi o detta una nota su questa offerta…" className="min-h-20 bg-white text-base" data-testid="offer-note-input" />
      {dictation.interim && <p className="text-xs italic text-red-700">{dictation.interim}</p>}
      <div className="flex items-center gap-2">
        {dictation.supported && (
          <Button type="button" variant="outline" size="icon-lg" aria-label={dictation.listening ? "Ferma dettatura" : "Detta la nota"}
            onClick={() => (dictation.listening ? dictation.stop() : dictation.start())} data-testid="offer-note-mic-button"
            className={cn("size-11 bg-white", dictation.listening && "border-red-300 bg-red-50 text-red-600")}>
            {dictation.listening ? <MicOff className="size-5" /> : <Mic className="size-5" />}
          </Button>
        )}
        <Button type="button" variant="ghost" className="ml-auto h-11" onClick={onDone} data-testid="offer-note-cancel-button">Annulla</Button>
        <Button type="button" className="h-11 px-5" disabled={save.isPending} onClick={submit} data-testid="offer-note-save-button">
          {save.isPending ? "Salvataggio…" : "Salva nota"}
        </Button>
      </div>
    </div>
  );
}

// Running log of notes on a single offer; anyone allowed to write notes can add one at any time.
export default function OfferNotes({ offer }: { offer: Offer }) {
  const qc = useQueryClient();
  const me = useMe().data;
  const [composing, setComposing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const del = useMutation({
    mutationFn: (noteId: string) => apiDelete<Offer>(`/offers/${offer.id}/notes/${noteId}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["offers", offer.client_id] }); toast.success("Nota eliminata"); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const notes = [...offer.notes].reverse(); // newest first
  const shown = showAll ? notes : notes.slice(0, VISIBLE);
  const canWrite = !!me?.can_write_notes;
  if (notes.length === 0 && !canWrite) return null;

  return (
    <div className="mt-3 rounded-xl bg-amber-50/70 p-3" data-testid="offer-notes">
      <div className="flex items-center gap-2">
        <StickyNote className="size-4 text-amber-600" />
        <span className="text-xs font-semibold uppercase tracking-[0.1em] text-amber-900">Note offerta</span>
        <span className="font-mono text-xs text-amber-800/70" data-testid="offer-notes-count">{notes.length}</span>
        {canWrite && !composing && (
          <Button variant="ghost" className="ml-auto h-9 gap-1 px-2 text-sm text-primary hover:bg-white" onClick={() => setComposing(true)}
            data-testid="offer-add-note-button">
            <Plus className="size-4" /> Aggiungi nota
          </Button>
        )}
      </div>
      {composing && <div className="mt-2"><NoteComposer offer={offer} onDone={() => setComposing(false)} /></div>}
      {shown.length > 0 && (
        <ul className="mt-2 space-y-2">
          {shown.map((n) => (
            <li key={n.id} className="rounded-lg bg-white/80 px-3 py-2 text-sm" data-testid="offer-note-item">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold">{n.author_name || "—"}</span>
                <span className="font-mono text-[11px] text-muted-foreground">{fmtDateTime(n.created_at)}</span>
                {canDeleteNote(me, n) && (
                  <button type="button" aria-label="Elimina nota" data-testid="offer-note-delete-button" disabled={del.isPending}
                    onClick={() => window.confirm("Eliminare questa nota?") && del.mutate(n.id)}
                    className="ml-auto flex size-8 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-red-50 hover:text-red-600">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap leading-relaxed" data-testid="offer-note-text">{n.text}</p>
            </li>
          ))}
        </ul>
      )}
      {notes.length > VISIBLE && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-2 text-xs font-semibold text-primary" data-testid="offer-notes-toggle">
          {showAll ? "Mostra meno" : `Mostra tutte (${notes.length})`}
        </button>
      )}
    </div>
  );
}
