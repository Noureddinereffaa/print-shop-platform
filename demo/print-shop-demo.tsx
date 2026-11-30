
import React, { useMemo, useRef, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";

// ===================== Types =====================
type Etat = "En attente" | "En cours" | "Finie" | "Annulé";
type Technique = "Impression" | "UV DTF" | "DTF" | "UV" | "Offset" | "Résine/Roll up/Desk" | "Flag" | "Etiquette" | "Sérigraphie";
type ConsType = "per_unit" | "yield" | "per_area" | "fixed";

interface StockItem { id: string; name: string; unit: string; qty: number; reserved: number; min: number; supplier: string; }
interface BomLine { item: string; type: ConsType; value: number; wastePct?: number; note?: string; }
interface Product { id: string; name: string; aliases: string[]; technique: Technique; unit: string; areaM2?: number; bom: BomLine[]; temp?: boolean; }
interface Sac { type: string; taille: string; couleur: string; printColor: string; nbCouleurs: number; }
interface Line {
  id: string; month: string; date: string; page: string; client: string; commercial: string;
  infographe?: string; serigraphe?: string; photographer?: string;
  technique: Technique; productId?: string; articleText: string; qty: number; etat: Etat;
  urgent?: boolean; remarque?: string; sac?: Sac; origin: "impression" | "serigraphie";
  lastEdit?: string;
}
interface Move { id: string; at: string; item: string; dir: "in" | "out" | "reserve" | "unreserve"; qty: number; reason: string; lineId?: string; user: string; }
interface Notif { id: string; to: string; title: string; body: string; read: boolean; at: string; }
interface SepRow { id: string; label: string; }

// ===================== Seed data (من لقطات الملفين، أرقام تجريبية) =====================
const CHANNELS: { name: string; color: string }[] = [
  { name: "Service Sérigraphie", color: "#be185d" },
  { name: "Service Dz", color: "#7c3aed" },
  { name: "Zahri Taha", color: "#ec4899" },
  { name: "Salima", color: "#f9a8d4" },
  { name: "Z. Kerid", color: "#f59e0b" },
  { name: "S. Kelab", color: "#14b8a6" },
  { name: "Service Expédition", color: "#ef4444" },
];
const chColor = (n: string) => CHANNELS.find((c) => c.name === n)?.color ?? "#94a3b8";

const INFOGRAPHES = ["filhaoui", "rihanat", "Omar"];
const SERIGRAPHES = ["Charaf", "Omar", "Yacin"];
const COMMERCAUX = ["Reffaa", "Salima", "Zahri Taha"];
const PHOTOGRAPHES = ["Nabil", "Walid"];
const CLIENTS = ["Petro Service", "Adour", "Sara Salon", "Fabrice", "Yara Cosmétique", "GARALLA", "Sondos Hsdad", "Achour Ambiance", "Imen Werbi", "Chamal"];

const STOCK: StockItem[] = [
  { id: "s1", name: "Stylo vierge UV DTF", unit: "قطعة", qty: 1200, reserved: 0, min: 200, supplier: "Fournisseur A" },
  { id: "s2", name: "Papier carte 300g", unit: "ورقة", qty: 350, reserved: 0, min: 100, supplier: "Fournisseur B" },
  { id: "s3", name: "Papier A4 120g", unit: "ورقة", qty: 900, reserved: 0, min: 200, supplier: "Fournisseur B" },
  { id: "s4", name: "Encre UV", unit: "مل", qty: 4000, reserved: 0, min: 800, supplier: "Fournisseur C" },
  { id: "s5", name: "Encre Sérigraphie (أخضر)", unit: "مل", qty: 600, reserved: 0, min: 150, supplier: "Fournisseur C" },
  { id: "s6", name: "Sac plastique 30/40 blanc", unit: "قطعة", qty: 800, reserved: 0, min: 300, supplier: "Fournisseur D" },
  { id: "s7", name: "Sac TNT 38/45 écru", unit: "قطعة", qty: 450, reserved: 0, min: 150, supplier: "Fournisseur D" },
  { id: "s8", name: "Sac 50/40 blanc", unit: "قطعة", qty: 260, reserved: 0, min: 100, supplier: "Fournisseur D" },
  { id: "s9", name: "Film DTF", unit: "م", qty: 40, reserved: 0, min: 10, supplier: "Fournisseur E" },
  { id: "s10", name: "Vinyle", unit: "م²", qty: 25, reserved: 0, min: 8, supplier: "Fournisseur E" },
];

const PRODUCTS: Product[] = [
  { id: "p1", name: "قلم UV DTF", aliases: ["stylo", "قلم", "stylo uv", "اقلام", "أقلام"], technique: "UV DTF", unit: "قطعة", areaM2: 0.01,
    bom: [
      { item: "s1", type: "per_unit", value: 1, note: "قلم واحد لكل وحدة" },
      { item: "s9", type: "per_unit", value: 0.02, note: "ملصق DTF حسب مساحة القلم" },
      { item: "s4", type: "fixed", value: 5, note: "حبر: تشغيل ثابت لكل طلب" },
    ] },
  { id: "p2", name: "Carte de visite recto", aliases: ["carte", "cart", "كارت", "بطاقة", "carte de visite", "carte visite"], technique: "Impression", unit: "بطاقة",
    bom: [
      { item: "s2", type: "yield", value: 24, wastePct: 5, note: "ورقة تعطي 24 بطاقة + هدر 5%" },
      { item: "s4", type: "per_unit", value: 0.05, note: "حبر لكل بطاقة" },
    ] },
  { id: "p3", name: "Carte de visite recto-verso", aliases: ["carte verso", "كارت وجهين", "carte rv", "cart recto verso"], technique: "Impression", unit: "بطاقة",
    bom: [
      { item: "s2", type: "yield", value: 24, wastePct: 5, note: "ورقة تعطي 24 بطاقة + هدر 5%" },
      { item: "s4", type: "per_unit", value: 0.09, note: "حبر وجهين لكل بطاقة" },
    ] },
  { id: "p4", name: "Flyer A5", aliases: ["flyer", "فلاير", "flyer a5", "بروشور"], technique: "Impression", unit: "قطعة",
    bom: [
      { item: "s3", type: "yield", value: 2, wastePct: 3, note: "ورقة A4 تعطي 2 A5" },
      { item: "s4", type: "per_unit", value: 0.06 },
    ] },
  { id: "p5", name: "Sac plastique 30/40 blanc", aliases: ["sac plastique", "كيس بلاستيك", "sac 30x40", "sac 30/40"], technique: "Sérigraphie", unit: "كيس", areaM2: 0.12,
    bom: [
      { item: "s6", type: "per_unit", value: 1, note: "كيس لكل وحدة" },
      { item: "s5", type: "per_area", value: 0.08, note: "حبر حسب مساحة الكيس" },
      { item: "s5", type: "fixed", value: 0, note: "تحضير شاشة لكل لون (تُحسب بعدد الألوان)" },
    ] },
  { id: "p6", name: "Sac TNT 38/45 écru", aliases: ["sac tnt", "كيس tnt", "sac 38x45"], technique: "Sérigraphie", unit: "كيس", areaM2: 0.17,
    bom: [
      { item: "s7", type: "per_unit", value: 1 },
      { item: "s5", type: "per_area", value: 0.09 },
    ] },
  { id: "p7", name: "Sac 50/40 UV DTF blanc", aliases: ["sac 50x40", "sac uv dtf", "sac 50/40"], technique: "UV DTF", unit: "كيس", areaM2: 0.2,
    bom: [
      { item: "s8", type: "per_unit", value: 1 },
      { item: "s9", type: "per_unit", value: 0.2, note: "فيلم DTF حسب مساحة الطباعة" },
      { item: "s4", type: "per_area", value: 0.4 },
    ] },
  { id: "p8", name: "Enveloppe", aliases: ["enveloppe", "مظروف", "ظروف"], technique: "Impression", unit: "قطعة",
    bom: [ { item: "s3", type: "per_unit", value: 1, wastePct: 2 }, { item: "s4", type: "per_unit", value: 0.04 } ] },
  { id: "p9", name: "Papier entête", aliases: ["papier entete", "ورق سراويل", "papier en tete"], technique: "Impression", unit: "ورقة",
    bom: [ { item: "s3", type: "per_unit", value: 1, wastePct: 2 }, { item: "s4", type: "per_unit", value: 0.05 } ] },
  { id: "p10", name: "Tapis de souris", aliases: ["tapis", "tapis de souris", "ماوس باد"], technique: "UV", unit: "قطعة",
    bom: [ { item: "s10", type: "per_unit", value: 0.02 }, { item: "s4", type: "per_unit", value: 0.5 } ] },
  { id: "p11", name: "Tee-shirt DTF", aliases: ["tee shirt", "تيشيرت", "chemise", "tshirt"], technique: "DTF", unit: "قطعة",
    bom: [ { item: "s9", type: "per_unit", value: 0.15 }, { item: "s4", type: "per_unit", value: 0.6 } ] },
];

const REMARQUE_PRESETS = ["BAT", "validé", "Urgent", "بعد العيد", "حجز فقط", "إعادة طباعة"];

let idc = 100;
const nid = () => "L" + ++idc;

const mk = (l: Partial<Line> & { articleText: string; qty: number; etat: Etat; date: string; page: string; client: string; technique: Technique }): Line => ({
  id: nid(), month: l.date!.slice(3, 5) === "11" ? "2026-11" : l.date!.slice(3, 5) === "10" ? "2026-10" : l.date!.slice(3, 5) === "09" ? "2026-09" : l.date!.slice(3, 5) === "08" ? "2026-08" : "2026-01",
  commercial: "Reffaa", origin: "impression", ...l,
} as Line);

const SEED_LINES: Line[] = [
  mk({ date: "04/11/2026", page: "Service Sérigraphie", client: "Petro Service", infographe: "filhaoui", technique: "Sérigraphie", productId: "p5", articleText: "Sac plastique 30/40 blanc", qty: 500, etat: "En cours", serigraphe: "Charaf", sac: { type: "Plastique", taille: "30/40", couleur: "أبيض", printColor: "أخضر", nbCouleurs: 1 }, remarque: "بعد العيد", urgent: false }),
  mk({ date: "04/11/2026", page: "Service Dz", client: "Adour", infographe: "rihanat", technique: "Impression", productId: "p2", articleText: "Carte de visite recto", qty: 1000, etat: "Finie", remarque: "BAT validé" }),
  mk({ date: "05/11/2026", page: "Zahri Taha", client: "Sara Salon", infographe: "filhaoui", technique: "UV DTF", productId: "p1", articleText: "قلم UV DTF", qty: 100, etat: "En cours" }),
  mk({ date: "05/11/2026", page: "Salima", client: "Fabrice", infographe: "rihanat", technique: "Impression", productId: "p4", articleText: "Flyer A5", qty: 500, etat: "En attente" }),
  mk({ date: "06/11/2026", page: "Service Sérigraphie", client: "Yara Cosmétique", infographe: "filhaoui", technique: "Sérigraphie", productId: "p6", articleText: "Sac TNT 38/45 écru", qty: 1000, etat: "En cours", serigraphe: "Omar", sac: { type: "TNT", taille: "38/45", couleur: "écru", printColor: "أسود", nbCouleurs: 2 } }),
  mk({ date: "06/11/2026", page: "Z. Kerid", client: "GARALLA", infographe: "rihanat", technique: "Impression", productId: "p9", articleText: "Papier entête", qty: 200, etat: "En attente" }),
  mk({ date: "07/11/2026", page: "S. Kelab", client: "Achour Ambiance", infographe: "filhaoui", technique: "UV", productId: "p10", articleText: "Tapis de souris", qty: 50, etat: "En attente", urgent: true }),
  mk({ date: "08/11/2026", page: "Service Dz", client: "Imen Werbi", infographe: "rihanat", technique: "Impression", productId: "p8", articleText: "Enveloppe", qty: 300, etat: "Finie" }),
  mk({ date: "20/10/2026", page: "Service Dz", client: "Adour", infographe: "filhaoui", technique: "Impression", productId: "p3", articleText: "Carte de visite recto-verso", qty: 500, etat: "En cours", remarque: "مُرحَّل من Octobre" }),
  mk({ date: "18/10/2026", page: "Zahri Taha", client: "Sondos Hsdad", infographe: "rihanat", technique: "Impression", productId: "p4", articleText: "Flyer A5", qty: 200, etat: "Finie" }),
  mk({ date: "10/09/2026", page: "Service Sérigraphie", client: "Chamal", infographe: "filhaoui", technique: "Sérigraphie", productId: "p7", articleText: "Sac 50/40 UV DTF blanc", qty: 200, etat: "Finie", serigraphe: "Charaf", sac: { type: "Plastique", taille: "50/40", couleur: "أبيض", printColor: "أزرق", nbCouleurs: 1 } }),
  mk({ date: "12/08/2026", page: "Service Dz", client: "Yara Cosmétique", infographe: "rihanat", technique: "Impression", productId: "p2", articleText: "Carte de visite recto", qty: 2000, etat: "Finie" }),
];

const SEED_MOVES: Move[] = [
  { id: "m1", at: "05/11 09:12", item: "s6", dir: "reserve", qty: 500, reason: "حجز: Sac plastique 30/40 × 500", lineId: "L101", user: "Reffaa" },
  { id: "m2", at: "05/11 10:03", item: "s6", dir: "out", qty: 500, reason: "خصم: بدء En cours", lineId: "L101", user: "Charaf" },
  { id: "m3", at: "04/11 14:20", item: "s2", dir: "out", qty: 44, reason: "خصم: 1000 بطاقة ÷ 24 + هدر 5%", lineId: "L102", user: "filhaoui" },
];

const SEED_NOTIFS: Notif[] = [
  { id: "n1", to: "Reffaa", title: "الطلب جاهز للتسليم", body: "Adour — Carte de visite recto × 1000", read: false, at: "اليوم 11:20" },
  { id: "n2", to: "Nabil", title: "طلب منتهٍ بانتظار التصوير", body: "Adour — Carte de visite recto × 1000", read: false, at: "اليوم 11:20" },
];

// ===================== Helpers =====================
const MONTH_NAMES: Record<string, string> = { "01": "Janvier", "02": "Février", "03": "Mars", "04": "Avril", "05": "Mai", "06": "Juin", "07": "Juillet", "08": "Aout", "09": "Septembre", "10": "Octobre", "11": "Novembre", "12": "Décembre" };
const monthLabel = (m: string) => `${MONTH_NAMES[m.slice(5)] ?? m} ${m.slice(0, 4)}`;

function normAr(s: string) {
  return (s || "").toLowerCase()
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[\u064B-\u0652]/g, "").replace(/[^a-z0-9\u0600-\u06FF]/g, "");
}
function score(query: string, target: string): number {
  const q = normAr(query), t = normAr(target);
  if (!q) return 0;
  if (t.startsWith(q)) return 100 - t.length * 0.1;
  if (t.includes(q)) return 70 - t.length * 0.1;
  let i = 0;
  for (const ch of t) if (ch === q[i]) i++;
  return i === q.length ? 40 - t.length * 0.1 : 0;
}
function fuzzy(list: { label: string; sub?: string; extra?: string[] }[], query: string, limit = 8) {
  if (!query.trim()) return list.slice(0, limit);
  return list.map((x) => ({
    x, s: Math.max(score(query, x.label), ...(x.extra ?? []).map((e) => score(query, e))),
  })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map((r) => r.x);
}
const stockById = (id: string) => STOCK.find((s) => s.id === id)!;
const productById = (id?: string) => PRODUCTS.find((p) => p.id === id);

function consumptionFor(p: Product | undefined, qty: number, nbColors = 1) {
  if (!p) return [];
  return p.bom.map((b) => {
    let need = 0;
    if (b.type === "per_unit") need = qty * b.value;
    else if (b.type === "yield") need = Math.ceil(qty / Math.max(1, b.value));
    else if (b.type === "per_area") need = qty * (p.areaM2 ?? 0) * b.value;
    else need = b.value * nbColors;
    if (b.wastePct) need *= 1 + b.wastePct / 100;
    return { item: b.item, need: Math.ceil(need * 100) / 100 };
  }).filter((r) => r.need > 0);
}
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("en-US");

const ETAT_STYLE: Record<Etat, string> = {
  "En attente": "bg-slate-100 text-slate-700 border-slate-300",
  "En cours": "bg-blue-100 text-blue-800 border-blue-300",
  "Finie": "bg-green-100 text-green-800 border-green-300",
  "Annulé": "bg-red-100 text-red-700 border-red-300",
};

// ===================== Generic Autocomplete =====================
function Auto({ items, value, onChange, placeholder, allowNew }: {
  items: { label: string; sub?: string; extra?: string[] }[];
  value: string; onChange: (v: string, exact?: boolean) => void; placeholder: string; allowNew?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const res = useMemo(() => fuzzy(items, q), [q, items]);
  return (
    <div className="relative flex-1 min-w-[150px]">
      <input
        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-rose-300"
        value={open ? q : value}
        placeholder={placeholder}
        onFocus={() => { setOpen(true); setQ(""); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && allowNew && q.trim()) { onChange(q.trim()); setOpen(false); } }}
      />
      {open && res.length > 0 && (
        <div className="absolute z-30 mt-1 w-full max-h-60 overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
          {res.map((r, i) => (
            <button key={i} type="button" className="block w-full px-3 py-2 text-right text-sm hover:bg-rose-50"
              onMouseDown={() => { onChange(r.label, true); setOpen(false); }}>
              <div className="font-medium text-slate-800">{r.label}</div>
              {r.sub && <div className="text-xs text-slate-500">{r.sub}</div>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---- Generic string list editor (لصفحة الإعدادات) ----
function ListEditor({ title, hint, items, onChange }: { title: string; hint?: string; items: string[]; onChange: (items: string[]) => void }) {
  const [v, setV] = useState("");
  const add = () => { if (v.trim() && !items.includes(v.trim())) { onChange([...items, v.trim()]); setV(""); } };
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-2 text-sm font-bold">{title} {hint && <span className="text-xs font-normal text-slate-400">— {hint}</span>}</div>
      <div className="mb-2 flex flex-wrap gap-1">
        {items.map((it, i) => (
          <span key={it + i} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">
            {it}
            <button onClick={() => onChange(items.filter((_, j) => j !== i))} className="text-slate-400 hover:text-red-600">✕</button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="إضافة…" className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        <button onClick={add} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
      </div>
    </div>
  );
}

// ===================== App =====================
export default function App() {
  const [role, setRole] = useState("مدير");
  const [page, setPage] = useState<"impression" | "serigraphie" | "dashboard" | "settings" | "mytasks">("impression");
  const [lines, setLines] = useState<Line[]>(SEED_LINES);
  const [moves, setMoves] = useState<Move[]>(SEED_MOVES);
  const [notifs, setNotifs] = useState<Notif[]>(SEED_NOTIFS);
  const [stock, setStock] = useState<StockItem[]>(STOCK.map((s) => ({ ...s })));
  const [products, setProducts] = useState<Product[]>(PRODUCTS);
  const [clients, setClients] = useState<string[]>(CLIENTS);
  const [audit, setAudit] = useState<string[]>(["05/11 10:03 — Charaf: L101 → En cours", "04/11 14:20 — filhaoui: L102 → Finie"]);
  const [month, setMonth] = useState("2026-11");
  const [search, setSearch] = useState("");
  const [showNotifs, setShowNotifs] = useState(false);
  const [queue, setQueue] = useState<string[]>(["L101", "L105", "L104", "L107"]);
  const [seps, setSeps] = useState<SepRow[]>([{ id: "sep1", label: "بعد العيد" }]);
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const tRef = useRef(0);

  const toast = (msg: string) => {
    const id = ++tRef.current;
    setToasts((t) => [...t, { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  };
  const logAudit = (s: string) => setAudit((a) => [`${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} — ${s}`, ...a].slice(0, 30));
  const now = () => new Date().toLocaleDateString("fr-FR") + " " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  // ---- stock ops ----
  const applyConsumption = (line: Line, action: "reserve" | "consume" | "release", user: string) => {
    const p = productById(line.productId);
    const cons = consumptionFor(p, line.qty, line.sac?.nbCouleurs ?? 1);
    setStock((prev) => prev.map((s) => {
      const c = cons.find((x) => x.item === s.id);
      if (!c) return s;
      if (action === "reserve") return { ...s, reserved: s.reserved + c.need };
      if (action === "consume") return { ...s, qty: Math.max(0, s.qty - c.need), reserved: Math.max(0, s.reserved - c.need) };
      return { ...s, reserved: Math.max(0, s.reserved - c.need) };
    }));
    const dirMap = { reserve: "reserve", consume: "out", release: "unreserve" } as const;
    const reasonMap = { reserve: "حجز عند الإنشاء", consume: "خصم فعلي عند En cours", release: "إرجاع عند الإلغاء" };
    setMoves((m) => [...cons.map((c) => ({
      id: nid(), at: now(), item: c.item, dir: dirMap[action], qty: c.need,
      reason: `${reasonMap[action]}: ${line.articleText} × ${line.qty}`, lineId: line.id, user,
    })), ...m]);
  };
  const returnConsumed = (line: Line, user: string) => {
    const p = productById(line.productId);
    const cons = consumptionFor(p, line.qty, line.sac?.nbCouleurs ?? 1);
    setStock((prev) => prev.map((s) => { const c = cons.find((x) => x.item === s.id); return c ? { ...s, qty: s.qty + c.need } : s; }));
    setMoves((m) => [...cons.map((c) => ({
      id: nid(), at: now(), item: c.item, dir: "in" as const, qty: c.need,
      reason: `حركة عكسية (إلغاء): ${line.articleText} × ${line.qty}`, lineId: line.id, user,
    })), ...m]);
  };

  // ---- etat transitions ----
  const setEtat = (id: string, etat: Etat) => {
    const line = lines.find((l) => l.id === id);
    if (!line || line.etat === etat) return;
    if (etat === "En cours" && line.etat === "En attente" && rules.consumeOnEnCours) applyConsumption(line, "consume", role === "مدير" ? "المدير" : line.serigraphe || line.infographe || "النظام");
    if (etat === "Annulé" && rules.restoreOnCancel) {
      if (line.etat === "En attente") applyConsumption(line, "release", "المدير");
      if (line.etat === "En cours") returnConsumed(line, "المدير");
    }
    const next = { ...line, etat, lastEdit: `${role} • ${now()}` };
    setLines((ls) => ls.map((l) => (l.id === id ? next : l)));
    logAudit(`${role}: ${line.articleText} (${line.client}) → ${etat}`);
    if (etat === "Finie") {
      const body = `${line.client} — ${line.articleText} × ${line.qty}`;
      setNotifs((n) => [
        { id: nid(), to: line.commercial, title: "الطلب جاهز للتسليم", body, read: false, at: "الآن" },
        { id: nid(), to: line.photographer ?? (photographes[0] ?? "Nabil"), title: "طلب منتهٍ بانتظار التصوير", body, read: false, at: "الآن" },
        ...n,
      ]);
      toast(`تم إشعار ${line.commercial} والمصور ${line.photographer ?? PHOTOGRAPHES[0]}`);
    }
    if (etat === "En cours") toast(rules.consumeOnEnCours ? "خُصمت الكميات من المخزون فعلياً" : "تم بدء العمل (قاعدة الخصم معطلة)");
    if (etat === "Annulé") toast("أُرجعت الكميات بحركة عكسية");
  };

  // ---- add line ----
  const [form, setForm] = useState<{ page: string; client: string; infographe: string; technique: Technique; productId?: string; articleText: string; qty: string; urgent: boolean; remarque: string; serigraphe: string; nbCouleurs: number; sacType: string; sacTaille: string; sacCouleur: string; sacPrintColor: string; origin: "impression" | "serigraphie" }>({
    page: "Service Dz", client: "", infographe: INFOGRAPHES[0], technique: "Impression", articleText: "", qty: "", urgent: false, remarque: "", serigraphe: SERIGRAPHES[0], nbCouleurs: 1, sacType: "Plastique", sacTaille: "30/40", sacCouleur: "أبيض", sacPrintColor: "أخضر", origin: "impression",
  });
  const formProduct = productById(form.productId);
  const formQty = parseInt(form.qty || "0", 10) || 0;
  const formCons = consumptionFor(formProduct, formQty, form.nbCouleurs);
  const shortage = formCons.filter((c) => { const s = stockById(c.item); return s.qty - s.reserved < c.need; });

  const addLine = (origin: "impression" | "serigraphie") => {
    if (!form.client.trim() || !form.articleText.trim() || !formQty) { toast("أكمل: Client وArticle وQuantité"); return; }
    const today = new Date();
    const date = today.toLocaleDateString("fr-FR");
    const mKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
    const isNewClient = !clients.some((c) => normAr(c) === normAr(form.client.trim()));
    if (isNewClient) { setClients((c) => [...c, form.client.trim()]); toast("عميل جديد أُنشئ: " + form.client.trim()); }
    let productId = form.productId;
    let articleText = form.articleText;
    if (form.productId && formProduct && normAr(formProduct.name) !== normAr(form.articleText) && !formProduct.aliases.some((a) => normAr(a) === normAr(form.articleText))) articleText = formProduct.name;
    if (!productId) {
      productId = nid();
      setProducts((ps) => [...ps, { id: productId!, name: articleText, aliases: [], technique: form.technique, unit: "قطعة", bom: [], temp: true }]);
      toast("منتج مؤقت أُنشئ، بانتظار اعتماد المدير وإضافة الوصفة");
    }
    const newLine: Line = {
      id: nid(), month: mKey, date, page: form.page, client: form.client.trim(), commercial: "Reffaa",
      infographe: form.infographe, serigraphe: form.technique === "Sérigraphie" ? form.serigraphe : undefined,
      photographer: photographes[0] ?? "Nabil", technique: productId ? productById(productId)!.technique : form.technique,
      productId, articleText, qty: formQty, etat: "En attente", urgent: form.urgent, remarque: form.remarque || undefined,
      sac: form.technique === "Sérigraphie" ? { type: form.sacType, taille: form.sacTaille, couleur: form.sacCouleur, printColor: form.sacPrintColor, nbCouleurs: form.nbCouleurs } : undefined,
      origin, lastEdit: `${role} • ${now()}`,
    };
    setLines((ls) => [newLine, ...ls]);
    if (rules.reserveOnCreate) applyConsumption(newLine, "reserve", "Reffaa");
    logAudit(`${role}: طلب جديد ${newLine.articleText} × ${newLine.qty} لـ ${newLine.client} (حجز الكميات)`);
    toast("أُضيف السطر وحُجزت الكميات (En attente)");
    setForm({ ...form, client: "", articleText: "", qty: "", productId: undefined, urgent: false, remarque: "" });
  };

  const changeQty = (id: string, newQty: number) => {
    const line = lines.find((l) => l.id === id);
    if (!line || !newQty || newQty === line.qty) return;
    const diff = newQty - line.qty;
    const p = productById(line.productId);
    const cons = consumptionFor(p, Math.abs(diff), line.sac?.nbCouleurs ?? 1);
    setStock((prev) => prev.map((s) => {
      const c = cons.find((x) => x.item === s.id);
      if (!c) return s;
      return diff > 0 ? { ...s, qty: Math.max(0, s.qty - c.need) } : { ...s, qty: s.qty + c.need };
    }));
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, qty: newQty, lastEdit: `${role} • ${now()}` } : l)));
    setMoves((m) => [...cons.map((c) => ({
      id: nid(), at: now(), item: c.item, dir: (diff > 0 ? "out" : "in") as "in" | "out", qty: c.need,
      reason: `إعادة حساب تعديل الكمية (${diff > 0 ? "+" : ""}${diff}): ${line.articleText}`, lineId: id, user: role,
    })), ...m]);
    logAudit(`${role}: تعديل كمية ${line.articleText} من ${line.qty} إلى ${newQty} وإعادة حساب المخزون`);
    toast("أُعيد حساب فرق المخزون تلقائياً");
  };

  const [uploadedPhotos, setUploadedPhotos] = useState<string[]>([]);
  const [channels, setChannels] = useState(CHANNELS);
  const [infographes, setInfographes] = useState(INFOGRAPHES);
  const [serigraphes, setSerigraphes] = useState(SERIGRAPHES);
  const [photographes, setPhotographes] = useState(PHOTOGRAPHES);
  const [techniques, setTechniques] = useState<string[]>(["Impression", "UV DTF", "DTF", "UV", "Offset", "Résine/Roll up/Desk", "Flag", "Etiquette", "Sérigraphie"]);
  const [remarquePresets, setRemarquePresets] = useState(REMARQUE_PRESETS);
  const [rules, setRules] = useState({ reserveOnCreate: true, consumeOnEnCours: true, restoreOnCancel: true, reminderHours: 24 });
  const [selProduct, setSelProduct] = useState<string | null>(null);
  const chColor = (n: string) => channels.find((c) => c.name === n)?.color ?? "#94a3b8";
  const markPhoto = (id: string) => { setUploadedPhotos((u) => [...u, id]); toast("سُجلت الصور/الفيديو لهذا الطلب"); logAudit(`${role}: رفع Video/Photo (${id})`); };

  // ---- derived ----
  const months = useMemo(() => Array.from(new Set(lines.map((l) => l.month))).sort(), [lines]);
  const activeMonths = months.length ? months : ["2026-11"];
  const visibleByRole = (l: Line) => {
    if (role === "مدير" || role === "أمين مخزن") return true;
    if (role === "Commercial") return l.commercial === "Reffaa";
    if (role === "Infographe") return l.infographe === "filhaoui";
    if (role === "Sérigraphe") return l.technique === "Sérigraphie" && l.serigraphe === "Charaf";
    if (role === "مصور") return l.etat === "Finie";
    return true;
  };
  const searchMatch = (l: Line) => {
    if (!search.trim()) return true;
    const q = normAr(search);
    return [l.client, l.articleText, l.page, l.remarque ?? ""].some((f) => normAr(f).includes(q));
  };
  const carried = (l: Line) => l.month !== month && (l.etat === "En attente" || l.etat === "En cours");
  const monthLines = lines.filter((l) => visibleByRole(l) && searchMatch(l) && (search.trim() ? true : l.month === month || carried(l)));
  const serLines = lines.filter((l) => l.technique === "Sérigraphie" && visibleByRole(l) && (role === "Sérigraphe" ? true : search.trim() ? searchMatch(l) : l.month === month || carried(l)));
  const queueLines = queue.map((id) => serLines.find((l) => l.id === id)).filter(Boolean) as Line[];
  const serRest = serLines.filter((l) => !queue.includes(l.id));
  const notifList = notifs.filter((n) => n.to === (role === "Commercial" ? "Reffaa" : role === "مصور" ? (photographes[0] ?? "Nabil") : "Reffaa") || role === "مدير");
  const unread = notifList.filter((n) => !n.read).length;

  const stats = useMemo(() => {
    const base = lines.filter((l) => l.month === month || (carried(l) && false));
    return {
      newL: base.filter((l) => l.etat === "En attente").length,
      wip: base.filter((l) => l.etat === "En cours").length,
      done: base.filter((l) => l.etat === "Finie").length,
      cancel: base.filter((l) => l.etat === "Annulé").length,
      late: base.filter((l) => (l.etat === "En attente" || l.etat === "En cours") && l.urgent).length,
    };
  }, [lines, month]);

  const chartData = useMemo(() => {
    const m = lines.filter((l) => l.month === month && l.etat !== "Annulé");
    const by: Record<string, number> = {};
    m.forEach((l) => { by[l.page] = (by[l.page] ?? 0) + l.qty; });
    return Object.entries(by).map(([name, qty]) => ({ name: name.length > 14 ? name.slice(0, 13) + "…" : name, "الكمية": qty }));
  }, [lines, month]);

  const lowStock = stock.filter((s) => s.qty <= s.min);

  const moveBtn = (id: string, dir: -1 | 1) => {
    setQueue((q) => {
      const arr = [...q]; const i = arr.indexOf(id); const j = i + dir;
      if (i < 0 || j < 0 || j >= arr.length) return arr;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return arr;
    });
    logAudit(`${role}: تغيير ترتيب الطابور (${id})`);
  };

  // ===================== UI =====================
  const canEdit = ["مدير", "Commercial"].includes(role);
  const quickAdd = (origin: "impression" | "serigraphie") => !canEdit ? null : (
    <div className="mb-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-2 flex items-center gap-2 text-sm font-bold">
        <span className="rounded-lg bg-rose-100 px-2 py-0.5 text-rose-700">سطر جديد — {origin === "serigraphie" ? "Sérigraphie" : "Impression"}</span>
        <span className="text-xs font-normal text-slate-400">اكتب حرفين في Article أو Client لتظهر القائمة الذكية — Enter لإنشاء جديد</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={form.page} onChange={(e) => setForm({ ...form, page: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
          {channels.map((c) => <option key={c.name}>{c.name}</option>)}
        </select>
        <Auto items={clients.map((c) => ({ label: c }))} value={form.client} onChange={(v) => setForm({ ...form, client: v })} placeholder="Client…" allowNew />
        <select value={form.infographe} onChange={(e) => setForm({ ...form, infographe: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
          {infographes.map((i) => <option key={i}>{i}</option>)}
        </select>
        <Auto
          items={products.map((p) => ({ label: p.name, sub: `${p.technique} • ${p.unit}${p.temp ? " • منتج مؤقت" : ""}`, extra: p.aliases }))}
          value={form.articleText}
          onChange={(v) => {
            const p = products.find((x) => x.name === v || x.aliases.includes(v));
            setForm({ ...form, articleText: v, productId: p?.id, technique: p?.technique ?? form.technique });
          }}
          placeholder="Article… (اكتب cart)"
          allowNew
        />
        <input value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") addLine(origin); }} placeholder="Quantité" inputMode="numeric" className="w-24 rounded-lg border border-slate-300 px-2 py-2 text-sm" />
        <select value={form.technique} onChange={(e) => setForm({ ...form, technique: e.target.value as Technique })} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
          {techniques.map((t) => <option key={t}>{t}</option>)}
        </select>
        {form.technique === "Sérigraphie" && (
          <select value={form.serigraphe} onChange={(e) => setForm({ ...form, serigraphe: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-2 text-sm">
            {serigraphes.map((s) => <option key={s}>{s}</option>)}
          </select>
        )}
        <button onClick={() => setForm({ ...form, urgent: !form.urgent })} className={`rounded-lg border px-3 py-2 text-xs font-bold ${form.urgent ? "border-red-400 bg-red-100 text-red-700" : "border-slate-300 text-slate-500"}`}>⚠ Urgent</button>
        <Auto items={remarquePresets.map((r) => ({ label: r }))} value={form.remarque} onChange={(v) => setForm({ ...form, remarque: v })} placeholder="Remarque…" />
        {form.technique === "Sérigraphie" && (
          <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-fuchsia-200 bg-fuchsia-50 p-2">
            <span className="text-[11px] font-bold text-fuchsia-700">مواصفات الكيس:</span>
            <select value={form.sacType} onChange={(e) => setForm({ ...form, sacType: e.target.value })} className="rounded-lg border border-fuchsia-300 bg-white px-2 py-1.5 text-xs">
              {["Plastique", "Rigide", "Kraft", "TNT", "Pochette", "Sac expédition/ZIP"].map((t) => <option key={t}>{t}</option>)}
            </select>
            <select value={form.sacTaille} onChange={(e) => setForm({ ...form, sacTaille: e.target.value })} className="rounded-lg border border-fuchsia-300 bg-white px-2 py-1.5 text-xs">
              {["30/40", "20/30", "40/50", "38/45", "50/40"].map((t) => <option key={t}>{t}</option>)}
            </select>
            <input value={form.sacCouleur} onChange={(e) => setForm({ ...form, sacCouleur: e.target.value })} placeholder="لون الكيس" className="w-24 rounded-lg border border-fuchsia-300 bg-white px-2 py-1.5 text-xs" />
            <input value={form.sacPrintColor} onChange={(e) => setForm({ ...form, sacPrintColor: e.target.value })} placeholder="لون الطباعة" className="w-24 rounded-lg border border-fuchsia-300 bg-white px-2 py-1.5 text-xs" />
            <input value={form.nbCouleurs} onChange={(e) => setForm({ ...form, nbCouleurs: parseInt(e.target.value, 10) || 1 })} type="number" min={1} placeholder="عدد الألوان" className="w-24 rounded-lg border border-fuchsia-300 bg-white px-2 py-1.5 text-xs" />
          </div>
        )}
        <button onClick={() => addLine(origin)} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700">إضافة + حجز</button>
      </div>
      {formProduct && formQty > 0 && (
        <div className={`mt-3 rounded-xl border p-3 text-xs ${shortage.length ? "border-red-300 bg-red-50" : "border-emerald-300 bg-emerald-50"}`}>
          <div className="mb-1 font-bold">معاينة حية للاستهلاك (BOM: {formProduct.name})</div>
          <div className="flex flex-wrap gap-2">
            {formCons.map((c) => {
              const s = stockById(c.item);
              const short = s.qty - s.reserved < c.need;
              return (
                <span key={c.item} className={`rounded-full border px-2 py-0.5 ${short ? "border-red-400 bg-white text-red-700" : "border-emerald-300 bg-white text-emerald-800"}`}>
                  {s.name}: {fmt(c.need)} {s.unit} {short ? "⚠ نقص" : ""}
                </span>
              );
            })}
          </div>
          {shortage.length > 0 && <div className="mt-1 font-semibold text-red-700">⚠ المتاح أقل من المطلوب — يمكن للمدير السماح بالمتابعة</div>}
        </div>
      )}
    </div>
  );

  const pagesAllowed: Record<string, ("impression" | "serigraphie" | "dashboard" | "settings" | "mytasks")[]> = {
    "مدير": ["impression", "serigraphie", "dashboard", "settings", "mytasks"],
    "Commercial": ["impression", "dashboard", "mytasks"],
    "Infographe": ["impression", "mytasks"],
    "Sérigraphe": ["serigraphie", "mytasks"],
    "مصور": ["impression", "dashboard", "mytasks"],
    "أمين مخزن": ["dashboard", "mytasks"],
  };
  const allowed = pagesAllowed[role] ?? ["impression", "serigraphie", "dashboard"];
  const activePage = allowed.includes(page) ? page : allowed[0];

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 text-slate-900" style={{ fontFamily: "system-ui, 'Segoe UI', Tahoma, sans-serif" }}>
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2 sm:gap-4 sm:px-6">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 to-fuchsia-700 text-white">🖨</div>
            <div className="hidden sm:block">
              <div className="text-sm font-bold">منصة إدارة طلبات المطبعة</div>
              <div className="text-[11px] text-slate-500">نموذج حي — بيانات تجريبية</div>
            </div>
          </div>
          <nav className="flex flex-1 justify-center gap-1">
            {allowed.includes("impression") && (
              <button onClick={() => setPage("impression")} className={`rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm ${activePage === "impression" ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>Impression Numérique</button>
            )}
            {allowed.includes("serigraphie") && (
              <button onClick={() => { setPage("serigraphie"); setForm((f) => ({ ...f, technique: "Sérigraphie" })); }} className={`rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm ${activePage === "serigraphie" ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>Sérigraphie</button>
            )}
            {allowed.includes("dashboard") && (
              <button onClick={() => setPage("dashboard")} className={`rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm ${activePage === "dashboard" ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>الملخص والمخزون</button>
            )}
            {allowed.includes("mytasks") && (
              <button onClick={() => setPage("mytasks")} className={`rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm ${activePage === "mytasks" ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>مهامي</button>
            )}
            {allowed.includes("settings") && (
              <button onClick={() => setPage("settings")} className={`rounded-lg px-3 py-1.5 text-xs font-semibold sm:text-sm ${activePage === "settings" ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>⚙ الإعدادات</button>
            )}
          </nav>
          <div className="flex items-center gap-2">
            <button onClick={() => { setShowNotifs(!showNotifs); setNotifs((ns) => ns.map((n) => ({ ...n, read: true }))); }} className="relative rounded-lg px-2 py-1.5 text-lg hover:bg-slate-100">
              🔔
              {unread > 0 && <span className="absolute -top-0.5 -left-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">{unread}</span>}
            </button>
            <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold">
              {["مدير", "Commercial", "Infographe", "Sérigraphe", "مصور", "أمين مخزن"].map((r) => <option key={r}>{r}</option>)}
            </select>
          </div>
        </div>
        {showNotifs && (
          <div className="mx-auto max-w-7xl px-3 pb-3 sm:px-6">
            <div className="rounded-xl border border-slate-200 bg-white p-2 shadow">
              <div className="px-2 py-1 text-xs font-bold text-slate-500">مركز الإشعارات (Realtime + Web Push)</div>
              {notifList.length === 0 && <div className="px-2 py-3 text-sm text-slate-400">لا إشعارات</div>}
              {notifList.map((n) => (
                <div key={n.id} className="flex items-start gap-2 rounded-lg px-2 py-2 hover:bg-rose-50">
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-rose-500" />
                  <div>
                    <div className="text-sm font-semibold">{n.title} <span className="text-[11px] font-normal text-slate-400">→ {n.to} • {n.at}</span></div>
                    <div className="text-xs text-slate-600">{n.body}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-3 py-4 sm:px-6">
        {/* ============ IMPRESSION ============ */}
        {activePage === "impression" && (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
                {activeMonths.map((m) => (
                  <button key={m} onClick={() => setMonth(m)} className={`rounded-lg px-3 py-1 text-xs font-bold ${m === month && !search ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{monthLabel(m)}</button>
                ))}
              </div>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="🔎 بحث عام في كل الأشهر…" className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              <button onClick={() => toast("تم توليد ملف Excel لكل أسطر العرض الحالي (محاكاة)")} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">⬇ تصدير Excel</button>
            </div>

            {quickAdd("impression")}

            {/* Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-[900px] text-right text-xs">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>
                    {["Date", "Page", "Client", "Infographe", "Déstiner à", "Article", "Quantité", "Etat", "Video/Photo", "Remarque", ""].map((h) => (
                      <th key={h} className="whitespace-nowrap px-2 py-2 font-bold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthLines.map((l) => (
                    <tr key={l.id} className={`border-t border-slate-100 hover:bg-rose-50/40 ${l.etat === "Annulé" ? "opacity-50" : ""}`}>
                      <td className="whitespace-nowrap px-2 py-1.5">{l.date}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">
                        <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: chColor(l.page) }}>{l.page}</span>
                      </td>
                      <td className="px-2 py-1.5 font-medium">{l.client}</td>
                      <td className="px-2 py-1.5 text-slate-600">{l.infographe}</td>
                      <td className="whitespace-nowrap px-2 py-1.5">{l.technique}</td>
                      <td className="px-2 py-1.5">
                        {l.articleText}
                        {l.urgent && <span className="mr-1 rounded bg-red-100 px-1 text-[10px] font-bold text-red-700">Urgent</span>}
                        {carried(l) && l.month === month && <span className="mr-1 rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-700">مُرحَّل</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {role === "مدير" && l.etat === "En cours" ? (
                          <input type="number" defaultValue={l.qty} onBlur={(e) => changeQty(l.id, parseInt(e.target.value, 10))} className="w-20 rounded border border-blue-300 px-1 py-0.5" />
                        ) : <span className="font-bold">{fmt(l.qty)}</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        <select value={l.etat} onChange={(e) => setEtat(l.id, e.target.value as Etat)} className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${ETAT_STYLE[l.etat]}`}>
                          {["En attente", "En cours", "Finie", "Annulé"].map((e) => <option key={e}>{e}</option>)}
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        {role === "مدير" ? (
                          <select value={l.photographer ?? PHOTOGRAPHES[0]} onChange={(e) => { setLines((ls) => ls.map((x) => x.id === l.id ? { ...x, photographer: e.target.value, lastEdit: `${role} • ${now()}` } : x)); logAudit(`${role}: تعيين المصور ${e.target.value} على ${l.articleText}`); }} className="rounded border border-slate-300 px-1 py-0.5 text-[11px]">
                            {photographes.map((p) => <option key={p}>{p}</option>)}
                          </select>
                        ) : <span className="text-slate-600">{l.photographer ?? "—"}</span>}
                        {l.etat === "Finie" && (uploadedPhotos.includes(l.id)
                          ? <span className="mr-1 rounded bg-green-100 px-1 text-[10px] font-bold text-green-700">الصور جاهزة ✓</span>
                          : <button onClick={() => markPhoto(l.id)} className="mr-1 rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-700 hover:bg-amber-200">بانتظار التصوير • رفع</button>)}
                      </td>
                      <td className="max-w-[160px] truncate px-2 py-1.5 text-slate-500" title={l.lastEdit}>{l.remarque}{l.lastEdit && <span className="block text-[10px] text-slate-400">آخر تعديل: {l.lastEdit}</span>}</td>
                      <td className="px-2 py-1.5">
                        {l.technique === "Sérigraphie" && <span className="rounded bg-fuchsia-100 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-700">↔ Sérigraphie</span>}
                      </td>
                    </tr>
                  ))}
                  {monthLines.length === 0 && <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-400">لا أسطر (جرّب بحثاً آخر أو شهراً آخر)</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] text-slate-400">الأسطر غير المنتهية من الأشهر السابقة تظهر في الشهر الحالي بعلامة «مُرحَّل» بلا تكرار في قاعدة البيانات. عند Déstiner à = Sérigraphie يظهر السطر تلقائياً في صفحة Sérigraphie وتتزامن الحالة.</p>
          </>
        )}

        {/* ============ SERIGRAPHIE ============ */}
        {activePage === "serigraphie" && (
          <>
            {quickAdd("serigraphie")}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold">طابور Sérigraphie — {monthLabel(month)} <span className="text-xs font-normal text-slate-400">(ترتيب بالسحب: استعمل الأسهم ↑↓)</span></div>
              {role === "مدير" && (
                <button onClick={() => { setSeps((s) => [...s, { id: nid(), label: "فاصل جديد" }]); toast("أُضيف سطر فاصل"); }} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold">+ سطر فاصل</button>
              )}
            </div>
            <div className="space-y-2">
              {seps.map((s) => (
                <div key={s.id} className="flex items-center justify-center rounded-xl border-2 border-dashed border-amber-300 bg-amber-50 py-2 text-sm font-bold text-amber-700">▼ {s.label} ▼</div>
              ))}
              {queueLines.concat(serRest).map((l) => (
                <div key={l.id} className={`flex flex-wrap items-center gap-2 rounded-xl border bg-white p-2 shadow-sm ${l.etat === "Annulé" ? "opacity-50" : ""}`}>
                  {role === "Sérigraphe" || role === "مدير" ? (
                    <div className="flex flex-col">
                      <button onClick={() => moveBtn(l.id, -1)} className="text-[10px] leading-none text-slate-400 hover:text-rose-600">▲</button>
                      <button onClick={() => moveBtn(l.id, 1)} className="text-[10px] leading-none text-slate-400 hover:text-rose-600">▼</button>
                    </div>
                  ) : <span className="text-slate-300">≡</span>}
                  <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: chColor(l.page) }}>{l.page}</span>
                  <span className="min-w-[110px] text-sm font-bold">{l.client}</span>
                  <span className="text-sm">{l.articleText}</span>
                  {l.sac && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{l.sac.type} {l.sac.taille} • كيس {l.sac.couleur} • طباعة {l.sac.printColor} • {l.sac.nbCouleurs} لون</span>
                  )}
                  <span className="rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">× {fmt(l.qty)}</span>
                  <select value={l.serigraphe ?? SERIGRAPHES[0]} onChange={(e) => { setLines((ls) => ls.map((x) => x.id === l.id ? { ...x, serigraphe: e.target.value, lastEdit: `${role} • ${now()}` } : x)); logAudit(`${role}: تعيين ${e.target.value} على ${l.articleText}`); }} className="rounded-lg border border-slate-300 px-1.5 py-0.5 text-xs">
                    {SERIGRAPHES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <select value={l.etat} onChange={(e) => setEtat(l.id, e.target.value as Etat)} className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${ETAT_STYLE[l.etat]}`}>
                    {["En attente", "En cours", "Finie", "Annulé"].map((e) => <option key={e}>{e}</option>)}
                  </select>
                  {carried(l) && <span className="rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-700">مُرحَّل</span>}
                </div>
              ))}
              {serLines.length === 0 && <div className="rounded-xl bg-white p-8 text-center text-slate-400">لا أسطر Sérigraphie في هذا الشهر</div>}
            </div>
            <p className="mt-2 text-[11px] text-slate-400">كل سطر هنا إما أُدخل مباشرة أو جاء مربوطاً تلقائياً من صفحة Impression (Déstiner à = Sérigraphie)، والحالة متزامنة بين الصفحتين.</p>
          </>
        )}

        {/* ============ DASHBOARD ============ */}
        {activePage === "dashboard" && (
          <>
            <div className="mb-3 flex items-center gap-2">
              <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
                {activeMonths.map((m) => (
                  <button key={m} onClick={() => setMonth(m)} className={`rounded-lg px-3 py-1 text-xs font-bold ${m === month ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{monthLabel(m)}</button>
                ))}
              </div>
              <span className="text-xs text-slate-400">للقراءة والتحكم فقط</span>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                { l: "En attente", v: stats.newL, c: "bg-slate-100 text-slate-700" },
                { l: "En cours", v: stats.wip, c: "bg-blue-100 text-blue-800" },
                { l: "متأخرة (Urgent)", v: stats.late, c: "bg-red-100 text-red-700" },
                { l: "Finie", v: stats.done, c: "bg-green-100 text-green-800" },
                { l: "Annulé", v: stats.cancel, c: "bg-rose-100 text-rose-700" },
              ].map((k) => (
                <div key={k.l} className={`rounded-2xl p-3 ${k.c}`}>
                  <div className="text-2xl font-black">{k.v}</div>
                  <div className="text-xs font-semibold opacity-80">{k.l}</div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-2 text-sm font-bold">الكميات حسب القناة — {monthLabel(month)}</div>
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="الكمية" fill="#e11d48" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-2 text-sm font-bold">المخزون الحالي (المؤشر اللوني حسب الحد الأدنى)</div>
                <div className="max-h-56 overflow-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="text-slate-500"><tr><th className="px-2 py-1">الصنف</th><th className="px-2 py-1">المتاح</th><th className="px-2 py-1">محجوز</th><th className="px-2 py-1">الحد الأدنى</th></tr></thead>
                    <tbody>
                      {stock.map((s) => {
                        const state = s.qty <= s.min ? "bg-red-50" : s.qty <= s.min * 1.5 ? "bg-orange-50" : "";
                        const dot = s.qty <= s.min ? "bg-red-500" : s.qty <= s.min * 1.5 ? "bg-orange-400" : "bg-green-500";
                        return (
                          <tr key={s.id} className={`border-t border-slate-100 ${state}`}>
                            <td className="px-2 py-1.5"><span className={`mr-1 inline-block h-2 w-2 rounded-full ${dot}`} />{s.name}</td>
                            <td className="px-2 py-1.5 font-bold">{fmt(s.qty)} <span className="text-[10px] font-normal text-slate-400">{s.unit}</span></td>
                            <td className="px-2 py-1.5 text-slate-500">{fmt(s.reserved)}</td>
                            <td className="px-2 py-1.5 text-slate-400">{fmt(s.min)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {lowStock.length > 0 && (
                  <div className="mt-2 rounded-xl border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                    <b>قائمة شراء مقترحة:</b>{" "}
                    {lowStock.map((s) => `${s.name} (اطلب ${fmt(Math.max(s.min * 2 - s.qty, s.min))} ${s.unit} من ${s.supplier})`).join(" • ")}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-2 text-sm font-bold">آخر حركات المخزون (Ledger)</div>
                <div className="max-h-56 space-y-1 overflow-auto">
                  {moves.slice(0, 12).map((m) => (
                    <div key={m.id} className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs">
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold text-white ${m.dir === "out" ? "bg-red-500" : m.dir === "in" ? "bg-green-600" : m.dir === "reserve" ? "bg-blue-500" : "bg-slate-400"}`}>
                        {m.dir === "out" ? "خصم" : m.dir === "in" ? "دخول" : m.dir === "reserve" ? "حجز" : "إرجاع حجز"}
                      </span>
                      <span className="font-semibold">{stockById(m.item).name}</span>
                      <span>{fmt(m.qty)} {stockById(m.item).unit}</span>
                      <span className="truncate text-slate-400">{m.reason}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-2 text-sm font-bold">سجل التدقيق (Audit log)</div>
                <div className="max-h-56 space-y-1 overflow-auto text-xs text-slate-600">
                  {audit.map((a, i) => <div key={i} className="rounded-lg bg-slate-50 px-2 py-1.5">{a}</div>)}
                </div>
              </div>
            </div>

            {role === "مصور" && (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="mb-2 text-sm font-bold">طلبات منتهية بانتظار التصوير</div>
                {lines.filter((l) => l.etat === "Finie").map((l) => (
                  <div key={l.id} className="flex items-center justify-between border-t border-slate-100 py-2 text-sm">
                    <span>{l.client} — {l.articleText} × {fmt(l.qty)}</span>
                    <button onClick={() => toast("تم رفع Photo/Video للطلب (محاكاة)")} className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white">رفع Video/Photo</button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {/* ============ MY TASKS ============ */}
        {activePage === "mytasks" && (() => {
          const me: Record<string, string | null> = { "مدير": null, "Commercial": "Reffaa", "Infographe": "filhaoui", "Sérigraphe": "Charaf", "مصور": photographes[0] ?? "Nabil", "أمين مخزن": null };
          const meName = me[role];
          const mine = lines.filter((l) => (meName ? [l.commercial, l.infographe, l.serigraphe, l.photographer].includes(meName) : true) && l.etat !== "Annulé");
          const open = mine.filter((l) => l.etat === "En attente" || l.etat === "En cours");
          const late = open.filter((l) => l.urgent);
          const done = mine.filter((l) => l.etat === "Finie").slice(0, 10);
          const Card = ({ l }: { l: Line }) => (
            <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
              <div className="flex items-center gap-1">
                <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white" style={{ background: chColor(l.page) }}>{l.page}</span>
                {l.urgent && <span className="rounded bg-red-100 px-1 text-[10px] font-bold text-red-700">Urgent</span>}
              </div>
              <div className="mt-1 text-sm font-bold">{l.articleText} <span className="text-slate-500">× {fmt(l.qty)}</span></div>
              <div className="text-xs text-slate-500">{l.client} • {l.date}</div>
              <select value={l.etat} onChange={(e) => setEtat(l.id, e.target.value as Etat)} className={`mt-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${ETAT_STYLE[l.etat]}`}>
                {["En attente", "En cours", "Finie", "Annulé"].map((e) => <option key={e}>{e}</option>)}
              </select>
            </div>
          );
          return (
            <div>
              <div className="mb-3 text-sm font-bold">
                مهامي <span className="text-xs font-normal text-slate-400">({meName ? `بصفتي ${meName}` : `${role}: كل الأسطر`})</span>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                <div>
                  <div className="mb-2 rounded-xl bg-blue-100 px-3 py-1.5 text-sm font-bold text-blue-800">اليوم وقيد الإنجاز ({open.length})</div>
                  <div className="space-y-2">{open.map((l) => <Card key={l.id} l={l} />)}</div>
                </div>
                <div>
                  <div className="mb-2 rounded-xl bg-red-100 px-3 py-1.5 text-sm font-bold text-red-700">متأخر / Urgent ({late.length})</div>
                  <div className="space-y-2">{late.map((l) => <Card key={l.id} l={l} />)}{late.length === 0 && <div className="rounded-xl bg-white p-4 text-center text-xs text-slate-400">لا متأخرات</div>}</div>
                </div>
                <div>
                  <div className="mb-2 rounded-xl bg-green-100 px-3 py-1.5 text-sm font-bold text-green-800">منتهي حديثاً ({mine.filter((l) => l.etat === "Finie").length})</div>
                  <div className="space-y-2">{done.map((l) => <Card key={l.id} l={l} />)}</div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ============ SETTINGS ============ */}
        {activePage === "settings" && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-gradient-to-l from-rose-600 to-fuchsia-700 p-4 text-white">
              <div className="text-lg font-black">⚙ لوحة التحكم الكاملة</div>
              <div className="text-xs opacity-90">كل ما تعدله هنا ينعكس فوراً على الصفحات والنماذج والإشعارات — بلا برمجة</div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="mb-2 text-sm font-bold">القنوات (Page) وألوانها</div>
              <div className="space-y-2">
                {channels.map((c, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="color" value={c.color} onChange={(e) => setChannels(channels.map((x, j) => j === i ? { ...x, color: e.target.value } : x))} className="h-9 w-12 cursor-pointer rounded-lg border border-slate-300" />
                    <input value={c.name} onChange={(e) => setChannels(channels.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
