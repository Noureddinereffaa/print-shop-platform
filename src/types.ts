// src/types.ts — أنواع البيانات الأساسية للمنصة
export type Etat = "En attente" | "En cours" | "Finie" | "Annulé";
export type Technique = "Impression" | "UV DTF" | "DTF" | "UV" | "Offset" | "Résine/Roll up/Desk" | "Flag" | "Etiquette" | "Sérigraphie";
export type ConsType = "per_unit" | "yield" | "per_area" | "fixed";
export type MoveDir = "in" | "out" | "reserve" | "unreserve";

export interface StockItem {
  id: string; name: string; unit: string; qty: number; reserved: number; min: number; supplier: string;
}
export interface BomLine {
  item: string; type: ConsType; value: number; wastePct?: number; note?: string;
}
export interface Product {
  id: string; name: string; aliases: string[]; technique: Technique; unit: string;
  areaM2?: number; bom: BomLine[]; temp?: boolean;
}
export interface Sac {
  type: string; taille: string; couleur: string; printColor: string; nbCouleurs: number;
}
export interface Line {
  id: string; month: string; date: string; page: string; client: string; commercial: string;
  infographe?: string; serigraphe?: string; photographer?: string;
  technique: Technique; productId?: string; articleText: string; qty: number; etat: Etat;
  urgent?: boolean; remarque?: string; sac?: Sac; origin: "impression" | "serigraphie";
  needsApproval?: boolean; lastEdit?: string;
}
export interface Move {
  id: string; at: string; item: string; dir: MoveDir; qty: number; reason: string;
  lineId?: string; user: string;
}
export interface Notif { id: string; to: string; title: string; body: string; read: boolean; at: string; }
export interface SepRow { id: string; label: string; }
