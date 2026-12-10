import type { DealStatus } from "@/lib/types";

export const DEALS: { value: DealStatus; label: string; cls: string; dot: string }[] = [
  { value: "sent", label: "Inviata", cls: "bg-slate-100 text-slate-700", dot: "bg-slate-400" },
  { value: "negotiating", label: "In trattativa", cls: "bg-sky-100 text-sky-800", dot: "bg-sky-500" },
  { value: "won", label: "Vinta", cls: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500" },
  { value: "lost", label: "Persa", cls: "bg-rose-100 text-rose-800", dot: "bg-rose-500" },
];

export const dealMeta = (v: DealStatus | undefined) => DEALS.find((d) => d.value === v) ?? DEALS[0];
export const isOpenDeal = (v: DealStatus | undefined) => v !== "won" && v !== "lost";
