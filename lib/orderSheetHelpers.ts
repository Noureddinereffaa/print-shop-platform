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

export function getSheetMonths(): string[] {
  const now = new Date();
  const curY = Math.max(now.getFullYear(), 2026);
  const curM = now.getFullYear() >= 2026 ? now.getMonth() + 1 : 12;
  const list: string[] = [];
  for (let y = curY; y >= 2026; y--) {
    const maxM = y === curY ? curM : 12;
    for (let m = maxM; m >= 1; m--) {
      list.push(`${y}-${String(m).padStart(2, "0")}`);
    }
  }
  return list;
}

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
  if (etats.includes("imprime")) return { etat: "imprime", doneCount, totalCount };
  if (etats.includes("en_attente")) return { etat: "en_attente", doneCount, totalCount };
  if (etats.includes("finie")) return { etat: "finie", doneCount, totalCount };
  return { etat: "annule", doneCount, totalCount };
}

export function summarizeRemarque(order: any, _lines?: any[]): string {
  return String(order?.notes ?? "").trim();
}
