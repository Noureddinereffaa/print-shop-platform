// src/data/seed.ts — بيانات البذر (من لقطات ملفي Excel، أرقام تجريبية)
import type { StockItem, Product, Line, Move, Notif, Etat, Technique } from "../types";

export const CHANNELS: { name: string; color: string }[] = [
  { name: "Service Sérigraphie", color: "#be185d" },
  { name: "Service Dz", color: "#7c3aed" },
  { name: "Zahri Taha", color: "#ec4899" },
  { name: "Salima", color: "#f9a8d4" },
  { name: "Z. Kerid", color: "#f59e0b" },
  { name: "S. Kelab", color: "#14b8a6" },
  { name: "Service Expédition", color: "#ef4444" },
];

export const INFOGRAPHES = ["filhaoui", "rihanat", "Omar"];
export const SERIGRAPHES = ["Charaf", "Omar", "Yacin"];
export const COMMERCAUX = ["Reffaa", "Salima", "Zahri Taha"];
export const PHOTOGRAPHES = ["Nabil", "Walid"];
export const CLIENTS = ["Petro Service", "Adour", "Sara Salon", "Fabrice", "Yara Cosmétique", "GARALLA", "Sondos Hsdad", "Achour Ambiance", "Imen Werbi", "Chamal"];
export const REMARQUE_PRESETS = ["BAT", "validé", "Urgent", "بعد العيد", "حجز فقط", "إعادة طباعة"];

export const STOCK: StockItem[] = [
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

export const PRODUCTS: Product[] = [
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

let idc = 100;
export const nid = () => "L" + ++idc;

const mk = (l: Partial<Line> & { articleText: string; qty: number; etat: Etat; date: string; page: string; client: string; technique: Technique }): Line => ({
  id: nid(), month: l.date!.slice(3, 5) === "11" ? "2026-11" : l.date!.slice(3, 5) === "10" ? "2026-10" : l.date!.slice(3, 5) === "09" ? "2026-09" : l.date!.slice(3, 5) === "08" ? "2026-08" : "2026-01",
  commercial: "Reffaa", origin: "impression", ...l,
} as Line);

export const SEED_LINES: Line[] = [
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

export const SEED_MOVES: Move[] = [
  { id: "m1", at: "05/11 09:12", item: "s6", dir: "reserve", qty: 500, reason: "حجز: Sac plastique 30/40 × 500", lineId: "L101", user: "Reffaa" },
  { id: "m2", at: "05/11 10:03", item: "s6", dir: "out", qty: 500, reason: "خصم: بدء En cours", lineId: "L101", user: "Charaf" },
  { id: "m3", at: "04/11 14:20", item: "s2", dir: "out", qty: 44, reason: "خصم: 1000 بطاقة ÷ 24 + هدر 5%", lineId: "L102", user: "filhaoui" },
];

export const SEED_NOTIFS: Notif[] = [
  { id: "n1", to: "Reffaa", title: "الطلب جاهز للتسليم", body: "Adour — Carte de visite recto × 1000", read: false, at: "اليوم 11:20" },
  { id: "n2", to: "Nabil", title: "طلب منتهٍ بانتظار التصوير", body: "Adour — Carte de visite recto × 1000", read: false, at: "اليوم 11:20" },
];
