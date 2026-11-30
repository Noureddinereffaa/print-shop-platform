// src/lib/utils.ts — أدوات مشتركة: بحث تقريبي عربي/فرنسي، تنسيق، أسماء الأشهر
import type { Etat } from "../types";

export function normAr(s: string) {
  return (s || "").toLowerCase()
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[\u064B-\u0652]/g, "").replace(/[^a-z0-9\u0600-\u06FF]/g, "");
}

export function score(query: string, target: string): number {
  const q = normAr(query), t = normAr(target);
  if (!q) return 0;
  if (t.startsWith(q)) return 100 - t.length * 0.1;
  if (t.includes(q)) return 70 - t.length * 0.1;
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length ? 40 - t.length * 0.1 : 0;
}

export interface FuzzyEntry { label: string; sub?: string; extra?: string[]; }

export function fuzzy(list: FuzzyEntry[], query: string, limit = 8): FuzzyEntry[] {
  if (!query.trim()) return list.slice(0, limit);
  return list
    .map((x) => ({ x, s: Math.max(score(query, x.label), ...(x.extra ?? []).map((e) => score(query, e))) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((r) => r.x);
}

export const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US");

export const MONTH_NAMES: Record<string, string> = {
  "01": "Janvier", "02": "Février", "03": "Mars", "04": "Avril", "05": "Mai", "06": "Juin",
  "07": "Juillet", "08": "Aout", "09": "Septembre", "10": "Octobre", "11": "Novembre", "12": "Décembre",
};
export const monthLabel = (m: string) => (MONTH_NAMES[m.slice(5)] ?? m) + " " + m.slice(0, 4);

export const ETAT_STYLE: Record<Etat, string> = {
  "En attente": "bg-slate-100 text-slate-700 border-slate-300",
  "En cours": "bg-blue-100 text-blue-800 border-blue-300",
  "Finie": "bg-green-100 text-green-800 border-green-300",
  "Annulé": "bg-red-100 text-red-700 border-red-300",
};
