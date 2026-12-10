import { Link } from "react-router-dom";
import { PhoneCall } from "lucide-react";
import { fmtDate, todayLocal, useMyCallbacks } from "@/lib/queries";
import { cn } from "@/lib/utils";

export default function MyCallbacks() {
  const calls = useMyCallbacks();
  const list = calls.data ?? [];
  const today = todayLocal();
  return (
    <section className="space-y-3" data-testid="my-callbacks">
      <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-[0.12em]">
        <PhoneCall className="size-4 text-primary" /> I tuoi richiami
        <span className="font-mono text-muted-foreground">{list.length}</span>
      </h2>
      {list.length === 0 ? (
        <p className="rounded-2xl border border-dashed bg-card px-4 py-5 text-sm text-muted-foreground" data-testid="my-callbacks-empty">
          Nessun richiamo programmato. Imposta un richiamo dalla scheda di un cliente.
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {list.map((c) => {
            const d = c.callback_date ?? "";
            const tone = d < today ? "late" : d === today ? "today" : "future";
            return (
              <li key={c.id}>
                <Link to={`/clienti/${c.id}`} data-testid="my-callback-item"
                  className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-muted/60">
                  <span className={cn("shrink-0 rounded-lg px-2.5 py-1 font-mono text-xs font-medium",
                    tone === "late" ? "bg-red-100 text-red-800" : tone === "today" ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800")}>
                    {tone === "today" ? "Oggi" : fmtDate(d)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{c.company_name}</p>
                    <p className="truncate text-sm text-muted-foreground">{c.callback_note || c.contact_person || "—"}</p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
