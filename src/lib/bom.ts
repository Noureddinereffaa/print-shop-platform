// src/lib/bom.ts — حساب الاستهلاك من وصفة المنتج (BOM)
import type { Product } from "../types";

export function consumptionFor(p: Product | undefined, qty: number, nbColors = 1) {
  if (!p) return [];
  return p.bom
    .map((b) => {
      let need = 0;
      if (b.type === "per_unit") need = qty * b.value;
      else if (b.type === "yield") need = Math.ceil(qty / Math.max(1, b.value));
      else if (b.type === "per_area") need = qty * (p.areaM2 ?? 0) * b.value;
      else need = b.value * nbColors;
      if (b.wastePct) need *= 1 + b.wastePct / 100;
      return { item: b.item, need: Math.ceil(need * 100) / 100 };
    })
    .filter((r) => r.need > 0);
}
