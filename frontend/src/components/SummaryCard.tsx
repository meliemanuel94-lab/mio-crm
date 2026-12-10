import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiGet, apiStream, errorMessage } from "@/lib/api";
import { fmtDateTime } from "@/lib/queries";
import type { ClientSummary } from "@/lib/types";

function SummaryText({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <ul className="space-y-1.5" data-testid="ai-summary-text">
      {lines.map((l, i) => (
        <li key={`${i}-${l.slice(0, 24)}`} className="flex gap-2 text-[15px] leading-relaxed">
          {l.startsWith("-") || l.startsWith("•") ? (
            <>
              <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-sky-400" />
              <span>{l.replace(/^[-•]\s*/, "").replace(/\*\*/g, "")}</span>
            </>
          ) : (
            <span>{l.replace(/\*\*/g, "")}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function metaText(busy: boolean, saved: ClientSummary | null | undefined, stale: boolean): string {
  if (busy) return "Sto leggendo le note…";
  if (!saved) return "Prima di chiamare, leggi in pochi secondi cosa è successo.";
  const base = `${fmtDateTime(saved.created_at)} · ${saved.created_by_name} · ${saved.notes_count} note`;
  return stale ? `${base} · ci sono note nuove` : base;
}

function buttonLabel(busy: boolean, hasSaved: boolean): string {
  if (busy) return "Riassumo…";
  return hasSaved ? "Aggiorna" : "Riassumi note";
}

function SummaryBody({ streaming, saved }: { streaming: string | null; saved: ClientSummary | null | undefined }) {
  if (streaming === null) return saved ? <SummaryText text={saved.text} /> : null;
  if (!streaming) return <div className="h-16 animate-pulse rounded-lg bg-white/10" />;
  return <SummaryText text={streaming} />;
}

export default function SummaryCard({ clientId, notesCount }: { clientId: string; notesCount: number }) {
  const qc = useQueryClient();
  const summary = useQuery({
    queryKey: ["summary", clientId],
    queryFn: () => apiGet<ClientSummary | null>(`/clients/${clientId}/summary`),
  });
  const [streaming, setStreaming] = useState<string | null>(null);
  const saved = summary.data;
  const stale = !!saved && saved.notes_count !== notesCount;

  const generate = async () => {
    setStreaming("");
    let failed: string | null = null;
    try {
      await apiStream(`/clients/${clientId}/summary`, (ev) => {
        if (typeof ev.delta === "string") setStreaming((t) => (t ?? "") + ev.delta);
        if (typeof ev.error === "string") failed = ev.error;
        if (ev.done && ev.summary) qc.setQueryData(["summary", clientId], ev.summary as ClientSummary);
      });
      if (failed) toast.error(failed);
    } catch (e) {
      toast.error(errorMessage(e, "Riassunto non disponibile"));
    } finally {
      setStreaming(null);
    }
  };

  if (notesCount === 0) return null;
  const busy = streaming !== null;

  return (
    <section className="rounded-2xl bg-slate-900 text-white shadow-lg shadow-slate-900/10 p-4 sm:p-5" data-testid="ai-summary-card">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-sky-500 text-white">
          <Sparkles className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">Riassunto AI</p>
          <p className="text-xs text-slate-400" data-testid="ai-summary-meta">
            {metaText(busy, saved, stale)}
          </p>
        </div>
        <Button onClick={generate} disabled={busy} className="h-11 gap-2 bg-white px-4 text-slate-900 hover:bg-sky-50" data-testid="generate-ai-summary-button">
          {saved ? <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} /> : <Sparkles className="size-4" />}
          {buttonLabel(busy, !!saved)}
        </Button>
      </div>
      {(busy || saved) && (
        <div className="mt-4 rounded-xl bg-white/5 p-4" aria-live="polite">
          <SummaryBody streaming={streaming} saved={saved} />
        </div>
      )}
    </section>
  );
}
