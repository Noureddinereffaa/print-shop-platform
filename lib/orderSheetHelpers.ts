// lib/orderSheetHelpers.ts — دوال مساعدة نقية مستخرجة من OrderSheet
import { Etat } from "@/lib/shop";

export const MONTHS_2026 = [
  "2026-12",
  "2026-11",
  "2026-10",
  "2026-09",
  "2026-08",
  "2026-07",
  "2026-06",
  "2026-05",
  "2026-04",
  "2026-03",
  "2026-02",
  "2026-01",
];

export function monthBounds(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const start = `${ym}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${ym}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

export function summarizeOrderEtat(lines: any[]): { etat: Etat; doneCount: number; totalCount: number } {
  const totalCount = lines.length;
  const doneCount = lines.filter((l) => l.etat === "finie").length;
  const etats = lines.map((l) => l.etat as Etat);
  if (etats.every((e) => e === etats[0])) return { etat: etats[0], doneCount, totalCount };
  if (etats.includes("en_cours")) return { etat: "en_cours", doneCount, totalCount };
  if (etats.includes("en_attente")) return { etat: "en_attente", doneCount, totalCount };
  if (etats.includes("finie")) return { etat: "finie", doneCount, totalCount };
  return { etat: "annule", doneCount, totalCount };
}

export function summarizeRemarque(order: any, lines: any[]): string {
  const parts = new Set<string>();
  if (order?.notes) parts.add(String(order.notes).trim());
  for (const l of lines) {
    if (l.remarque) parts.add(String(l.remarque).trim());
  }
  return Array.from(parts).filter(Boolean).join(" • ");
}
