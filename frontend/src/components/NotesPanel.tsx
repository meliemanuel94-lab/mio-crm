import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mic, MicOff, NotebookPen, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import ConfirmDialog from "@/components/ConfirmDialog";
import SummaryCard from "@/components/SummaryCard";
import { apiDelete, apiPost, errorMessage } from "@/lib/api";
import { fmtDateTime, initials, useNotes } from "@/lib/queries";
import { useDictation } from "@/lib/speech";
import type { Member, Note, NoteIn } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function NotesPanel({ clientId, me }: { clientId: string; me: Member | undefined }) {
  const qc = useQueryClient();
  const notes = useNotes(clientId);
  const [text, setText] = useState("");
  const [viaVoice, setViaVoice] = useState(false);
  const [toDelete, setToDelete] = useState<Note | null>(null);
  const canWrite = !!me?.can_write_notes;

  const dictation = useDictation(
    (chunk) => {
      if (!chunk) return;
      setViaVoice(true);
      setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${chunk}` : chunk.charAt(0).toUpperCase() + chunk.slice(1)));
    },
    (msg) => toast.error(msg),
  );

  const save = useMutation({
    mutationFn: (body: NoteIn) => apiPost<Note>(`/clients/${clientId}/notes`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notes", clientId] });
      setText("");
      setViaVoice(false);
      toast.success("Nota salvata");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const del = useMutation({
    mutationFn: (id: string) => apiDelete(`/notes/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notes", clientId] });
      toast.success("Nota eliminata");
      setToDelete(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = () => {
    if (dictation.listening) dictation.stop();
    if (!text.trim()) return toast.error("La nota è vuota");
    save.mutate({ text: text.trim(), via_voice: viaVoice });
  };

  const list = notes.data ?? [];

  return (
    <section className="space-y-5" data-testid="notes-panel">
      <SummaryCard clientId={clientId} notesCount={list.length} />
      {canWrite && (
        <div className="rounded-2xl border bg-card p-4 sm:p-5">
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <div className="relative order-first shrink-0">
              {dictation.listening && (
                <>
                  <span className="absolute inset-0 animate-mic-ring rounded-full bg-red-500" />
                  <span className="absolute inset-0 animate-mic-ring rounded-full bg-red-500 [animation-delay:0.6s]" />
                </>
              )}
              <button
                type="button"
                data-testid="start-voice-dictation-button"
                data-listening={dictation.listening}
                disabled={!dictation.supported}
                onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
                aria-label={dictation.listening ? "Ferma dettatura" : "Avvia dettatura vocale"}
                className={cn(
                  "relative flex size-20 items-center justify-center rounded-full text-white shadow-lg transition-[transform,background-color] duration-150 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none",
                  dictation.listening ? "bg-red-500 hover:bg-red-600" : "bg-primary hover:bg-sky-700",
                )}
              >
                {dictation.listening ? <MicOff className="size-8" /> : <Mic className="size-8" />}
              </button>
            </div>
            <div className="w-full min-w-0 flex-1 space-y-2">
              <p className="text-center text-sm font-semibold sm:text-left" aria-live="polite" data-testid="dictation-status">
                {!dictation.supported
                  ? "Dettatura non supportata da questo browser: scrivi la nota."
                  : dictation.listening
                    ? "Sto ascoltando… parla pure, tocca di nuovo per fermare"
                    : "Tocca il microfono per dettare una nota"}
              </p>
              <Textarea
                data-testid="note-text-input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Scrivi o detta un appunto sul cliente…"
                className="min-h-28 text-base"
              />
              {dictation.interim && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-sm italic text-red-800" data-testid="dictation-interim">
                  {dictation.interim}
                </p>
              )}
              <div className="flex justify-end">
                <Button className="h-12 gap-2 px-6" onClick={submit} disabled={save.isPending} data-testid="save-note-button">
                  <Send className="size-5" /> {save.isPending ? "Salvataggio…" : "Salva nota"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {notes.isPending ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted" />)}</div>
      ) : list.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center" data-testid="notes-empty-state">
          <NotebookPen className="mx-auto size-10 text-slate-300" />
          <p className="mt-3 font-semibold">{notes.isError ? "Note non disponibili" : "Nessuna nota ancora"}</p>
          <p className="mt-1 text-sm text-muted-foreground">Le note del team appariranno qui in ordine cronologico.</p>
        </div>
      ) : (
        <ol className="relative space-y-3 border-l-2 border-slate-200 pl-5 sm:pl-6" data-testid="notes-timeline">
          {list.map((n) => {
            const canDelete = !!me && (me.is_admin || me.user_id === n.author_id);
            return (
              <li key={n.id} className="relative animate-fade-up" data-testid="note-item">
                <span className="absolute -left-[31px] top-4 flex size-6 items-center justify-center rounded-full border-2 border-white bg-sky-100 text-[10px] font-bold text-sky-800 sm:-left-[35px]">
                  {initials(n.author_name)}
                </span>
                <div className="rounded-2xl border bg-card p-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-bold" data-testid="note-author">{n.author_name}</span>
                    <span className="font-mono text-xs text-muted-foreground" data-testid="note-timestamp">{fmtDateTime(n.created_at)}</span>
                    {n.via_voice && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                        <Mic className="size-3" /> Dettata
                      </span>
                    )}
                    {canDelete && (
                      <Button variant="ghost" size="icon" className="ml-auto size-9 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        onClick={() => setToDelete(n)} aria-label="Elimina nota" data-testid="note-delete-button">
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed" data-testid="note-text">{n.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Eliminare la nota?"
        description="La nota verrà rimossa per tutto il team."
        pending={del.isPending}
        onConfirm={() => toDelete && del.mutate(toDelete.id)}
      />
    </section>
  );
}
