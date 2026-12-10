import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost, apiPut, errorMessage } from "@/lib/api";
import type { Client, ClientIn } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client?: Client;
  onSaved?: (c: Client) => void;
}

const EMPTY: ClientIn = { company_name: "", contact_person: "", phone: "", email: "" };

function ClientForm({ client, onDone, onSaved }: { client?: Client; onDone: () => void; onSaved?: (c: Client) => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<ClientIn>(
    client ? { company_name: client.company_name, contact_person: client.contact_person, phone: client.phone, email: client.email } : EMPTY,
  );
  const save = useMutation({
    mutationFn: (body: ClientIn) => (client ? apiPut<Client>(`/clients/${client.id}`, body) : apiPost<Client>("/clients", body)),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ["clients"] });
      qc.invalidateQueries({ queryKey: ["client", c.id] });
      toast.success(client ? "Cliente aggiornato" : "Cliente aggiunto");
      onSaved?.(c);
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const fields: { key: keyof ClientIn; label: string; type: string; placeholder: string; auto: string }[] = [
    { key: "company_name", label: "Nome azienda *", type: "text", placeholder: "Es. Rossi Impianti Srl", auto: "organization" },
    { key: "contact_person", label: "Persona di contatto", type: "text", placeholder: "Es. Mario Rossi", auto: "name" },
    { key: "phone", label: "Telefono", type: "tel", placeholder: "+39 333 123 4567", auto: "tel" },
    { key: "email", label: "Email", type: "email", placeholder: "nome@azienda.it", auto: "email" },
  ];

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.company_name.trim()) return toast.error("Inserisci il nome dell'azienda");
        save.mutate(form);
      }}
      className="space-y-4"
    >
      {fields.map((f) => (
        <div key={f.key} className="space-y-1.5">
          <Label htmlFor={`client-${f.key}`} className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            {f.label}
          </Label>
          <Input
            id={`client-${f.key}`}
            data-testid={`client-form-${f.key.replace("_", "-")}-input`}
            type={f.type}
            autoComplete={f.auto}
            placeholder={f.placeholder}
            className="h-12 text-base"
            value={form[f.key]}
            onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
          />
        </div>
      ))}
      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" className="h-12" onClick={onDone} data-testid="client-form-cancel-button">
          Annulla
        </Button>
        <Button type="submit" className="h-12 px-6" disabled={save.isPending} data-testid="client-form-submit-button">
          {save.isPending ? "Salvataggio…" : client ? "Salva modifiche" : "Aggiungi cliente"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function ClientFormDialog({ open, onOpenChange, client, onSaved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="client-form-dialog" className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl">{client ? "Modifica cliente" : "Nuovo cliente"}</DialogTitle>
          <DialogDescription>I dati saranno visibili subito a tutto il team.</DialogDescription>
        </DialogHeader>
        {open && <ClientForm client={client} onDone={() => onOpenChange(false)} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}
