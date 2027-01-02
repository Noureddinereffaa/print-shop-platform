// lib/bomEngine.ts — محرك وصفات الاستهلاك BOM الموحّد (معاينة + حجز + خصم + إرجاع + هدر فعلي)
import { supabase } from "@/lib/supabase";
import { Etat, StockRow, fmtNum, matchStockBag, normText, StockMoveInput, applyStockMoves } from "@/lib/shop";

export interface BomRequirement {
  stock_item_id: string;
  stock_item_name: string;
  unit: string;
  need: number;
  on_hand: number;
  available: number;
  min_qty: number;
  shortage: number;
  source: "bom" | "bag";
}

export interface BomCatalogCache {
  variants: { id: string; product_id: string }[];
  versions: { id: string; variant_id: string }[];
  lines: { id: string; bom_version_id: string; stock_item_id: string; consumption_type: string; value: number; waste_pct: number }[];
  aliases: { product_id: string; alias: string }[];
  products: { id: string; name: string; area_m2: number | null }[];
}

export async function loadBomCatalogCache(): Promise<BomCatalogCache> {
  const [{ data: variants }, { data: versions }, { data: lines }, { data: aliases }, { data: products }] = await Promise.all([
    supabase.from("product_variants").select("id, product_id"),
    supabase.from("bom_versions").select("id, variant_id").eq("active", true),
    supabase.from("bom_lines").select("id, bom_version_id, stock_item_id, consumption_type, value, waste_pct"),
    supabase.from("product_aliases").select("product_id, alias"),
    supabase.from("products").select("id, name, area_m2"),
  ]);
  return {
    variants: variants ?? [],
    versions: versions ?? [],
    lines: lines ?? [],
    aliases: aliases ?? [],
    products: products ?? [],
  };
}

export function resolveProductId(
  cache: BomCatalogCache,
  explicitProductId: string | null | undefined,
  articleText: string
): string | null {
  if (explicitProductId) return explicitProductId;
  const k = normText(articleText);
  if (!k) return null;

  // 1) مطابقة دقيقة أو جزئية للاختصارات الشائعة (product_aliases)
  let bestAlias: { product_id: string; len: number } | null = null;
  for (const a of cache.aliases) {
    const ak = normText(a.alias);
    if (ak && k.includes(ak)) {
      if (!bestAlias || ak.length > bestAlias.len) bestAlias = { product_id: a.product_id, len: ak.length };
    }
  }
  if (bestAlias) return bestAlias.product_id;

  // 2) مطابقة باسم المنتج
  for (const p of cache.products) {
    const pk = normText(p.name);
    if (pk && (k === pk || k.includes(pk))) return p.id;
  }
  return null;
}

export function computeBomRequirements({
  cache,
  stockItems,
  productId,
  articleText,
  quantite,
  technique,
  sacSpecs,
  explicitStockItemId,
  nbCouleurs = 1,
}: {
  cache: BomCatalogCache;
  stockItems: StockRow[];
  productId?: string | null;
  articleText: string;
  quantite: number;
  technique: string;
  sacSpecs?: any;
  explicitStockItemId?: string | null;
  nbCouleurs?: number;
}): { bomVersionId: string | null; requirements: BomRequirement[] } {
  const qty = Number(quantite ?? 0);
  if (qty <= 0) return { bomVersionId: null, requirements: [] };

  const stockMap = new Map(stockItems.map((s) => [s.id, s]));
  const reqMap = new Map<string, BomRequirement>();

  const addReq = (itemId: string, needRaw: number, source: "bom" | "bag") => {
    const item = stockMap.get(itemId);
    if (!item) return;
    const need = Math.ceil(needRaw * 1000) / 1000;
    if (need <= 0) return;
    const prev = reqMap.get(itemId);
    const totalNeed = Math.ceil(((prev?.need ?? 0) + need) * 1000) / 1000;
    reqMap.set(itemId, {
      stock_item_id: itemId,
      stock_item_name: item.name,
      unit: item.unit,
      need: totalNeed,
      on_hand: item.on_hand,
      available: item.available,
      min_qty: Number(item.min_qty ?? 0),
      shortage: Math.max(0, totalNeed - item.available),
      source,
    });
  };

  // أ) وصفة BOM من الكتالوج (تعمل على Impression وغيرها)
  const resolvedPid = resolveProductId(cache, productId, articleText);
  let bomVersionId: string | null = null;
  if (resolvedPid) {
    const prod = cache.products.find((p) => p.id === resolvedPid);
    const prodVariants = cache.variants.filter((v) => v.product_id === resolvedPid).map((v) => v.id);
    const activeVer = cache.versions.find((ver) => prodVariants.includes(ver.variant_id));
    if (activeVer) {
      bomVersionId = activeVer.id;
      const bLines = cache.lines.filter((bl) => bl.bom_version_id === activeVer.id);
      for (const bl of bLines) {
        let need = 0;
        const val = Number(bl.value || 0);
        if (bl.consumption_type === "per_unit") need = qty * val;
        else if (bl.consumption_type === "per_n_units") need = Math.ceil(qty / Math.max(1, val));
        else if (bl.consumption_type === "per_area") need = qty * Number(prod?.area_m2 ?? 1) * val;
        else need = val * Math.max(1, nbCouleurs);
        if (bl.waste_pct) need *= 1 + Number(bl.waste_pct) / 100;
        addReq(bl.stock_item_id, need, "bom");
      }
    }
  }

  // ب) مطابقة أكياس السيريغرافي (إن كانت التقنية Sérigraphie)
  if (technique === "Sérigraphie") {
    const bag =
      (explicitStockItemId ? stockMap.get(explicitStockItemId) : null) ??
      matchStockBag(stockItems, articleText, sacSpecs);
    if (bag && !reqMap.has(bag.id)) {
      addReq(bag.id, qty, "bag");
    }
  }

  return { bomVersionId, requirements: Array.from(reqMap.values()) };
}

export async function reserveBomForLine({
  lineId,
  customerName,
  articleText,
  requirements,
  userId,
}: {
  lineId: string;
  customerName: string;
  articleText: string;
  requirements: BomRequirement[];
  userId: string | null;
}) {
  if (!requirements.length) return;
  const moves: StockMoveInput[] = requirements.map((r) => ({
    item_id: r.stock_item_id,
    direction: "adjust",
    qty: r.need,
    reason: `RESERVE: ${customerName} — ${articleText} (line:${lineId})`,
    order_line_id: lineId,
    user_id: userId,
  }));
  await applyStockMoves(moves, { allowNegative: true });
}

export async function syncAllStockForLineEtat({
  line,
  newEtat,
  requirements,
  userId,
  isManager,
  actualWaste,
}: {
  line: any;
  newEtat: Etat;
  requirements: BomRequirement[];
  userId: string | null;
  isManager: boolean;
  actualWaste?: { itemId: string; qty: number }[];
}): Promise<{ ok: boolean; warning?: string }> {
  if (!requirements.length && (!actualWaste || !actualWaste.length)) return { ok: true };

  const attrs = { ...(line.attributes ?? {}) };
  const lineTag = `line:${line.id}`;
  const wasReserved = Boolean(attrs.stock_reserved);
  const wasDeducted = Boolean(attrs.stock_deducted);
  const warnings: string[] = [];

  if ((newEtat === "imprime" || newEtat === "en_cours" || newEtat === "finie") && !wasDeducted) {
    // التحقق من توفر جميع الخامات قبل الخصم
    const lacking = requirements.filter((r) => r.on_hand < r.need);
    if (lacking.length > 0 && !isManager) {
      return {
        ok: false,
        warning: `رصيد غير كافٍ: ${lacking.map((x) => `${x.stock_item_name} (متاح ${fmtNum(x.on_hand)} / مطلوب ${fmtNum(x.need)})`).join("، ")}. تواصل مع المدير.`,
      };
    }

    const moves: StockMoveInput[] = [];
    if (wasReserved) {
      for (const r of requirements) {
        moves.push({
          item_id: r.stock_item_id,
          direction: "adjust",
          qty: r.need,
          reason: `RESERVE_RELEASE: ${lineTag}`,
          order_line_id: line.id,
          user_id: userId,
        });
      }
      attrs.stock_reserved = false;
    }
    // خصم كل الخامات المطلوبة (بما فيها المتأخرة الناقصة عند تجاوز المدير) في معاملة واحدة
    for (const r of requirements) {
      moves.push({
        item_id: r.stock_item_id,
        direction: "out",
        qty: r.need,
        reason: r.on_hand < r.need
          ? `خصم إنتاج مع تجاوز نقص (${r.source === "bom" ? "BOM" : "كيس"}): ${line.article_text} (${lineTag})`
          : `خصم إنتاج (${r.source === "bom" ? "BOM" : "كيس"}): ${line.article_text} (${lineTag})`,
        order_line_id: line.id,
        user_id: userId,
      });
    }

    const res = await applyStockMoves(moves, { allowNegative: isManager });
    if (!res.ok) {
      if (res.shortages && res.shortages.length > 0) {
        const names = res.shortages
          .map((s) => requirements.find((r) => r.stock_item_id === s.item_id)?.stock_item_name ?? s.item_id)
          .join("، ");
        return { ok: false, warning: `رصيد غير كافٍ أثناء الخصم: ${names}. تواصل مع المدير.` };
      }
      return { ok: false, warning: res.error };
    }
    attrs.stock_deducted = true;
    attrs.stock_shortage = lacking.length
      ? lacking.map((x) => ({ item_id: x.stock_item_id, name: x.stock_item_name, shortage: Math.ceil((x.need - x.on_hand) * 1000) / 1000 }))
      : null;

    // تنبيه المديرين تلقائياً إذا نزل أحد الأصناف المخصومة تحت الحد الأدنى
    const newlyLow = requirements.filter((r) => r.on_hand - r.need <= r.min_qty && r.min_qty > 0);
    if (newlyLow.length > 0 && typeof fetch !== "undefined") {
      supabase
        .from("users")
        .select("id")
        .eq("role", "manager")
        .eq("active", true)
        .then(({ data: mgrs }) => {
          const ids = (mgrs ?? []).map((m: any) => m.id);
          if (ids.length === 0) return;
          fetch("/api/push/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userIds: ids,
              title: `تنبيه نقص مخزون (${newlyLow.length})`,
              body: newlyLow.map((x) => `${x.stock_item_name}: المتبقي ~${fmtNum(Math.max(0, x.on_hand - x.need))}`).join(" • "),
              link: "/dashboard",
              tag: "stock-low-live",
            }),
          }).catch(() => {});
        });
    }
    if (lacking.length > 0) {
      warnings.push(`تجاوز مدير للنقص في: ${lacking.map((x) => x.stock_item_name).join("، ")}`);
    }
    await supabase.from("order_lines").update({ attributes: attrs }).eq("id", line.id);
  }

  if (newEtat === "finie" && actualWaste && actualWaste.length > 0) {
    const validWaste = actualWaste.filter((w) => w.qty > 0);
    if (validWaste.length > 0) {
      const res = await applyStockMoves(
        validWaste.map((w) => ({
          item_id: w.itemId,
          direction: "out" as const,
          qty: w.qty,
          reason: `هدر فعلي عند الإنهاء: ${line.article_text} (${lineTag})`,
          order_line_id: line.id,
          user_id: userId,
        })),
        { allowNegative: true }
      );
      if (!res.ok) warnings.push(`تعذر خصم الهدر: ${res.error}`);
    }
  }

  if (newEtat === "annule") {
    const moves: StockMoveInput[] = [];
    if (wasReserved) {
      for (const r of requirements) {
        moves.push({
          item_id: r.stock_item_id,
          direction: "adjust",
          qty: r.need,
          reason: `RESERVE_RELEASE: إلغاء ${lineTag}`,
          order_line_id: line.id,
          user_id: userId,
        });
      }
      attrs.stock_reserved = false;
    }
    if (wasDeducted) {
      for (const r of requirements) {
        moves.push({
          item_id: r.stock_item_id,
          direction: "in",
          qty: r.need,
          reason: `إرجاع إلغاء: ${line.article_text} (${lineTag})`,
          order_line_id: line.id,
          user_id: userId,
        });
      }
      attrs.stock_deducted = false;
      attrs.stock_shortage = null;
    }
    if (moves.length) {
      const res = await applyStockMoves(moves, { allowNegative: true });
      if (!res.ok) return { ok: false, warning: res.error };
    }
    await supabase.from("order_lines").update({ attributes: attrs }).eq("id", line.id);
  }

  return { ok: true, warning: warnings.length ? warnings.join(" • ") : undefined };
}
