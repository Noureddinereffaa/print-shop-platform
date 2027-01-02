"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/me";
import SmartInput, { SmartOption } from "@/components/SmartInput";
import DestinationColorSelect from "@/components/DestinationColorSelect";
import {
  Etat,
  TECHNIQUES,
  ENVOYER_POUR_DEFAULT,
  REMARQUE_PRESETS,
  SAC_FAMILIES,
  SAC_DIMS,
  SAC_COLORS,
  mergeUnifiedDestinations,
  parseSacSpecs,
  parseQtyInput,
  matchStockBag,
  loadStockWithBalances,
  StockRow,
  fmtNum,
} from "@/lib/shop";
import {
  BomCatalogCache,
  computeBomRequirements,
  loadBomCatalogCache,
  reserveBomForLine,
  syncAllStockForLineEtat,
} from "@/lib/bomEngine";
import { syncTasksForCreatedLines } from "@/lib/taskEngine";

export interface AppendOrderTarget {
  orderId: string;
  customerName: string;
  channelName: string;
  date: string;
  infographeId?: string | null;
  photographerId?: string | null;
  etat?: Etat;
  remarque?: string | null;
  montage?: boolean;
}

export interface EditOrderTarget {
  orderId: string;
  createdByAccountId?: string | null;
  channelId: string;
  customerId: string | null;
  customerName: string;
  date: string;
  dueDate: string;
  infographeId: string;
  photographerId: string;
  remarque: string;
  montage: boolean;
  urgent: boolean;
  lines: any[];
}

interface LineDraft {
  id?: string;
  product_id: string | null;
  article_text: string;
  quantite_raw: string;
  technique: string;
  serigraphe_id: string;
  details: string;
  remarque: string;
  mockup_file: File | null;
  mockup_preview: string;
  sac_family: string;
  sac_dim: string;
  sac_color: string;
  sac_rv: boolean;
  sac_nb_colors: number;
  print_colors_text: string;
}

const emptyLine = (defaultTech: string): LineDraft => ({
  product_id: null,
  article_text: "",
  quantite_raw: "1",
  technique: defaultTech,
  serigraphe_id: "",
  details: "",
  remarque: "",
  mockup_file: null,
  mockup_preview: "",
  sac_family: "",
  sac_dim: "",
  sac_color: "",
  sac_rv: false,
  sac_nb_colors: 1,
  print_colors_text: "",
});

export default function QuickOrderDrawer({
  open,
  origin,
  appendToOrder,
  editOrder,
  onClose,
  onSaved,
}: {
  open: boolean;
  origin: "impression" | "serigraphie";
  appendToOrder?: AppendOrderTarget | null;
  editOrder?: EditOrderTarget | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const defaultTech = origin === "serigraphie" ? "Sérigraphie" : "Impression";
  const [me, setMe] = useState<any | null>(null);
  const [channels, setChannels] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [envOptions, setEnvOptions] = useState<string[]>(ENVOYER_POUR_DEFAULT);
  const [techOptions, setTechOptions] = useState<string[]>([...TECHNIQUES]);
  const [sacFamilies, setSacFamilies] = useState<string[]>([...SAC_FAMILIES]);
  const [sacDims, setSacDims] = useState<string[]>([...SAC_DIMS]);
  const [sacColors, setSacColors] = useState<string[]>([...SAC_COLORS]);
  const [quickAddSac, setQuickAddSac] = useState<{ lineIdx: number; kind: "family" | "dim" | "color" } | null>(null);
  const [quickAddSacVal, setQuickAddSacVal] = useState("");
  const [quickAddSacSaving, setQuickAddSacSaving] = useState(false);
  const [stockItems, setStockItems] = useState<StockRow[]>([]);
  const [bomCache, setBomCache] = useState<BomCatalogCache | null>(null);
  const [cats, setCats] = useState<{ name: string; count: number }[]>([]);
  const [catOpen, setCatOpen] = useState<{ idx: number; cat: string } | null>(null);
  const [catItems, setCatItems] = useState<any[]>([]);

  // حقول الزبون الموحدة (تُدخل مرة واحدة للزبون)
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [channelId, setChannelId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [infographeId, setInfographeId] = useState("");
  const [photographerId, setPhotographerId] = useState("");
  const [orderRemarque, setOrderRemarque] = useState("");
  const [montage, setMontage] = useState(false);
  const [urgent, setUrgent] = useState(false);

  const [lines, setLines] = useState<LineDraft[]>([emptyLine(defaultTech)]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [savedBanner, setSavedBanner] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editOrder) {
      setCustomerName(editOrder.customerName);
      setCustomerId(editOrder.customerId);
      setChannelId(editOrder.channelId);
      setDate(editOrder.date || new Date().toISOString().slice(0, 10));
      setDueDate(editOrder.dueDate || "");
      setInfographeId(editOrder.infographeId || "");
      setPhotographerId(editOrder.photographerId || "");
      setOrderRemarque(editOrder.remarque || "");
      setMontage(Boolean(editOrder.montage));
      setUrgent(Boolean(editOrder.urgent));
      setLines(
        editOrder.lines.length > 0
          ? editOrder.lines.map((r: any) => ({
              id: r.id,
              product_id: r.product_id ?? null,
              article_text: r.article_text ?? "",
              quantite_raw: String(r.qty_detail ?? r.quantite ?? "1"),
              technique: r.technique || r.external_jobs?.[0]?.destination || r.attributes?.envoyer_pour || defaultTech,
              serigraphe_id: r.serigraphe_id ?? "",
              details: r.details ?? "",
              remarque: r.remarque ?? "",
              mockup_file: null,
              mockup_preview: "",
              sac_family: r.attributes?.sac?.family ?? "",
              sac_dim: r.attributes?.sac?.dimension ?? "",
              sac_color: r.attributes?.sac?.color ?? "",
              sac_rv: Boolean(r.attributes?.sac?.recto_verso),
              sac_nb_colors: Number(r.attributes?.sac?.nb_couleurs ?? 1),
              print_colors_text: Array.isArray(r.attributes?.sac?.print_colors)
                ? r.attributes.sac.print_colors.join(" + ")
                : String(r.attributes?.sac?.print_colors_text ?? ""),
            }))
          : [emptyLine(defaultTech)]
      );
    } else {
      setLines([emptyLine(defaultTech)]);
      setCustomerName(appendToOrder?.customerName ?? "");
      setCustomerId(null);
      setDate(appendToOrder?.date ?? new Date().toISOString().slice(0, 10));
      setDueDate("");
      setInfographeId(appendToOrder?.infographeId ?? "");
      setPhotographerId(appendToOrder?.photographerId ?? "");
      setOrderRemarque(appendToOrder?.remarque ?? "");
      setMontage(Boolean(appendToOrder?.montage));
      setUrgent(false);
    }
    setErr("");
    setSavedBanner("");

    (async () => {
      const [u, ch, us, stEnv, stTech, stFam, stDim, stCol, prods, stItems, bCache] = await Promise.all([
        getMe(),
        supabase.from("channels").select("*").eq("active", true).order("name"),
        supabase.from("users").select("id, name, role").eq("active", true).order("name"),
        supabase.from("settings").select("value").eq("key", "envoyer_pour").maybeSingle(),
        supabase.from("settings").select("value").eq("key", "techniques").maybeSingle(),
        supabase.from("settings").select("value").eq("key", "sac_families").maybeSingle(),
        supabase.from("settings").select("value").eq("key", "sac_dims").maybeSingle(),
        supabase.from("settings").select("value").eq("key", "sac_colors").maybeSingle(),
        supabase.from("products").select("category"),
        loadStockWithBalances(),
        loadBomCatalogCache(),
      ]);
      setBomCache(bCache);
      setMe(u);
      const allowed: string[] | null =
        Array.isArray(u?.allowed_channel_ids) && u.allowed_channel_ids.length > 0
          ? u.allowed_channel_ids
          : null;
      const chList = (ch.data ?? []).filter((c: any) => !allowed || allowed.includes(c.id));
      setChannels(chList);
      if (!editOrder && chList.length) {
        const pref =
          origin === "serigraphie"
            ? chList.find((c: any) => c.name === "Service Sérigraphie")
            : chList.find((c: any) => c.name === "Service Dz");
        setChannelId((pref ?? chList[0]).id);
      }
      setUsers(us.data ?? []);
      if (stEnv.data?.value?.options) setEnvOptions(stEnv.data.value.options);
      if (stTech.data?.value?.options) setTechOptions(stTech.data.value.options);
      if (Array.isArray(stFam.data?.value?.options)) setSacFamilies(stFam.data.value.options);
      if (Array.isArray(stDim.data?.value?.options)) setSacDims(stDim.data.value.options);
      if (Array.isArray(stCol.data?.value?.options)) setSacColors(stCol.data.value.options);
      setStockItems(stItems);

      const map = new Map<string, number>();
      for (const p of prods.data ?? []) {
        const c = p.category || "أخرى";
        map.set(c, (map.get(c) ?? 0) + 1);
      }
      setCats(
        Array.from(map.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
      );
    })();
  }, [open, origin, defaultTech, appendToOrder]);

  if (!open) return null;

  const isManager = Boolean(me?.permissions?.see_costs ?? me?.role === "manager");
  const canOverrideStock = Boolean(me?.permissions?.override_stock ?? me?.role === "manager");
  const infographes = users.filter((u) => u.role === "infographe" || u.role === "manager");
  const serigraphes = users.filter((u) => u.role === "serigraphe");
  const photographers = users.filter((u) => u.role === "photographer");

  const fetchCustomers = async (q: string): Promise<SmartOption[]> => {
    const query = supabase.from("customers").select("id, name, phone").order("name").limit(10);
    const { data } = q.trim() ? await query.ilike("name", `%${q.trim()}%`) : await query;
    return (data ?? []).map((c: any) => ({ id: c.id, title: c.name, subtitle: c.phone ?? undefined, raw: c }));
  };

  const fetchProducts = async (q: string): Promise<SmartOption[]> => {
    const query = supabase
      .from("products")
      .select("id, name, category, default_technique, unit, attributes_json")
      .order("name")
      .limit(10);
    const { data } = q.trim() ? await query.ilike("name", `%${q.trim()}%`) : await query;
    return (data ?? []).map((p: any) => {
      const a = p.attributes_json ?? {};
      const costPart = isManager && a.sous_traitant_cost ? ` • ${a.sous_traitant_cost} دج` : "";
      const minPart = a.min_qty ? ` • min ${a.min_qty}` : "";
      return {
        id: p.id,
        title: p.name,
        subtitle: `${p.category ?? p.default_technique}${minPart}${costPart}`,
        raw: p,
      };
    });
  };

  const openCategory = async (idx: number, cat: string) => {
    setCatOpen({ idx, cat });
    const { data } = await supabase.from("products").select("*").eq("category", cat).order("name");
    setCatItems(data ?? []);
  };

  const setLine = (i: number, patch: Partial<LineDraft>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const handleArticleChange = (i: number, val: string) => {
    const parsed = parseSacSpecs(val);
    setLine(i, {
      article_text: val,
      product_id: null,
      ...(parsed.family ? { sac_family: parsed.family } : {}),
      ...(parsed.dimension ? { sac_dim: parsed.dimension } : {}),
      ...(parsed.color ? { sac_color: parsed.color } : {}),
      sac_rv: Boolean(parsed.recto_verso),
      sac_nb_colors: parsed.nb_couleurs ?? 1,
    });
  };

  const saveOrder = async (keepOpenForNext: boolean) => {
    setErr("");
    setSavedBanner("");
    if (!appendToOrder) {
      if (!customerName.trim()) return setErr("أدخل اسم العميل");
      if (!channelId) return setErr("اختر القناة (Page)");
    }
    const valid = lines.filter((l) => l.article_text.trim());
    if (!valid.length) return setErr("أضف منتجاً واحداً على الأقل");

    setSaving(true);
    try {
      const effectiveCustomer = appendToOrder?.customerName ?? customerName.trim();
      const effectiveDate = appendToOrder?.date ?? date;

      const resolveCustomerId = async () => {
        if (customerId && (!editOrder || effectiveCustomer === editOrder.customerName)) return customerId;
        const safeCustPattern = effectiveCustomer.replace(/[\\%_]/g, "\\$&");
        const { data: ex, error: exErr } = await supabase
          .from("customers")
          .select("id")
          .ilike("name", safeCustPattern)
          .limit(1)
          .maybeSingle();
        if (exErr) throw exErr;
        if (ex) return ex.id;
        const { data: created, error: ce } = await supabase
          .from("customers")
          .insert({ name: effectiveCustomer })
          .select("id")
          .single();
        if (ce) throw ce;
        return created.id;
      };

      let targetOrderId = editOrder?.orderId ?? appendToOrder?.orderId ?? "";
      if (editOrder) {
        const isAdminOrEditOthers = Boolean(
          me?.is_admin || me?.account?.group_type === "admin" || me?.permissions?.edit_others_orders
        );
        if (!isAdminOrEditOthers && (!editOrder.createdByAccountId || editOrder.createdByAccountId !== me?.account?.id)) {
          throw new Error("لا يمكنك تعديل طلب أدخله مستخدم آخر");
        }
        const cid = await resolveCustomerId();
        const { error: oe } = await supabase
          .from("orders")
          .update({
            date: effectiveDate,
            due_date: dueDate || null,
            channel_id: channelId,
            customer_id: cid,
            photographer_id: photographerId || null,
            priority: urgent ? "urgent" : "normal",
            notes: orderRemarque.trim() || null,
          })
          .eq("id", editOrder.orderId);
        if (oe) throw oe;

        const keptIds = new Set(valid.map((l) => l.id).filter(Boolean) as string[]);
        const removedIds = editOrder.lines.map((r: any) => r.id).filter((id: string) => !keptIds.has(id));
        if (removedIds.length > 0) {
          const { error: de } = await supabase.from("order_lines").delete().in("id", removedIds);
          if (de) throw de;
        }
      } else if (!targetOrderId) {
        const cid = await resolveCustomerId();
        const { data: order, error: oe } = await supabase
          .from("orders")
          .insert({
            date: effectiveDate,
            due_date: dueDate || null,
            channel_id: channelId,
            customer_id: cid,
            commercial_id: me?.id ?? "00000000-0000-4000-8000-000000000001",
            created_by_account_id: me?.account?.id ?? null,
            photographer_id: photographerId || null,
            priority: urgent ? "urgent" : "normal",
            etat: "en_attente",
            notes: orderRemarque.trim() || null,
          })
          .select("id")
          .single();
        if (oe) throw oe;
        targetOrderId = order.id;
      }

      const createdLines: any[] = [];
      for (const l of valid) {
        const cleanArticle = l.article_text.trim();
        let resolvedProductId = l.product_id;
        if (!resolvedProductId) {
          const safeProdPattern = cleanArticle.replace(/[\\%_]/g, "\\$&");
          const { data: exProd, error: prodLookErr } = await supabase
            .from("products")
            .select("id")
            .ilike("name", safeProdPattern)
            .limit(1)
            .maybeSingle();
          if (prodLookErr) throw prodLookErr;
          if (exProd) {
            resolvedProductId = exProd.id;
          } else {
            const { data: createdProd, error: pe } = await supabase
              .from("products")
              .insert({
                name: cleanArticle,
                default_technique: l.technique || defaultTech,
                unit: "pcs",
                category: l.technique || (origin === "serigraphie" ? "Sérigraphie" : "Impression"),
                status: "approved",
              })
              .select("id")
              .single();
            if (pe) throw pe;
            resolvedProductId = createdProd.id;
          }
        }

        const { qty, detail } = parseQtyInput(l.quantite_raw);
        const isSer = origin === "serigraphie" || l.technique === "Sérigraphie";
        const parsedPrintColors = l.print_colors_text
          .split(/[,،+]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const sacObj = isSer
          ? {
              family: l.sac_family || null,
              dimension: l.sac_dim || null,
              color: l.sac_color || null,
              recto_verso: l.sac_rv,
              nb_couleurs: parsedPrintColors.length > 0 ? parsedPrintColors.length : l.sac_nb_colors,
              print_colors: parsedPrintColors,
            }
          : null;
        const matchedBag = isSer ? matchStockBag(stockItems, cleanArticle, sacObj) : null;
        const bomRes = bomCache
          ? computeBomRequirements({
              cache: bomCache,
              stockItems,
              productId: resolvedProductId,
              articleText: cleanArticle,
              quantite: qty,
              technique: l.technique,
              sacSpecs: sacObj,
              explicitStockItemId: matchedBag?.id ?? null,
              nbCouleurs: l.sac_nb_colors,
            })
          : { bomVersionId: null, requirements: [] };

        const isExternalDest = envOptions.includes(l.technique);
        const baseAttrs: any = {};
        if (isExternalDest) baseAttrs.envoyer_pour = l.technique;
        if (sacObj) baseAttrs.sac = sacObj;
        if (matchedBag) baseAttrs.stock_item_id = matchedBag.id;
        if (bomRes.requirements.length > 0) baseAttrs.stock_reserved = true;

        let primaryLine: any;
        if (editOrder && l.id) {
          const { data: updatedLine, error: ue } = await supabase
            .from("order_lines")
            .update({
              product_id: resolvedProductId,
              bom_version_id: bomRes.bomVersionId,
              article_text: cleanArticle,
              quantite: qty,
              qty_detail: detail,
              technique: l.technique,
              infographe_id: infographeId || null,
              serigraphe_id: isSer ? l.serigraphe_id || null : null,
              photographer_id: photographerId || null,
              design_state: infographeId ? "wip" : "none",
              montage_state: montage ? "montage" : null,
              details: l.details.trim() || null,
              remarque: l.remarque.trim() || null,
              attributes: baseAttrs,
            })
            .eq("id", l.id)
            .select("*")
            .single();
          if (ue) throw ue;
          primaryLine = updatedLine;
        } else {
          const { data: insertedLine, error: le } = await supabase
            .from("order_lines")
            .insert({
              order_id: targetOrderId,
              product_id: resolvedProductId,
              bom_version_id: bomRes.bomVersionId,
              article_text: cleanArticle,
              quantite: qty,
              qty_detail: detail,
              technique: l.technique,
              origin,
              etat: "en_attente",
              infographe_id: infographeId || null,
              serigraphe_id: origin === "serigraphie" ? l.serigraphe_id || null : null,
              photographer_id: photographerId || null,
              design_state: infographeId ? "wip" : "none",
              montage_state: montage ? "montage" : null,
              details: l.details.trim() || null,
              remarque: l.remarque.trim() || null,
              attributes: baseAttrs,
            })
            .select("*")
            .single();
          if (le) throw le;
          primaryLine = insertedLine;

          if (isExternalDest) {
            await supabase.from("external_jobs").insert({
              order_line_id: primaryLine.id,
              destination: l.technique,
              sent_date: effectiveDate,
            });
          }
        }

        if (l.mockup_file) {
          const safeName = l.mockup_file.name.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9._-]/g, "");
          const path = `${primaryLine.id}/${Date.now()}-${safeName || "mockup.png"}`;
          const { error: upErr } = await supabase.storage.from("assets").upload(path, l.mockup_file, { upsert: true });
          if (!upErr) {
            const { data: pub } = supabase.storage.from("assets").getPublicUrl(path);
            await supabase.from("assets").insert({
              order_line_id: primaryLine.id,
              kind: "mockup",
              file_url: pub.publicUrl,
              uploaded_by: me?.id ?? null,
            });
          }
        }

        let targetLine = primaryLine;
        if (!editOrder && origin === "impression" && l.technique === "Sérigraphie") {
          const { data: linkedSer, error: se } = await supabase
            .from("order_lines")
            .insert({
              order_id: targetOrderId,
              parent_line_id: primaryLine.id,
              product_id: resolvedProductId,
              bom_version_id: bomRes.bomVersionId,
              article_text: cleanArticle,
              quantite: qty,
              qty_detail: detail,
              technique: "Sérigraphie",
              origin: "serigraphie",
              etat: "en_attente",
              infographe_id: infographeId || null,
              serigraphe_id: l.serigraphe_id || null,
              photographer_id: photographerId || null,
              design_state: infographeId ? "wip" : "none",
              montage_state: montage ? "montage" : null,
              details: l.details.trim() || null,
              remarque: l.remarque.trim() || orderRemarque.trim() || null,
              attributes: baseAttrs,
            })
            .select("*")
            .single();
          if (se) throw se;
          targetLine = linkedSer;
        }
        createdLines.push(targetLine);

        if (bomRes.requirements.length > 0 && qty > 0) {
          await reserveBomForLine({
            lineId: targetLine.id,
            customerName: effectiveCustomer,
            articleText: cleanArticle,
            requirements: bomRes.requirements,
            userId: me?.id ?? null,
          });
        }
      }

      if (createdLines.length > 0) {
        await syncTasksForCreatedLines(supabase, {
          orderId: targetOrderId,
          customerName: effectiveCustomer,
          priority: urgent ? "urgent" : "normal",
          infographeId: infographeId || null,
          lines: createdLines,
        });
      }

      // إشعارات فورية للمعيّنين عند إنشاء طلب (لا يُرسل إشعار Vidéographe إلا عند إتمام الطلب كاملاً)
      const notifyTargets = new Set<string>();
      if (infographeId) notifyTargets.add(infographeId);
      valid.forEach((l) => {
        if (l.serigraphe_id) notifyTargets.add(l.serigraphe_id);
      });
      if (notifyTargets.size > 0) {
        fetch("/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userIds: Array.from(notifyTargets),
            title: `${urgent ? "🔥 طلب عاجل" : "طلب جديد"}: ${effectiveCustomer}`,
            body: `${valid.length} صنف — ${valid[0].article_text}`,
            link: origin === "serigraphie" ? "/serigraphie" : "/impression",
          }),
        }).catch(() => {});
      }

      onSaved();
      if (keepOpenForNext && !appendToOrder) {
        setSavedBanner(`✓ تم حفظ طلب "${effectiveCustomer}" (${valid.length} صنف) — أدخل الزبون التالي`);
        setCustomerName("");
        setCustomerId(null);
        setDueDate("");
        setInfographeId("");
        setPhotographerId("");
        setOrderRemarque("");
        setMontage(false);
        setUrgent(false);
        setLines([emptyLine(defaultTech)]);
      } else {
        onClose();
      }
    } catch (e: any) {
      setErr(e.message ?? "تعذّر حفظ الطلب");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-4xl flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              {editOrder
                ? `✏️ تعديل طلب: ${editOrder.customerName}`
                : appendToOrder
                ? `+ إضافة أصناف للزبون: ${appendToOrder.customerName}`
                : `+ إدخال طلب زبون (${origin === "serigraphie" ? "Sérigraphie" : "Impression"})`}
            </h2>
            <p className="text-[11px] text-slate-400">
              {appendToOrder
                ? `${appendToOrder.channelName} • ${appendToOrder.date} — ستظهر الأصناف مجمّعة في نفس سطر الزبون`
                : "بيانات الزبون (Page, Client, Infographe, Vidéographe, Remarque) مرة واحدة، وأسفلها جدول أصنافه"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-sm font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕ إغلاق
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveOrder(false);
          }}
          className="flex-1 space-y-3 overflow-y-auto p-4"
        >
          {savedBanner && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">
              {savedBanner}
            </div>
          )}

          {/* رأس الزبون الموحد */}
          {!appendToOrder && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-extrabold text-white">1</span>
                  <span className="text-xs font-extrabold text-slate-800">بيانات الزبون والقناة</span>
                </div>
                <span className="text-[10px] font-semibold text-slate-400">الحقول المعلّمة بـ <span className="text-rose-500">*</span> إلزامية</span>
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-slate-600">
                  <span>القناة (Page)</span>
                  <span className="text-rose-500">*</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {channels.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setChannelId(c.id)}
                      className={
                        "rounded-full border px-3 py-1 text-[11px] font-bold transition " +
                        (channelId === c.id
                          ? "ring-2 ring-offset-1 text-white shadow-sm"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50")
                      }
                      style={channelId === c.id ? { background: c.color, borderColor: c.color } : undefined}
                    >
                      {channelId === c.id ? "✓ " : ""}{c.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid items-end gap-2.5 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <SmartInput
                    label="الزبون (Client)"
                    required
                    error={Boolean(err && !customerName.trim())}
                    fetchOptions={fetchCustomers}
                    value={customerName}
                    onValueChange={(v) => {
                      setCustomerName(v);
                      setCustomerId(null);
                    }}
                    onSelect={(o) => setCustomerId(o.id)}
                    placeholder="اسم الزبون أو ابحث..."
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-500">Infographe</label>
                  <select
                    value={infographeId}
                    onChange={(e) => setInfographeId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-semibold"
                  >
                    <option value="">— غير محدد —</option>
                    {infographes.map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-500">Vidéographe</label>
                  <select
                    value={photographerId}
                    onChange={(e) => setPhotographerId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-bold"
                  >
                    <option value="">— غير محدد —</option>
                    {photographers.map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-500">التاريخ</label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-500">التسليم</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Remarque + Urgent + Montage مرة واحدة للزبون */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  value={orderRemarque}
                  onChange={(e) => setOrderRemarque(e.target.value)}
                  placeholder="Remarque عامة للزبون (مثال: BAT validé / pour demain)..."
                  className="min-w-[200px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
                <label className="flex cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold text-rose-700">
                  <input
                    type="checkbox"
                    checked={montage}
                    onChange={(e) => setMontage(e.target.checked)}
                    className="accent-rose-600"
                  />
                  Montage
                </label>
                <label className="flex cursor-pointer items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1.5 text-xs font-bold text-red-700">
                  <input
                    type="checkbox"
                    checked={urgent}
                    onChange={(e) => setUrgent(e.target.checked)}
                    className="accent-red-600"
                  />
                  Urgent 🔥
                </label>
              </div>
              <div className="flex flex-wrap gap-1">
                {REMARQUE_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setOrderRemarque((r) => (r ? `${r} • ${p}` : p));
                      if (p === "Montage") setMontage(true);
                      if (p === "Urgent") setUrgent(true);
                    }}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    + {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* اختصارات الكتالوج */}
          {origin === "impression" && cats.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] font-bold text-slate-400">كتالوج سريع:</span>
              {cats.slice(0, 8).map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => openCategory(lines.length - 1, c.name)}
                  className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                >
                  {c.name} ({c.count})
                </button>
              ))}
            </div>
          )}

          {/* جدول أصناف الزبون */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-extrabold text-white">2</span>
                <span className="text-xs font-extrabold text-slate-800">أصناف الطلب ({lines.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setLines((ls) => [...ls, emptyLine(defaultTech)])}
                className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-slate-800"
              >
                + إضافة صنف آخر
              </button>
            </div>

            {lines.map((l, i) => {
              const isSer = origin === "serigraphie" || l.technique === "Sérigraphie";
              const { qty } = parseQtyInput(l.quantite_raw);
              const matchedBag = isSer
                ? matchStockBag(stockItems, l.article_text, {
                    family: l.sac_family || null,
                    dimension: l.sac_dim || null,
                    color: l.sac_color || null,
                  })
                : null;

              return (
                <div key={i} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-slate-300">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 text-[11px]">
                    <div className="flex items-center gap-1.5 font-extrabold text-slate-700">
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">#{i + 1}</span>
                      <span className="truncate max-w-[260px] text-slate-600">{l.article_text.trim() || "صنف جديد"}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setLines((ls) => [...ls.slice(0, i + 1), { ...l, mockup_file: null, mockup_preview: "" }, ...ls.slice(i + 1)])}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100"
                        title="تكرار هذا الصنف"
                      >
                        ⧉ نسخ
                      </button>
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines((ls) => ls.filter((_, x) => x !== i))}
                          className="rounded-lg bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 hover:bg-rose-100"
                          title="حذف الصنف"
                        >
                          ✕ حذف
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid items-end gap-2 sm:grid-cols-12">
                    <div className={origin === "serigraphie" ? "sm:col-span-9" : "sm:col-span-6"}>
                      <SmartInput
                        label="الصنف (Article)"
                        required
                        fetchOptions={fetchProducts}
                        value={l.article_text}
                        onValueChange={(v) => handleArticleChange(i, v)}
                        onSelect={(o) => {
                          const p = o.raw;
                          const min = p.attributes_json?.min_qty;
                          setLine(i, {
                            product_id: p.id,
                            article_text: p.name,
                            technique: origin === "serigraphie" ? "Sérigraphie" : p.default_technique || l.technique,
                            ...(min && l.quantite_raw === "1" ? { quantite_raw: String(min) } : {}),
                          });
                        }}
                        placeholder="اسم الصنف أو ابحث..."
                      />
                    </div>
                    <div className={origin === "serigraphie" ? "sm:col-span-3" : "sm:col-span-2"}>
                      <label className="mb-1 block text-xs font-bold text-slate-600">الكمية</label>
                      <input
                        value={l.quantite_raw}
                        onChange={(e) => setLine(i, { quantite_raw: e.target.value })}
                        placeholder="500"
                        className="w-full rounded-xl border border-slate-300 px-2.5 py-2 text-sm font-bold outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                      />
                    </div>
                    {origin === "impression" && (
                      <div className="sm:col-span-4">
                        <label className="mb-1 block text-xs font-bold text-slate-600">Déstiner à / الوجهة</label>
                        <DestinationColorSelect
                          value={l.technique}
                          options={mergeUnifiedDestinations(techOptions, envOptions)}
                          size="form"
                          onChange={(t) => setLine(i, { technique: t })}
                        />
                      </div>
                    )}
                  </div>

                  {/* تفاصيل إضافية واحدة للمنتج + صورة Mockup أولية (اختيارية) */}
                  <div className="grid items-center gap-2 rounded-lg bg-slate-50/80 p-2 sm:grid-cols-12">
                    <div className="sm:col-span-9">
                      <input
                        value={l.details}
                        onChange={(e) => setLine(i, { details: e.target.value })}
                        placeholder="تفاصيل المنتج (مقاس، تشطيب، وجهين، ملاحظة...)"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 sm:col-span-3">
                      <label className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-white px-2 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50">
                        <span>{l.mockup_file ? "تغيير Mockup" : "📷 Mockup أولية"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0] ?? null;
                            if (!f) return;
                            const url = URL.createObjectURL(f);
                            setLine(i, { mockup_file: f, mockup_preview: url });
                            e.target.value = "";
                          }}
                        />
                      </label>
                      {l.mockup_preview && (
                        <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded border border-indigo-200 bg-white">
                          <img src={l.mockup_preview} alt="Mockup" className="h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setLine(i, { mockup_file: null, mockup_preview: "" })}
                            className="absolute inset-0 flex items-center justify-center bg-black/50 text-[10px] font-bold text-white opacity-0 hover:opacity-100"
                            title="إزالة الصورة"
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {isSer && (
                    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 px-2.5 py-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="inline-flex items-center overflow-hidden rounded border border-amber-200 bg-white">
                          <select value={l.sac_family} onChange={(e) => setLine(i, { sac_family: e.target.value })} className="bg-transparent px-1.5 py-0.5 outline-none">
                            <option value="">النوع</option>
                            {sacFamilies.map((f) => <option key={f} value={f}>{f}</option>)}
                          </select>
                          <button
                            type="button"
                            onClick={() => { setQuickAddSac({ lineIdx: i, kind: "family" }); setQuickAddSacVal(""); }}
                            className="border-r border-amber-200 bg-amber-100/80 px-1.5 py-0.5 text-[11px] font-extrabold text-amber-900 hover:bg-amber-200"
                            title="إضافة نوع جديد وحفظه في لوحة التحكم"
                          >
                            +
                          </button>
                        </div>

                        <div className="inline-flex items-center overflow-hidden rounded border border-amber-200 bg-white">
                          <select value={l.sac_dim} onChange={(e) => setLine(i, { sac_dim: e.target.value })} className="bg-transparent px-1.5 py-0.5 outline-none">
                            <option value="">المقاس</option>
                            {sacDims.map((d) => <option key={d} value={d}>{d}</option>)}
                          </select>
                          <button
                            type="button"
                            onClick={() => { setQuickAddSac({ lineIdx: i, kind: "dim" }); setQuickAddSacVal(""); }}
                            className="border-r border-amber-200 bg-amber-100/80 px-1.5 py-0.5 text-[11px] font-extrabold text-amber-900 hover:bg-amber-200"
                            title="إضافة مقاس جديد وحفظه في لوحة التحكم"
                          >
                            +
                          </button>
                        </div>

                        <div className="inline-flex items-center overflow-hidden rounded border border-amber-200 bg-white">
                          <select value={l.sac_color} onChange={(e) => setLine(i, { sac_color: e.target.value })} className="bg-transparent px-1.5 py-0.5 outline-none">
                            <option value="">لون المنتج</option>
                            {sacColors.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                          <button
                            type="button"
                            onClick={() => { setQuickAddSac({ lineIdx: i, kind: "color" }); setQuickAddSacVal(""); }}
                            className="border-r border-amber-200 bg-amber-100/80 px-1.5 py-0.5 text-[11px] font-extrabold text-amber-900 hover:bg-amber-200"
                            title="إضافة لون جديد وحفظه في لوحة التحكم"
                          >
                            +
                          </button>
                        </div>

                        <label className="flex items-center gap-1 rounded border border-amber-200 bg-white px-1.5 py-0.5 font-semibold">
                          <input type="checkbox" checked={l.sac_rv} onChange={(e) => setLine(i, { sac_rv: e.target.checked })} />
                          R/V
                        </label>
                        <input
                          value={l.print_colors_text}
                          onChange={(e) => {
                            const v = e.target.value;
                            const cnt = v.split(/[,،+]+/).map((s) => s.trim()).filter(Boolean).length;
                            setLine(i, {
                              print_colors_text: v,
                              sac_nb_colors: Math.max(1, cnt),
                            });
                          }}
                          placeholder="لون الطباعة (اكتب يدوياً، مثال: Noir + Doré)"
                          className="min-w-[190px] flex-1 rounded border border-amber-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800 outline-none focus:border-amber-400"
                        />
                        {matchedBag ? (
                          <span className={"mr-auto rounded px-2 py-0.5 font-bold " + (matchedBag.available >= qty ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>
                            {matchedBag.name}: متاح {fmtNum(matchedBag.available)}
                          </span>
                        ) : (
                          <span className="mr-auto text-[10px] text-amber-700">اختر النوع والمقاس لربط المخزون</span>
                        )}
                      </div>

                      {quickAddSac?.lineIdx === i && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-300 bg-white p-1.5 shadow-sm">
                          <span className="text-[10px] font-extrabold text-amber-900">
                            {quickAddSac.kind === "family"
                              ? "+ نوع جديد:"
                              : quickAddSac.kind === "dim"
                              ? "+ مقاس جديد:"
                              : "+ لون جديد:"}
                          </span>
                          <input
                            autoFocus
                            value={quickAddSacVal}
                            onChange={(e) => setQuickAddSacVal(e.target.value)}
                            onKeyDown={async (e) => {
                              if (e.key === "Escape") {
                                setQuickAddSac(null);
                                return;
                              }
                              if (e.key !== "Enter") return;
                              e.preventDefault();
                              const val = quickAddSacVal.trim();
                              if (!val || quickAddSacSaving) return;
                              setQuickAddSacSaving(true);
                              try {
                                const res = await fetch("/api/settings/sac-options", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ kind: quickAddSac.kind, value: val }),
                                });
                                const data = await res.json();
                                if (!res.ok) {
                                  setErr(data.error || "تعذر حفظ الخيار الجديد");
                                } else {
                                  if (quickAddSac.kind === "family") {
                                    setSacFamilies(data.options);
                                    setLine(i, { sac_family: data.value });
                                  } else if (quickAddSac.kind === "dim") {
                                    setSacDims(data.options);
                                    setLine(i, { sac_dim: data.value });
                                  } else {
                                    setSacColors(data.options);
                                    setLine(i, { sac_color: data.value });
                                  }
                                  setQuickAddSac(null);
                                  setQuickAddSacVal("");
                                }
                              } finally {
                                setQuickAddSacSaving(false);
                              }
                            }}
                            placeholder={
                              quickAddSac.kind === "family"
                                ? "مثال: Sac Luxe"
                                : quickAddSac.kind === "dim"
                                ? "مثال: 38*48"
                                : "مثال: doré"
                            }
                            className="min-w-[140px] flex-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold outline-none focus:border-amber-500"
                          />
                          <button
                            type="button"
                            disabled={quickAddSacSaving || !quickAddSacVal.trim()}
                            onClick={async () => {
                              const val = quickAddSacVal.trim();
                              if (!val || quickAddSacSaving) return;
                              setQuickAddSacSaving(true);
                              try {
                                const res = await fetch("/api/settings/sac-options", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ kind: quickAddSac.kind, value: val }),
                                });
                                const data = await res.json();
                                if (!res.ok) {
                                  setErr(data.error || "تعذر حفظ الخيار الجديد");
                                } else {
                                  if (quickAddSac.kind === "family") {
                                    setSacFamilies(data.options);
                                    setLine(i, { sac_family: data.value });
                                  } else if (quickAddSac.kind === "dim") {
                                    setSacDims(data.options);
                                    setLine(i, { sac_dim: data.value });
                                  } else {
                                    setSacColors(data.options);
                                    setLine(i, { sac_color: data.value });
                                  }
                                  setQuickAddSac(null);
                                  setQuickAddSacVal("");
                                }
                              } finally {
                                setQuickAddSacSaving(false);
                              }
                            }}
                            className="rounded bg-amber-600 px-2.5 py-1 text-[10px] font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                          >
                            {quickAddSacSaving ? "جارٍ الحفظ..." : "حفظ وإدراج"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickAddSac(null)}
                            className="rounded px-2 py-1 text-[10px] font-bold text-slate-500 hover:bg-slate-100"
                          >
                            إلغاء
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* معاينة استهلاك المواد التلقائي BOM قبل الحفظ */}
                  {bomCache && l.article_text.trim().length > 0 && (() => {
                    const prevBom = computeBomRequirements({
                      cache: bomCache,
                      stockItems,
                      productId: l.product_id,
                      articleText: l.article_text,
                      quantite: qty,
                      technique: l.technique,
                      sacSpecs: isSer ? { family: l.sac_family || null, dimension: l.sac_dim || null, color: l.sac_color || null } : null,
                      explicitStockItemId: matchedBag?.id ?? null,
                      nbCouleurs: l.sac_nb_colors,
                    });
                    if (!prevBom.requirements.length) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-indigo-100 bg-indigo-50/60 px-2 py-1 text-[10px]">
                        <span className="font-bold text-indigo-800">🧪 استهلاك BOM المتوقع:</span>
                        {prevBom.requirements.map((req) => (
                          <span
                            key={req.stock_item_id}
                            className={
                              "rounded px-1.5 py-0.5 font-bold " +
                              (req.shortage > 0 ? "bg-rose-100 text-rose-800" : "bg-white text-slate-700")
                            }
                          >
                            {req.stock_item_name}: {fmtNum(req.need)} {req.unit}
                            {req.shortage > 0 ? ` (نقص ${fmtNum(req.shortage)})` : ` (متاح ${fmtNum(req.available)})`}
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
              {err}
            </div>
          )}

          <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-slate-100 bg-white pt-3">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white shadow hover:bg-rose-700 disabled:opacity-50 sm:text-sm"
            >
              {saving ? "جارٍ الحفظ…" : editOrder ? "حفظ تعديلات الطلب ✓" : appendToOrder ? "إضافة الأصناف للزبون" : "حفظ الطلب وإغلاق"}
            </button>
            {!appendToOrder && !editOrder && (
              <button
                type="button"
                disabled={saving}
                onClick={() => saveOrder(true)}
                className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                حفظ + زبون آخر
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600"
            >
              إلغاء
            </button>
          </div>
        </form>

        {catOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setCatOpen(null)}>
            <div className="max-h-[75vh] w-full max-w-lg overflow-hidden rounded-t-3xl bg-white sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <b className="text-sm">{catOpen.cat}</b>
                <button type="button" onClick={() => setCatOpen(null)} className="text-sm text-slate-400">إغلاق</button>
              </div>
              <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
                {catItems.map((p) => {
                  const a = p.attributes_json ?? {};
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setLine(catOpen.idx, {
                          product_id: p.id,
                          article_text: p.name,
                          technique: p.default_technique || "Impression",
                          ...(a.min_qty ? { quantite_raw: String(a.min_qty) } : {}),
                        });
                        setCatOpen(null);
                      }}
                      className="block w-full px-4 py-2.5 text-right hover:bg-rose-50"
                    >
                      <div className="text-sm font-semibold text-slate-800">{p.name}</div>
                      <div className="text-xs text-slate-400">
                        {p.default_technique}
                        {a.min_qty ? ` • min ${a.min_qty}` : ""}
                        {isManager && a.sous_traitant_cost ? ` • ${a.sous_traitant_cost} دج` : ""}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
