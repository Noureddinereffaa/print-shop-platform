// lib/shop.ts — الثوابت، منطق تحليل مواصفات الأكياس، والربط الآلي مع المخزون
import { supabase } from "@/lib/supabase";

export type Etat = "en_attente" | "imprime" | "en_cours" | "finie" | "annule";

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ETAT_LABEL: Record<Etat, string> = {
  en_attente: "En attente",
  imprime: "Imprimé",
  en_cours: "En cours",
  finie: "Finie",
  annule: "Annulé",
};

export const ETAT_STYLE: Record<Etat, string> = {
  en_attente: "bg-slate-100 text-slate-700 border-slate-300",
  imprime: "bg-indigo-100 text-indigo-800 border-indigo-300",
  en_cours: "bg-amber-100 text-amber-800 border-amber-300",
  finie: "bg-emerald-100 text-emerald-800 border-emerald-300",
  annule: "bg-rose-100 text-rose-500 border-rose-200 line-through",
};

export const ETAT_ROW_BG: Record<Etat, string> = {
  en_attente: "bg-white",
  imprime: "bg-indigo-50/35",
  en_cours: "bg-amber-50/40",
  finie: "bg-cyan-50/50",
  annule: "bg-rose-50/30 opacity-60",
};

const DESTINATION_COLORS: Record<string, string> = {
  "Impression": "bg-sky-100 text-sky-800 border-sky-300",
  "Sérigraphie": "bg-pink-100 text-pink-800 border-pink-300",
  "Résine/Roll Up/Desk": "bg-cyan-100 text-cyan-800 border-cyan-300",
  "UV": "bg-indigo-100 text-indigo-800 border-indigo-300",
  "Offset": "bg-teal-100 text-teal-800 border-teal-300",
  "UV DTF": "bg-purple-100 text-purple-800 border-purple-300",
  "DTF": "bg-violet-100 text-violet-800 border-violet-300",
  "Etiquette Xerox": "bg-amber-100 text-amber-800 border-amber-300",
  "Etiquette Grand Format": "bg-orange-100 text-orange-800 border-orange-300",
  "Etiquette Flexo": "bg-yellow-100 text-yellow-800 border-yellow-300",
  "Flag / Drapeau": "bg-emerald-100 text-emerald-800 border-emerald-300",
  "Imprimerie Istanbul": "bg-rose-100 text-rose-800 border-rose-300",
  "Découpe": "bg-lime-100 text-lime-800 border-lime-300",
  "Pelliculage": "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300",
  "Broderie": "bg-red-100 text-red-800 border-red-300",
  "Autre": "bg-slate-100 text-slate-700 border-slate-300",
};

const DESTINATION_FALLBACK_PALETTE = [
  "bg-sky-100 text-sky-800 border-sky-300",
  "bg-emerald-100 text-emerald-800 border-emerald-300",
  "bg-purple-100 text-purple-800 border-purple-300",
  "bg-amber-100 text-amber-800 border-amber-300",
  "bg-teal-100 text-teal-800 border-teal-300",
  "bg-rose-100 text-rose-800 border-rose-300",
];

const DESTINATION_OPTION_HEX: Record<string, { bg: string; color: string }> = {
  "Impression": { bg: "#e0f2fe", color: "#075985" },
  "Sérigraphie": { bg: "#fce7f3", color: "#9d174d" },
  "Résine/Roll Up/Desk": { bg: "#cffafe", color: "#155e75" },
  "UV": { bg: "#e0e7ff", color: "#3730a3" },
  "Offset": { bg: "#ccfbf1", color: "#115e59" },
  "UV DTF": { bg: "#f3e8ff", color: "#6b21a8" },
  "DTF": { bg: "#ede9fe", color: "#5b21b6" },
  "Etiquette Xerox": { bg: "#fef3c7", color: "#92400e" },
  "Etiquette Grand Format": { bg: "#ffedd5", color: "#9a3412" },
  "Etiquette Flexo": { bg: "#fef9c3", color: "#854d0e" },
  "Flag / Drapeau": { bg: "#d1fae5", color: "#065f46" },
  "Imprimerie Istanbul": { bg: "#ffe4e6", color: "#9f1239" },
  "Découpe": { bg: "#ecfccb", color: "#3f6212" },
  "Pelliculage": { bg: "#fae8ff", color: "#86198f" },
  "Broderie": { bg: "#fee2e2", color: "#991b1b" },
  "Autre": { bg: "#f1f5f9", color: "#334155" },
};

const DESTINATION_HEX_FALLBACK = [
  { bg: "#e0f2fe", color: "#075985" },
  { bg: "#d1fae5", color: "#065f46" },
  { bg: "#f3e8ff", color: "#6b21a8" },
  { bg: "#fef3c7", color: "#92400e" },
  { bg: "#ccfbf1", color: "#115e59" },
  { bg: "#ffe4e6", color: "#9f1239" },
];

export function getDestinationOptionColors(dest: string | null | undefined): { bg: string; color: string } {
  const key = String(dest ?? "").trim();
  if (!key) return { bg: "#ffffff", color: "#334155" };
  if (DESTINATION_OPTION_HEX[key]) return DESTINATION_OPTION_HEX[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return DESTINATION_HEX_FALLBACK[hash % DESTINATION_HEX_FALLBACK.length];
}

const DESTINATION_SOLID_HEX: Record<string, string> = {
  "Impression": "#0369a1",
  "Sérigraphie": "#be185d",
  "Résine/Roll Up/Desk": "#0e7490",
  "UV": "#3730a3",
  "Offset": "#115e59",
  "UV DTF": "#6b21a8",
  "DTF": "#5b21b6",
  "Etiquette Xerox": "#b45309",
  "Etiquette Grand Format": "#c2410c",
  "Etiquette Flexo": "#854d0e",
  "Flag / Drapeau": "#047857",
  "Imprimerie Istanbul": "#9f1239",
  "Découpe": "#3f6212",
  "Pelliculage": "#86198f",
  "Broderie": "#991b1b",
  "Autre": "#1e293b",
};

const DESTINATION_SOLID_FALLBACK = [
  "#0369a1",
  "#be185d",
  "#5b21b6",
  "#047857",
  "#b45309",
  "#115e59",
  "#9f1239",
  "#3730a3",
  "#c2410c",
  "#3f6212",
  "#86198f",
  "#991b1b",
];

export function getDestinationSolidColor(dest: string | null | undefined): string {
  const key = String(dest ?? "").trim();
  if (!key) return "#64748b";
  if (DESTINATION_SOLID_HEX[key]) return DESTINATION_SOLID_HEX[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return DESTINATION_SOLID_FALLBACK[hash % DESTINATION_SOLID_FALLBACK.length];
}

export function getDestinationStyle(dest: string | null | undefined): string {
  const key = String(dest ?? "").trim();
  if (!key) return "bg-slate-100 text-slate-600 border-slate-200";
  if (DESTINATION_COLORS[key]) return DESTINATION_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return DESTINATION_FALLBACK_PALETTE[hash % DESTINATION_FALLBACK_PALETTE.length];
}

export function mergeUnifiedDestinations(techs: string[], envs: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...techs, ...envs]) {
    const clean = String(item ?? "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export const TECHNIQUES = [
  "Impression",
  "Sérigraphie",
  "Résine/Roll Up/Desk",
  "UV",
  "Offset",
  "UV DTF",
  "DTF",
  "Etiquette Xerox",
  "Etiquette Grand Format",
  "Etiquette Flexo",
  "Flag / Drapeau",
] as const;

export const ENVOYER_POUR_DEFAULT = [
  "UV",
  "Offset",
  "Imprimerie Istanbul",
  "Découpe",
  "Pelliculage",
  "Broderie",
  "Autre",
];

export const REMARQUE_PRESETS = [
  "Montage",
  "BAT validé",
  "Urgent",
  "بعد العيد",
  "pour demain",
  "مكانش سلعة",
];

export const SAC_FAMILIES = ["Plastique", "Rigide", "TNT", "Kraft", "Expédition", "ZIP", "Pochette"];
export const SAC_DIMS = ["11*17", "14*16", "17*24", "18*22", "19*23", "20*25", "20*30", "22*30", "24*28", "25*35", "25*37", "28*32", "28*33", "30*40", "32*45", "35*45", "35*50", "37*25", "40*50", "43*45", "45*33", "45*60", "50*60", "58*44"];
export const SAC_COLORS = ["blanc", "noir", "marron", "vert", "rose", "bleu", "beige"];
export const PRINT_INK_COLORS: { name: string; hex: string }[] = [
  { name: "Noir", hex: "#0f172a" },
  { name: "Blanc", hex: "#ffffff" },
  { name: "Rouge", hex: "#dc2626" },
  { name: "Bleu", hex: "#2563eb" },
  { name: "Vert", hex: "#16a34a" },
  { name: "Jaune", hex: "#eab308" },
  { name: "Orange", hex: "#f97316" },
  { name: "Rose", hex: "#ec4899" },
  { name: "Violet", hex: "#9333ea" },
  { name: "Marron", hex: "#78350f" },
  { name: "Or", hex: "#ca8a04" },
  { name: "Argent", hex: "#94a3b8" },
];

export const MONTH_NAMES: Record<string, string> = {
  "01": "Janvier",
  "02": "Février",
  "03": "Mars",
  "04": "Avril",
  "05": "Mai",
  "06": "Juin",
  "07": "Juillet",
  "08": "Aout",
  "09": "Septembre",
  "10": "Octobre",
  "11": "Novembre",
  "12": "Décembre",
};

export function monthLabel(ym: string) {
  if (!ym || ym === "all") return "الكل";
  if (ym === "active") return "قيد العمل";
  const [y, m] = ym.split("-");
  return `${MONTH_NAMES[m] ?? m} ${y}`;
}

export function fmtNum(n: number | string | null | undefined) {
  const v = Number(n ?? 0);
  return Number.isFinite(v) ? v.toLocaleString("fr-FR") : "0";
}

export function normText(s: string) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export interface SacSpecs {
  family: string | null;
  dimension: string | null;
  color: string | null;
  print_color?: string | null;
  nb_couleurs?: number;
  recto_verso?: boolean;
}

export function parseSacSpecs(article: string): SacSpecs {
  const s = String(article || "");
  const k = normText(s);
  let family: string | null = null;
  if (k.includes("rigide") || k.includes("regide") || k.includes("regise") || k.includes("rigid")) family = "Rigide";
  else if (k.includes("kraft") || k.includes("krat") || k.includes("craft")) family = "Kraft";
  else if (k.includes("tnt")) family = "TNT";
  else if (k.includes("pochette") || k.includes("pochatte") || k.includes("pochtte") || k.includes("pochete")) family = "Pochette";
  else if (k.includes("zip")) family = "ZIP";
  else if (k.includes("expedition") || k.includes("livraison")) family = "Expédition";
  else if (k.includes("plastique") || k.includes("palstique") || k.includes("pastique") || k.includes("sac")) family = "Plastique";

  const dimM = s.match(/(\d{2}\s*[*xX/]\s*\d{2})/);
  const dimension = dimM ? dimM[1].replace(/\s+/g, "").replace(/[xX/]/g, "*") : null;

  let color: string | null = null;
  if (/\b(blanc|blanche|balnc|blan|blnc|balan)\b/i.test(k)) color = "blanc";
  else if (/\b(noir|noire)\b/i.test(k)) color = "noir";
  else if (/\b(vert|verte)\b/i.test(k)) color = "vert";
  else if (/\b(marron|maron)\b/i.test(k)) color = "marron";
  else if (/\b(rose)\b/i.test(k)) color = "rose";
  else if (/\b(bleu|bleue)\b/i.test(k)) color = "bleu";
  else if (/\b(beige|biege)\b/i.test(k)) color = "beige";

  const recto_verso = /\br\s*\/\s*v\b|recto\s*\/?\s*verso|deux\s*face/i.test(k);
  const nb_couleurs = /2\s*c|deux\s*couleur|2\s*couleur/i.test(k) ? 2 : /3\s*c|trois\s*couleur/i.test(k) ? 3 : 1;

  return { family, dimension, color, recto_verso, nb_couleurs };
}

export function parseQtyInput(raw: string): { qty: number; detail: string | null } {
  const s = String(raw || "").trim();
  if (!s) return { qty: 1, detail: null };
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    return { qty: n > 0 ? n : 1, detail: null };
  }
  const nums = s.match(/\d+(\.\d+)?/g);
  if (nums && nums.length > 0) {
    const sum = nums.map(Number).reduce((a, b) => a + b, 0);
    return { qty: sum > 0 ? sum : 1, detail: s };
  }
  return { qty: 1, detail: s };
}

export interface StockRow {
  id: string;
  name: string;
  unit: string;
  min_qty: number;
  default_supplier: string | null;
  attributes: any;
  on_hand: number;
  reserved: number;
  available: number;
}

// ===== الحركات الذرّية (المرحلة 2) =====

export interface StockMoveInput {
  item_id: string;
  direction: "in" | "out" | "adjust";
  qty: number;
  reason: string;
  order_line_id?: string | null;
  user_id?: string | null;
}

export interface ApplyMovesResult {
  ok: boolean;
  error?: string;
  shortages?: { item_id: string; on_hand: number; need: number }[];
}

/**
 * إدراج دفعة حركات مخزون بشكل ذرّي عبر RPC (07_stock_rpc.sql):
 * قفل advisory + تحقق من الرصيد قبل الإدراج + كلها أو لا شيء.
 * إن لم تكن الدالة منفَّذة بعد في القاعدة، يتراجع تلقائياً للإدراج المباشر.
 */
export async function applyStockMoves(
  moves: StockMoveInput[],
  opts?: { allowNegative?: boolean }
): Promise<ApplyMovesResult> {
  if (!moves.length) return { ok: true };
  const payload = moves.map((m) => ({
    item_id: m.item_id,
    direction: m.direction,
    qty: m.qty,
    reason: m.reason,
    order_line_id: m.order_line_id ?? null,
  }));
  const p_user_id = moves.find((m) => m.user_id)?.user_id ?? null;

  try {
    const { data, error } = await supabase.rpc("apply_stock_moves", {
      p_moves: payload,
      p_user_id,
      p_allow_negative: opts?.allowNegative ?? false,
    });
    if (!error) {
      const res = (data ?? { ok: true }) as any;
      if (res.ok === false) {
        return { ok: false, shortages: res.shortages ?? [], error: "رصيد غير كافٍ" };
      }
      return { ok: true };
    }
    // الدالة غير موجودة بعد → تراجع للطريقة القديمة
    if (!/apply_stock_moves|does not exist|42883/i.test(error.message ?? "")) {
      return { ok: false, error: error.message };
    }
  } catch {
    // تراجع للطريقة القديمة
  }

  const { error: insErr } = await supabase.from("stock_moves").insert(moves);
  return insErr ? { ok: false, error: insErr.message } : { ok: true };
}

export function matchStockBag(stockItems: StockRow[], articleText: string, explicitSpecs?: SacSpecs | null): StockRow | null {
  const specs = explicitSpecs?.family || explicitSpecs?.dimension ? explicitSpecs : parseSacSpecs(articleText);
  if (!specs.family && !specs.dimension) return null;

  let best: StockRow | null = null;
  let bestScore = 0;
  for (const item of stockItems) {
    const attrs = item.attributes ?? {};
    if (attrs.type !== "sac") continue;
    let sc = 0;
    const fam = String(attrs.family || "").toLowerCase();
    const dim = String(attrs.dimension || "").toLowerCase();
    const col = String(attrs.color || "").toLowerCase();

    if (specs.family && fam === specs.family.toLowerCase()) sc += 4;
    else if (specs.family && fam && fam !== specs.family.toLowerCase()) continue;

    if (specs.dimension && dim === specs.dimension.toLowerCase()) sc += 5;
    else if (specs.dimension && dim && dim !== specs.dimension.toLowerCase()) {
      // Check swapped dimension (e.g. 25*37 vs 37*25)
      const [a, b] = specs.dimension.split("*");
      if (dim === `${b}*${a}`) sc += 4;
      else continue;
    }

    if (specs.color && col === specs.color.toLowerCase()) sc += 3;
    if (sc > bestScore && sc >= 4) {
      bestScore = sc;
      best = item;
    }
  }
  return best;
}

export async function loadStockWithBalances(): Promise<StockRow[]> {
  const [{ data: items }, { data: bals }, { data: resv }] = await Promise.all([
    supabase.from("stock_items").select("*").order("name"),
    supabase.from("stock_balances").select("item_id, on_hand_qty"),
    supabase.from("stock_reserved").select("item_id, reserved_qty"),
  ]);
  const bMap = new Map((bals ?? []).map((b: any) => [b.item_id, Number(b.on_hand_qty ?? 0)]));
  const rMap = new Map((resv ?? []).map((r: any) => [r.item_id, Number(r.reserved_qty ?? 0)]));
  return (items ?? []).map((s: any) => {
    const on_hand = bMap.get(s.id) ?? 0;
    const reserved = Math.max(0, rMap.get(s.id) ?? 0);
    return {
      ...s,
      min_qty: Number(s.min_qty ?? 0),
      on_hand,
      reserved,
      available: on_hand - reserved,
    };
  });
}

export async function syncStockForLine({
  line,
  newEtat,
  stockItem,
  userId,
  isManager,
}: {
  line: any;
  newEtat: Etat;
  stockItem: StockRow | null;
  userId: string | null;
  isManager: boolean;
}): Promise<{ ok: boolean; warning?: string }> {
  if (!stockItem) return { ok: true };
  const qty = Number(line.quantite ?? 0);
  if (qty <= 0) return { ok: true };

  const attrs = { ...(line.attributes ?? {}) };
  const lineTag = `line:${line.id}`;
  const wasReserved = Boolean(attrs.stock_reserved);
  const wasDeducted = Boolean(attrs.stock_deducted);

  if (newEtat === "en_cours" && !wasDeducted) {
    const enough = stockItem.on_hand >= qty;
    if (!enough && !isManager) {
      return {
        ok: false,
        warning: `رصيد "${stockItem.name}" غير كافٍ (المتاح ${fmtNum(stockItem.on_hand)} والمطلوب ${fmtNum(qty)}). تواصل مع المدير.`,
      };
    }

    const moves: StockMoveInput[] = [];
    if (wasReserved) {
      moves.push({
        item_id: stockItem.id,
        direction: "adjust",
        qty,
        reason: `RESERVE_RELEASE: ${lineTag}`,
        order_line_id: line.id,
        user_id: userId,
      });
      attrs.stock_reserved = false;
    }
    moves.push({
      item_id: stockItem.id,
      direction: "out",
      qty,
      reason: enough
        ? `خصم إنتاج: ${line.article_text} (${lineTag})`
        : `خصم إنتاج مع تجاوز نقص: ${line.article_text} (${lineTag})`,
      order_line_id: line.id,
      user_id: userId,
    });

    // ذرّي: الإفراج عن الحجز + الخصم في معاملة واحدة (مع تحقق من الرصيد في الخادم)
    const res = await applyStockMoves(moves, { allowNegative: isManager });
    if (!res.ok) {
      const sh = res.shortages?.[0];
      return {
        ok: false,
        warning: sh
          ? `رصيد "${stockItem.name}" غير كافٍ (المتاح ${fmtNum(sh.on_hand)} والمطلوب ${fmtNum(sh.need)}). تواصل مع المدير.`
          : res.error,
      };
    }
    attrs.stock_deducted = true;
    await supabase.from("order_lines").update({ attributes: attrs }).eq("id", line.id);
    if (!enough) {
      return { ok: true, warning: `تحذير: الرصيد (${fmtNum(stockItem.on_hand)}) أقل من المطلوب (${fmtNum(qty)}) — تم التجاوز بصلاحية المدير.` };
    }
  } else if (newEtat === "annule") {
    const moves: StockMoveInput[] = [];
    if (wasReserved) {
      moves.push({
        item_id: stockItem.id,
        direction: "adjust",
        qty,
        reason: `RESERVE_RELEASE: إلغاء ${lineTag}`,
        order_line_id: line.id,
        user_id: userId,
      });
      attrs.stock_reserved = false;
    }
    if (wasDeducted) {
      moves.push({
        item_id: stockItem.id,
        direction: "in",
        qty,
        reason: `إرجاع إلغاء: ${line.article_text} (${lineTag})`,
        order_line_id: line.id,
        user_id: userId,
      });
      attrs.stock_deducted = false;
    }
    if (moves.length) {
      const res = await applyStockMoves(moves, { allowNegative: true });
      if (!res.ok) return { ok: false, warning: res.error };
    }
    await supabase.from("order_lines").update({ attributes: attrs }).eq("id", line.id);
  }
  return { ok: true };
}
