import { useQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { it } from "date-fns/locale";
import { apiBlob, apiGet, errorMessage } from "@/lib/api";
import type { Client, Member, MonthStats, Note, Offer, Settings } from "@/lib/types";
import { toast } from "sonner";

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => apiGet<Member>("/me"), retry: 1 });
export const useSettings = (enabled = true) =>
  useQuery({ queryKey: ["settings"], queryFn: () => apiGet<Settings>("/settings"), enabled });
export const useClients = (enabled = true) =>
  useQuery({ queryKey: ["clients"], queryFn: () => apiGet<Client[]>("/clients"), enabled });
export const useClient = (id: string) =>
  useQuery({ queryKey: ["client", id], queryFn: () => apiGet<Client>(`/clients/${id}`), retry: 1 });
export const useOffers = (id: string) =>
  useQuery({ queryKey: ["offers", id], queryFn: () => apiGet<Offer[]>(`/clients/${id}/offers`) });
export const useNotes = (id: string) =>
  useQuery({ queryKey: ["notes", id], queryFn: () => apiGet<Note[]>(`/clients/${id}/notes`) });
export const useExpiring = (enabled = true) =>
  useQuery({ queryKey: ["expiring"], queryFn: () => apiGet<Offer[]>("/offers/expiring"), enabled });

export const useMyCallbacks = (enabled = true) =>
  useQuery({ queryKey: ["callbacks"], queryFn: () => apiGet<Client[]>("/callbacks/mine"), enabled });
export const useMonthStats = (month: string) =>
  useQuery({ queryKey: ["stats", month], queryFn: () => apiGet<MonthStats>(`/stats/month?month=${month}`) });

const euro = new Intl.NumberFormat("it-IT", {
  style: "currency", currency: "EUR", maximumFractionDigits: 2,
  useGrouping: "always" as unknown as boolean, // group 4-digit amounts too (2.500,75 €)
});
// "12.500,50" / "12500.5" / "12.500" → number; null when empty, NaN when invalid.
export function parseAmount(raw: string): number | null {
  const v = raw.trim().replace(/\s|€/g, "");
  if (!v) return null;
  let n: string;
  if (v.includes(",")) n = v.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(v)) n = v.replace(/\./g, "");
  else n = v;
  return /^\d+(\.\d{1,2})?$/.test(n) ? Number(n) : NaN;
}
export const fmtEuro = (n: number) => euro.format(n);
export const fmtDate = (iso: string) => format(parseISO(iso), "d MMM yyyy", { locale: it });
export const fmtDateTime = (iso: string) => format(parseISO(iso), "d MMM yyyy · HH:mm", { locale: it });
export const fmtSize = (bytes: number | null) =>
  bytes == null ? "" : bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
export const initials = (s: string) =>
  s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
export const todayLocal = () => format(new Date(), "yyyy-MM-dd");

// Opens the PDF in a new tab. The tab is opened synchronously (popup blockers / iOS), then pointed at the blob.
export async function openOfferPdf(offerId: string) {
  const win = window.open("", "_blank");
  try {
    const blob = await apiBlob(`/offers/${offerId}/file`);
    const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
    if (win) win.location.href = url;
    else window.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    win?.close();
    toast.error(errorMessage(err, "Impossibile aprire il PDF"));
  }
}
