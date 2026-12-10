import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MailCheck, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { apiPatch, apiPost, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/queries";
import type { Member, Preferences } from "@/lib/types";

export default function DigestCard() {
  const qc = useQueryClient();
  const me = useMe().data;
  const toggle = useMutation({
    mutationFn: (body: Preferences) => apiPatch<Member>("/me/preferences", body),
    onSuccess: (m) => {
      qc.setQueryData(["me"], m);
      toast.success(m.email_digest ? "Email del mattino attivata" : "Email del mattino disattivata");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const test = useMutation({
    mutationFn: () => apiPost<{ ok: boolean; to: string }>("/me/digest-test"),
    onSuccess: (r) => toast.success(`Email di prova inviata a ${r.to}`),
    onError: (e) => toast.error(errorMessage(e)),
  });
  if (!me) return null;
  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-5" data-testid="digest-card">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <MailCheck className="size-5" />
        </span>
        <label htmlFor="digest-toggle" className="min-w-0 flex-1 cursor-pointer">
          <span className="block font-bold">Email ogni mattina alle 9:00</span>
          <span className="block text-sm text-muted-foreground">
            Riepilogo delle offerte aperte in scadenza o scadute, inviato ogni giorno a <b className="font-semibold">{me.email}</b>.
          </span>
        </label>
        <Switch id="digest-toggle" checked={me.email_digest} disabled={toggle.isPending} className="mt-1 scale-125"
          onCheckedChange={(v: boolean) => toggle.mutate({ email_digest: v })} data-testid="digest-email-toggle" />
      </div>
      {me.email_digest && (
        <div className="mt-3 flex justify-end">
          <Button variant="outline" className="h-11 gap-2" disabled={test.isPending} onClick={() => test.mutate()} data-testid="digest-test-button">
            <Send className="size-4" /> {test.isPending ? "Invio…" : "Inviami una prova ora"}
          </Button>
        </div>
      )}
    </section>
  );
}
