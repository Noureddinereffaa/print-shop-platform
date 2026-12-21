"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/me";
import QuickOrderDrawer, { AppendOrderTarget } from "@/components/QuickOrderDrawer";
import LineDetailsDrawer from "@/components/LineDetailsDrawer";
import {
  BomCatalogCache,
  computeBomRequirements,
  loadBomCatalogCache,
  syncAllStockForLineEtat,
} from "@/lib/bomEngine";
import {
  Etat,
  ETAT_LABEL,
  ETAT_ROW_BG,
  ETAT_STYLE,
  TECHNIQUES,
  ENVOYER_POUR_DEFAULT,
  StockRow,
  fmtNum,
  loadStockWithBalances,
  matchStockBag,
  monthLabel,
  parseQtyInput,
  syncStockForLine,
} from "@/lib/shop";

const MONTHS_2026 = [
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

function monthBounds(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const start = `${ym}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${ym}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

function summarizeOrderEtat(lines: any[]): { etat: Etat; doneCount: number; totalCount: number } {
  const totalCount = lines.length;
  const doneCount = lines.filter((l) => l.etat === "finie").length;
  const etats = lines.map((l) => l.etat as Etat);
  if (etats.every((e) => e === etats[0])) return { etat: etats[0], doneCount, totalCount };
  if (etats.includes("en_cours")) return { etat: "en_cours", doneCount, totalCount };
  if (etats.includes("en_attente")) return { etat: "en_attente", doneCount, totalCount };
  if (etats.includes("finie")) return { etat: "finie", doneCount, totalCount };
  return { etat: "annule", doneCount, totalCount };
}

function summarizeRemarque(order: any, lines: any[]): string {
  const parts = new Set<string>();
  if (order?.notes) parts.add(String(order.notes).trim());
  for (const l of lines) {
    if (l.remarque) parts.add(String(l.remarque).trim());
  }
  return Array.from(parts).filter(Boolean).join(" • ");
}

export default function OrderSheet({ origin }: { origin: "impression" | "serigraphie" }) {
  const currentYm = useMemo(() => new Date().toISOString().slice(0, 7), []);
  const [month, setMonth] = useState<string>(MONTHS_2026.includes(currentYm) ? currentYm : "2026-12");
  const [me, setMe] = useState<any | null>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [carriedCount, setCarriedCount] = useState(0);
  const [channels, setChannels] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [accountLabels, setAccountLabels] = useState<Map<string, string>>(new Map());
  const [stockItems, setStockItems] = useState<StockRow[]>([]);
  const [separators, setSeparators] = useState<any[]>([]);
  const [techOptions, setTechOptions] = useState<string[]>([...TECHNIQUES]);
  const [envOptions, setEnvOptions] = useState<string[]>(ENVOYER_POUR_DEFAULT);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);

  // فلاتر البحث
  const [search, setSearch] = useState("");
  const [fChannel, setFChannel] = useState("");
  const [fWorker, setFWorker] = useState("");
  const [fTech, setFTech] = useState("");
  const [fEtat, setFEtat] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  const [onlyUrgent, setOnlyUrgent] = useState(false);
  const [limitShow, setLimitShow] = useState(50);

  // التعديل السريع والمودالات
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [appendTarget, setAppendTarget] = useState<AppendOrderTarget | null>(null);
  const [detailsTarget, setDetailsTarget] = useState<{ order: any; line: any; allOrderLines: any[] } | null>(null);
  const [bomCache, setBomCache] = useState<BomCatalogCache | null>(null);
  const [photoModal, setPhotoModal] = useState<any | null>(null);
  const [editRemOrderId, setEditRemOrderId] = useState<string | null>(null);
  const [editRemVal, setEditRemVal] = useState("");
  const [editArtId, setEditArtId] = useState<string | null>(null);
  const [editArtVal, setEditArtVal] = useState("");
  const [editQtyId, setEditQtyId] = useState<string | null>(null);
  const [editQtyVal, setEditQtyVal] = useState("");
  const [newSepText, setNewSepText] = useState("");
  const [showSepInput, setShowSepInput] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadLineId = useRef<string | null>(null);

  const notifyToast = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadMeta = useCallback(async () => {
    const [u, ch, us, st, stTech, stEnv, bom, accRes] = await Promise.all([
      getMe(),
      supabase.from("channels").select("*").eq("active", true).order("name"),
      supabase.from("users").select("id, name, role").eq("active", true).order("name"),
      loadStockWithBalances(),
      supabase.from("settings").select("value").eq("key", "techniques").maybeSingle(),
      supabase.from("settings").select("value").eq("key", "envoyer_pour").maybeSingle(),
      loadBomCatalogCache(),
      fetch("/api/auth/accounts", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { accounts: [] })).catch(() => ({ accounts: [] })),
    ]);
    setMe(u);
    setChannels(ch.data ?? []);
    setUsers(us.data ?? []);
    setStockItems(st);
    setBomCache(bom);
    const aMap = new Map<string, string>();
    for (const a of accRes?.accounts ?? []) aMap.set(a.id, a.label);
    setAccountLabels(aMap);
    if (stTech.data?.value?.options) setTechOptions(stTech.data.value.options);
    if (stEnv.data?.value?.options) setEnvOptions(stEnv.data.value.options);
  }, []);

  const loadRows = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const selectStr =
      "id, order_id, product_id, bom_version_id, article_text, details, quantite, qty_detail, technique, attributes, etat, design_state, infographe_id, serigraphe_id, photographer_id, remarque, montage_state, parent_line_id, origin, sort_order, created_at, orders!inner(id, order_no, date, due_date, priority, etat, notes, archived, channel_id, customer_id, commercial_id, created_by_account_id, photographer_id, created_at, customers(name), channels(id, name, color)), assets(id, kind, file_url), external_jobs(id, destination, sent_date, return_date)";

    let combined: any[] = [];
    let carried = 0;

    if (month === "active") {
      const { data } = await supabase
        .from("order_lines")
        .select(selectStr)
        .eq("origin", origin)
        .eq("orders.archived", false)
        .in("orders.etat", ["en_attente", "en_cours"])
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true })
        .limit(600);
      combined = data ?? [];
    } else if (month === "all") {
      const { data } = await supabase
        .from("order_lines")
        .select(selectStr)
        .eq("origin", origin)
        .eq("orders.archived", false)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .limit(800);
      combined = data ?? [];
    } else {
      const { start, end } = monthBounds(month);
      const [{ data: monthRows }, { data: openEarlier }] = await Promise.all([
        supabase
          .from("order_lines")
          .select(selectStr)
          .eq("origin", origin)
          .eq("orders.archived", false)
          .gte("orders.date", start)
          .lte("orders.date", end)
          .order("sort_order", { ascending: true })
          .order("id", { ascending: true })
          .limit(800),
        supabase
          .from("order_lines")
          .select(selectStr)
          .eq("origin", origin)
          .eq("orders.archived", false)
          .lt("orders.date", start)
          .in("orders.etat", ["en_attente", "en_cours"])
          .order("id", { ascending: true })
          .limit(300),
      ]);
      const earlierMarked = (openEarlier ?? []).map((r: any) => ({ ...r, _carried: true }));
      carried = earlierMarked.length;
      combined = [...earlierMarked, ...(monthRows ?? [])];
    }

    combined.sort((a, b) => {
      if (origin === "serigraphie" && (a.sort_order || b.sort_order)) {
        const sa = a.sort_order || 999999;
        const sb = b.sort_order || 999999;
        if (sa !== sb) return sa - sb;
      }
      const da = a.orders?.date ?? "";
      const db = b.orders?.date ?? "";
      if (da !== db) return db.localeCompare(da);

      const oca = a.orders?.created_at ?? "";
      const ocb = b.orders?.created_at ?? "";
      if (oca !== ocb) return ocb.localeCompare(oca);

      const ona = a.orders?.order_no ?? "";
      const onb = b.orders?.order_no ?? "";
      if (ona !== onb) return ona.localeCompare(onb);

      if (a.order_id !== b.order_id) return String(a.order_id).localeCompare(String(b.order_id));

      const sa = Number(a.sort_order ?? 0);
      const sb = Number(b.sort_order ?? 0);
      if (sa !== sb) return sa - sb;

      const lca = a.created_at ?? "";
      const lcb = b.created_at ?? "";
      if (lca !== lcb) return lca.localeCompare(lcb);

      return String(a.id).localeCompare(String(b.id));
    });

    setCarriedCount(carried);
    setRows(combined);

    if (origin === "serigraphie") {
      const { data: seps } = await supabase
        .from("workshop_separators")
        .select("*")
        .eq("origin", "serigraphie")
        .order("sort_order", { ascending: true });
      setSeparators(seps ?? []);
    }
    if (!silent) setLoading(false);
  }, [month, origin]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadRows(false);
  }, [loadRows]);

  useEffect(() => {
    const onMeChanged = () => getMe().then(setMe);
    window.addEventListener("me-changed", onMeChanged);
    return () => window.removeEventListener("me-changed", onMeChanged);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleReload = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => loadRows(true), 250);
    };
    const ch = supabase
      .channel(`sheet-${origin}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_lines" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "assets" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "workshop_separators" }, scheduleReload)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [origin, loadRows]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const infographes = useMemo(() => users.filter((u) => u.role === "infographe" || u.role === "manager"), [users]);
  const serigraphes = useMemo(() => users.filter((u) => u.role === "serigraphe"), [users]);
  const photographers = useMemo(() => users.filter((u) => u.role === "photographer"), [users]);

  const myOpenOrderCount = useMemo(() => {
    if (!me?.id) return 0;
    const orderSet = new Set<string>();
    for (const r of rows) {
      if (r.etat !== "finie" && r.etat !== "annule") {
        if ([r.infographe_id, r.serigraphe_id, r.photographer_id, r.orders?.commercial_id].includes(me.id)) {
          orderSet.add(r.order_id);
        }
      }
    }
    return orderSet.size;
  }, [rows, me?.id]);

  const perms = me?.permissions;
  const canViewPage = !perms || Boolean(origin === "impression" ? perms.view_impression : perms.view_serigraphie);
  const canCreate = !perms || Boolean(perms.create_orders);
  const canEdit = !perms || Boolean(perms.edit_orders);
  const canEditOthers = !perms || Boolean(me?.is_admin || perms.edit_others_orders);
  const canChangeEtat = !perms || Boolean(perms.change_etat);
  const canComplete = !perms || Boolean(perms.complete_order);
  const canDeleteOrArchive = !perms ? me?.role === "manager" : Boolean(perms.delete_or_archive);
  const canUpload = !perms || Boolean(perms.upload_assets);
  const canExport = !perms || Boolean(perms.export_csv);
  const canOverrideStock = !perms ? me?.role === "manager" : Boolean(perms.override_stock);
  const allowedChannelIds: string[] | null = me?.allowed_channel_ids ?? null;

  const canModifyOrder = (order: any) => {
    if (canEditOthers) return true;
    if (!canEdit) return false;
    const ownerAccId = order?.created_by_account_id ?? null;
    if (!ownerAccId) return true;
    return ownerAccId === me?.account?.id;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const todayStr = new Date().toISOString().slice(0, 10);
    return rows.filter((r) => {
      if (allowedChannelIds && !allowedChannelIds.includes(r.orders?.channel_id)) return false;
      if (fChannel && r.orders?.channel_id !== fChannel) return false;
      if (fTech && r.technique !== fTech) return false;
      if (fEtat && r.etat !== fEtat) return false;
      if (fWorker && ![r.infographe_id, r.serigraphe_id, r.photographer_id].includes(fWorker)) return false;
      if (onlyMine && me?.id) {
        if (![r.infographe_id, r.serigraphe_id, r.photographer_id, r.orders?.commercial_id].includes(me.id)) return false;
      }
      if (onlyUrgent) {
        const overdue = r.orders?.due_date && r.orders.due_date < todayStr && !["finie", "annule"].includes(r.etat);
        if (r.orders?.priority !== "urgent" && !overdue && r.montage_state !== "montage") return false;
      }
      if (q) {
        const hay = `${r.orders?.order_no ?? ""} ${r.orders?.customers?.name ?? ""} ${r.article_text ?? ""} ${r.details ?? ""} ${r.remarque ?? ""} ${r.orders?.notes ?? ""} ${r.orders?.channels?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, allowedChannelIds, fChannel, fTech, fEtat, fWorker, onlyMine, onlyUrgent, search, me?.id]);

  const groupedOrders = useMemo(() => {
    const groups: {
      orderId: string;
      order: any;
      carried: boolean;
      lines: any[];
      etatSummary: { etat: Etat; doneCount: number; totalCount: number };
      remarqueText: string;
      hasMontage: boolean;
      infographeId: string;
      photographerId: string;
      designApproved: boolean;
    }[] = [];
    const byId = new Map<string, any[]>();
    for (const r of filtered) {
      if (!byId.has(r.order_id)) byId.set(r.order_id, []);
      byId.get(r.order_id)!.push(r);
    }
    for (const [orderId, orderLines] of Array.from(byId.entries())) {
      const order = orderLines[0].orders;
      const infographeId = orderLines.find((l) => l.infographe_id)?.infographe_id ?? "";
      const photographerId = order?.photographer_id ?? orderLines.find((l) => l.photographer_id)?.photographer_id ?? "";
      const designApproved = orderLines.some((l) => l.design_state === "approved");
      groups.push({
        orderId,
        order,
        carried: orderLines.some((l) => l._carried),
        lines: orderLines,
        etatSummary: summarizeOrderEtat(orderLines),
        remarqueText: summarizeRemarque(order, orderLines),
        hasMontage: orderLines.some((l) => l.montage_state === "montage"),
        infographeId,
        photographerId,
        designApproved,
      });
    }
    return groups;
  }, [filtered]);

  const stats = useMemo(() => {
    return {
      clients: groupedOrders.length,
      total: filtered.length,
      attente: filtered.filter((r) => r.etat === "en_attente").length,
      cours: filtered.filter((r) => r.etat === "en_cours").length,
      finie: filtered.filter((r) => r.etat === "finie").length,
      annule: filtered.filter((r) => r.etat === "annule").length,
    };
  }, [groupedOrders.length, filtered]);

  const syncStockForOrderLine = async (line: any, newEtat: Etat) => {
    if (bomCache) {
      const { requirements } = computeBomRequirements({
        cache: bomCache,
        stockItems,
        productId: line.product_id,
        articleText: line.article_text,
        quantite: Number(line.quantite ?? 0),
        technique: line.technique ?? (origin === "serigraphie" ? "Sérigraphie" : "Impression"),
        sacSpecs: line.attributes?.sac,
        explicitStockItemId: line.attributes?.stock_item_id,
      });
      if (requirements.length > 0) {
        return syncAllStockForLineEtat({
          line,
          newEtat,
          requirements,
          userId: me?.id ?? null,
          isManager: canOverrideStock,
        });
      }
    }
    if (origin === "serigraphie" || line.technique === "Sérigraphie") {
      const matchedBag =
        stockItems.find((s) => s.id === line.attributes?.stock_item_id) ??
        matchStockBag(stockItems, line.article_text, line.attributes?.sac);
      if (matchedBag) {
        return syncStockForLine({
          line,
          newEtat,
          stockItem: matchedBag,
          userId: me?.id ?? null,
          isManager: canOverrideStock,
        });
      }
    }
    return { ok: true } as { ok: boolean; warning?: string };
  };

  const pushToUsers = (userIds: string[], title: string, body: string, tag?: string) => {
    const clean = Array.from(new Set(userIds.filter(Boolean)));
    if (clean.length === 0) return;
    fetch("/api/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userIds: clean,
        title,
        body,
        link: origin === "serigraphie" ? "/serigraphie" : "/impression",
        tag,
      }),
    }).catch(() => {});
  };

  const triggerFinishedPush = (line: any) => {
    const recipients = [line.photographer_id, line.orders?.commercial_id].filter(Boolean);
    if (recipients.length === 0) return;
    pushToUsers(
      recipients,
      `جاهز (Finie): ${line.orders?.customers?.name ?? ""}`,
      `${line.article_text} (×${line.qty_detail ?? line.quantite}) أصبح Finie`,
      `finie-${line.id}`
    );
  };

  // تحديث حالة منتج واحد فقط مع بقائه ظاهراً ضمن طلبات الزبون حتى إتمام الطلب كاملاً
  const updateLineEtat = async (line: any, newEtat: Etat) => {
    if (line.etat === newEtat) return;
    const stockRes = await syncStockForOrderLine(line, newEtat);
    if (!stockRes.ok) {
      notifyToast(stockRes.warning ?? "رصيد المخزون غير كافٍ", "err");
      return;
    }
    if (stockRes.warning) notifyToast(stockRes.warning, "err");
    if (newEtat === "en_cours" || newEtat === "annule" || newEtat === "finie") loadMeta();

    const { error } = await supabase.from("order_lines").update({ etat: newEtat }).eq("id", line.id);
    if (error) {
      notifyToast(error.message, "err");
      return;
    }
    // نبقي حالة الطلب الإجمالية مفتوحة (en_cours) أثناء العمل حتى يضغط المستخدم "إتمام الطلب"
    const nextOrderEtat = line.orders?.etat === "en_attente" && (newEtat === "en_cours" || newEtat === "finie") ? "en_cours" : line.orders?.etat;
    if (nextOrderEtat && nextOrderEtat !== line.orders?.etat) {
      await supabase.from("orders").update({ etat: nextOrderEtat }).eq("id", line.order_id);
    }
    if (newEtat === "en_cours") {
      await supabase.from("tasks").update({ status: "started", started_at: new Date().toISOString() }).eq("order_line_id", line.id).eq("status", "open");
    } else if (newEtat === "finie") {
      await supabase.from("tasks").update({ status: "done", finished_at: new Date().toISOString() }).eq("order_line_id", line.id).neq("status", "done");
      // إشعار Vidéographe يُرسل فقط عند إتمام الطلب كاملاً، وليس لكل منتج منفرد
    }
    setRows((prev) =>
      prev.map((x) => {
        if (x.id === line.id) return { ...x, etat: newEtat, orders: { ...x.orders, etat: nextOrderEtat ?? x.orders?.etat } };
        if (x.order_id === line.order_id && nextOrderEtat) return { ...x, orders: { ...x.orders, etat: nextOrderEtat } };
        return x;
      })
    );
    notifyToast(`تم تحديث "${line.article_text}" → ${ETAT_LABEL[newEtat]}`);
  };

  // إتمام طلب الزبون كاملاً (إغلاق الطلب بعد انتهاء كافة أصنافه)
  const completeWholeOrder = async (group: (typeof groupedOrders)[number]) => {
    for (const line of group.lines) {
      if (line.etat === "annule" || line.etat === "finie") continue;
      const res = await syncStockForOrderLine(line, "finie");
      if (!res.ok) {
        notifyToast(res.warning ?? "رصيد المخزون غير كافٍ", "err");
        return;
      }
      if (res.warning) notifyToast(res.warning, "err");
    }
    const toFinish = group.lines.filter((l) => l.etat !== "annule" && l.etat !== "finie");
    const toFinishIds = toFinish.map((l) => l.id);
    if (toFinishIds.length > 0) {
      await supabase.from("order_lines").update({ etat: "finie" }).in("id", toFinishIds);
      await supabase.from("tasks").update({ status: "done", finished_at: new Date().toISOString() }).in("order_line_id", toFinishIds).neq("status", "done");
    }
    const { error } = await supabase.from("orders").update({ etat: "finie" }).eq("id", group.orderId);
    if (error) {
      notifyToast(error.message, "err");
      return;
    }
    // إرسال إشعار واحد للـ Vidéographe المعيّن للطلب عند إتمام الطلب كاملاً
    if (group.photographerId) {
      pushToUsers(
        [group.photographerId],
        `جاهز للتصوير (كوموند مكتملة): ${group.order?.customers?.name ?? ""}`,
        `${group.lines.length} أصناف جاهزة للتصوير`,
        `order-photo-${group.orderId}`
      );
    }
    if (group.order?.commercial_id && group.order.commercial_id !== group.photographerId) {
      pushToUsers(
        [group.order.commercial_id],
        `الطلب جاهز: ${group.order?.customers?.name ?? ""}`,
        `تم إتمام الطلب كاملاً (${group.lines.length} أصناف)`,
        `order-done-${group.orderId}`
      );
    }
    loadMeta();
    if (month === "active" || group.carried) {
      setRows((prev) => prev.filter((x) => x.order_id !== group.orderId));
    } else {
      setRows((prev) =>
        prev.map((x) =>
          x.order_id === group.orderId
            ? { ...x, etat: x.etat === "annule" ? "annule" : "finie", orders: { ...x.orders, etat: "finie" } }
            : x
        )
      );
    }
    notifyToast(`تم إتمام طلب "${group.order?.customers?.name}" كاملاً ✓`);
  };

  const reopenOrder = async (group: (typeof groupedOrders)[number]) => {
    const { error } = await supabase.from("orders").update({ etat: "en_cours" }).eq("id", group.orderId);
    if (!error) {
      setRows((prev) => prev.map((x) => (x.order_id === group.orderId ? { ...x, orders: { ...x.orders, etat: "en_cours" } } : x)));
      notifyToast(`تمت إعادة فتح طلب "${group.order?.customers?.name}"`);
    }
  };

  // تحديث المصمم (Infographe) لكامل الزبون مرة واحدة + إنشاء/تحديث المهمة
  const updateOrderInfographe = async (group: (typeof groupedOrders)[number], infId: string) => {
    const lineIds = group.lines.map((l) => l.id);
    const patch = {
      infographe_id: infId || null,
      design_state: infId ? "wip" : "none",
    };
    const { error } = await supabase.from("order_lines").update(patch).in("id", lineIds);
    if (error) {
      notifyToast(error.message, "err");
      return;
    }
    if (infId && group.lines[0]) {
      await supabase.from("tasks").insert({
        order_line_id: group.lines[0].id,
        assignee_id: infId,
        type: "design",
        status: "open",
      });
      pushToUsers(
        [infId],
        `مهمة تصميم جديدة: ${group.order?.customers?.name ?? ""}`,
        `${group.lines.length} صنف — ${group.lines[0].article_text}`,
        `assign-design-${group.orderId}`
      );
    }
    setRows((prev) => prev.map((x) => (x.order_id === group.orderId ? { ...x, ...patch } : x)));
    notifyToast(infId ? `تم تعيين المصمم: ${userMap.get(infId)?.name}` : "تم إلغاء تعيين المصمم");
  };

  const toggleOrderDesignApproved = async (group: (typeof groupedOrders)[number]) => {
    const nextState = group.designApproved ? "wip" : "approved";
    const lineIds = group.lines.map((l) => l.id);
    const { error } = await supabase.from("order_lines").update({ design_state: nextState }).in("id", lineIds);
    if (!error) {
      setRows((prev) => prev.map((x) => (x.order_id === group.orderId ? { ...x, design_state: nextState } : x)));
      notifyToast(nextState === "approved" ? "التصميم جاهز (BAT ✓)" : "قيد التصميم");
    }
  };

  const updateOrderPhotographer = async (group: (typeof groupedOrders)[number], photogId: string) => {
    const clean = photogId || null;
    const lineIds = group.lines.map((l) => l.id);
    const [{ error: oe }] = await Promise.all([
      supabase.from("orders").update({ photographer_id: clean }).eq("id", group.orderId),
      supabase.from("order_lines").update({ photographer_id: clean }).in("id", lineIds),
    ]);
    if (oe) {
      notifyToast(oe.message, "err");
      return;
    }
    setRows((prev) =>
      prev.map((x) =>
        x.order_id === group.orderId
          ? { ...x, photographer_id: clean, orders: { ...x.orders, photographer_id: clean } }
          : x
      )
    );
    notifyToast(clean ? `تم تعيين Vidéographe: ${userMap.get(clean)?.name}` : "تم إلغاء تعيين Vidéographe");
  };

  // تحديث الملاحظة و Montage لكامل الزبون مرة واحدة
  const updateOrderRemarque = async (group: (typeof groupedOrders)[number], text: string) => {
    const clean = text.trim() || null;
    const lineIds = group.lines.map((l) => l.id);
    const [{ error: oe }, { error: le }] = await Promise.all([
      supabase.from("orders").update({ notes: clean }).eq("id", group.orderId),
      supabase.from("order_lines").update({ remarque: clean }).in("id", lineIds),
    ]);
    if (oe || le) {
      notifyToast((oe ?? le)!.message, "err");
      return;
    }
    setRows((prev) =>
      prev.map((x) =>
        x.order_id === group.orderId
          ? { ...x, remarque: clean, orders: { ...x.orders, notes: clean } }
          : x
      )
    );
  };

  const toggleOrderMontage = async (group: (typeof groupedOrders)[number]) => {
    const next = group.hasMontage ? null : "montage";
    const lineIds = group.lines.map((l) => l.id);
    const { error } = await supabase.from("order_lines").update({ montage_state: next }).in("id", lineIds);
    if (!error) {
      setRows((prev) => prev.map((x) => (x.order_id === group.orderId ? { ...x, montage_state: next } : x)));
    }
  };

  const patchLine = async (lineId: string, patch: any) => {
    const { error } = await supabase.from("order_lines").update(patch).eq("id", lineId);
    if (error) notifyToast(error.message, "err");
    else setRows((prev) => prev.map((x) => (x.id === lineId ? { ...x, ...patch } : x)));
  };

  const toggleUrgent = async (orderId: string, currentPriority: string) => {
    const next = currentPriority === "urgent" ? "normal" : "urgent";
    const { error } = await supabase.from("orders").update({ priority: next }).eq("id", orderId);
    if (!error) {
      setRows((prev) =>
        prev.map((x) => (x.order_id === orderId ? { ...x, orders: { ...x.orders, priority: next } } : x))
      );
    }
  };

  const archiveOrder = async (group: (typeof groupedOrders)[number]) => {
    if (!confirm(`أرشفة طلب الزبون "${group.order?.customers?.name}"؟`)) return;
    await supabase.from("orders").update({ archived: true }).eq("id", group.orderId);
    setRows((prev) => prev.filter((x) => x.order_id !== group.orderId));
    notifyToast("تمت أرشفة الطلب");
  };

  const moveQueue = async (lineId: string, dir: -1 | 1) => {
    const idx = filtered.findIndex((x) => x.id === lineId);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= filtered.length) return;
    const a = filtered[idx];
    const b = filtered[target];
    const orderA = a.sort_order || idx + 1;
    const orderB = b.sort_order || target + 1;
    await Promise.all([
      supabase.from("order_lines").update({ sort_order: orderB }).eq("id", a.id),
      supabase.from("order_lines").update({ sort_order: orderA }).eq("id", b.id),
    ]);
    loadRows(true);
  };

  const addSeparator = async () => {
    if (!newSepText.trim()) return;
    await supabase.from("workshop_separators").insert({
      origin: "serigraphie",
      month: month.startsWith("2026-") ? month : null,
      label: newSepText.trim(),
      sort_order: separators.length + 1,
    });
    setNewSepText("");
    setShowSepInput(false);
    loadRows(true);
  };

  const triggerPhotoUpload = (lineId: string) => {
    uploadLineId.current = lineId;
    fileRef.current?.click();
  };

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const lineId = uploadLineId.current;
    if (!file || !lineId) return;
    const path = `${lineId}/${Date.now()}-${file.name.replace(/\s+/g, "_")}`;
    const { error: upErr } = await supabase.storage.from("assets").upload(path, file, { upsert: true });
    if (upErr) {
      notifyToast("فشل رفع المرفق: " + upErr.message, "err");
      return;
    }
    const { data: pub } = supabase.storage.from("assets").getPublicUrl(path);
    const kind = file.type.startsWith("video/") ? "video" : file.type === "application/pdf" ? "bat" : "photo";
    await supabase.from("assets").insert({
      order_line_id: lineId,
      kind,
      file_url: pub.publicUrl,
      uploaded_by: me?.id ?? null,
    });
    e.target.value = "";
    notifyToast("تم رفع المرفق بنجاح ✓");
    loadRows(true);
  };

  const exportCsv = () => {
    const header = ["Date", "Page", "Client", "Infographe", origin === "serigraphie" ? "Sérigraphe" : "Déstiner à", "Article", "Quantité", "Etat", "Remarque", "Video/Photo"];
    const linesCsv = filtered.map((r) => [
      r.orders?.date ?? "",
      r.orders?.channels?.name ?? "",
      r.orders?.customers?.name ?? "",
      userMap.get(r.infographe_id)?.name ?? "",
      origin === "serigraphie" ? userMap.get(r.serigraphe_id)?.name ?? "" : r.technique,
      r.article_text ?? "",
      r.qty_detail ?? r.quantite,
      ETAT_LABEL[r.etat as Etat] ?? r.etat,
      r.remarque ?? r.orders?.notes ?? "",
      userMap.get(r.photographer_id)?.name ?? "",
    ]);
    const csv = "\uFEFF" + [header, ...linesCsv].map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${origin}-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleGroups = groupedOrders.slice(0, limitShow);
  const visibleSeps = separators.filter((s) => !s.month || month === "all" || month === "active" || s.month === month);

  return (
    <main className="w-full px-2 py-3 sm:px-4">
      <input ref={fileRef} type="file" accept="image/*,video/*,application/pdf" className="hidden" onChange={handlePhotoFile} />

      {toast && (
        <div
          className={
            "fixed bottom-20 left-4 z-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg sm:bottom-5 " +
            (toast.type === "err" ? "bg-rose-600" : "bg-slate-900")
          }
        >
          {toast.msg}
        </div>
      )}

      {/* الشريط العلوي */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
            {origin === "impression" ? "صفحة 1 — Impression Numérique" : "صفحة 2 — Sérigraphie & الأكياس"}
          </h1>
          <p className="text-xs text-slate-500">
            {origin === "impression"
              ? "كل زبون في صف واحد (Date, Page, Client, Infographe, Etat, Remarque) مع أصنافه تحته"
              : "طابور الأكياس المتزامن مع الصفحة 1 + فحص وحجز المخزون تلقائياً"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {origin === "serigraphie" && (me?.is_admin || me?.role === "manager") && (
            <button
              onClick={() => setShowSepInput((s) => !s)}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              + سطر فاصل
            </button>
          )}
          {canExport && (
            <button
              onClick={exportCsv}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ⬇ تصدير Excel/CSV
            </button>
          )}
          {canCreate && (
            <button
              onClick={() => { setAppendTarget(null); setDrawerOpen(true); }}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700 sm:text-sm"
            >
              + طلب جديد
            </button>
          )}
        </div>
      </div>

      {!canViewPage && (
        <div className="mx-auto mt-8 max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm font-bold text-rose-800">
          لا تملك صلاحية الدخول إلى هذه الصفحة. تواصل مع الأدمن لتفعيلها من لوحة الحسابات.
        </div>
      )}

      {canViewPage && (
      <>

      {showSepInput && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2">
          <input
            value={newSepText}
            onChange={(e) => setNewSepText(e.target.value)}
            placeholder="نص الفاصل (مثال: طلبات بعد العيد / أولوية غداً)..."
            className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
          />
          <button onClick={addSeparator} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white">
            حفظ
          </button>
        </div>
      )}

      {/* تبويبات الأشهر */}
      <div className="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          onClick={() => { setMonth("active"); setLimitShow(50); }}
          className={
            "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
            (month === "active" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
          }
        >
          المفتوحة الآن
        </button>
        {MONTHS_2026.map((m) => (
          <button
            key={m}
            onClick={() => { setMonth(m); setLimitShow(50); }}
            className={
              "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
              (month === m ? "bg-rose-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
            }
          >
            {monthLabel(m)}
          </button>
        ))}
        <button
          onClick={() => { setMonth("all"); setLimitShow(60); }}
          className={
            "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
            (month === "all" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
          }
        >
          الأرشيف
        </button>
      </div>

      {/* الفلاتر السريعة وملخص الحالة */}
      <div className="mb-3 space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 بحث سريع: اسم العميل، الصنف، الملاحظة..."
            className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-rose-400 focus:bg-white"
          />
          <select value={fChannel} onChange={(e) => setFChannel(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">كل القنوات</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {origin === "impression" && (
            <select value={fTech} onChange={(e) => setFTech(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
              <option value="">كل التقنيات</option>
              {techOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <select value={fWorker} onChange={(e) => setFWorker(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">كل الفريق</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            className={"flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold " + (onlyMine ? "border-rose-600 bg-rose-600 text-white" : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100")}
          >
            <span>مهامي ({me?.name ?? "…"})</span>
            {myOpenOrderCount > 0 && (
              <span className={"rounded-full px-1.5 py-0.5 text-[10px] font-extrabold " + (onlyMine ? "bg-white text-rose-600" : "bg-rose-600 text-white")}>
                {myOpenOrderCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setOnlyUrgent((v) => !v)}
            className={"rounded-xl border px-3 py-1.5 text-xs font-bold " + (onlyUrgent ? "border-red-600 bg-red-600 text-white" : "border-slate-200 bg-slate-50 text-red-700")}
          >
            🔥 عاجل / Montage
          </button>
        </div>

        {/* شريط التصفية السريع بالحالة بنقرة واحدة */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { v: "", l: `الكل (${fmtNum(stats.clients)} زبون • ${fmtNum(stats.total)} صنف)`, cls: "bg-slate-900 text-white", off: "bg-slate-100 text-slate-700" },
              { v: "en_attente", l: `En attente (${stats.attente})`, cls: "bg-slate-700 text-white", off: "bg-slate-100 text-slate-600" },
              { v: "en_cours", l: `En cours (${stats.cours})`, cls: "bg-amber-500 text-white", off: "bg-amber-100 text-amber-800" },
              { v: "finie", l: `Finie (${stats.finie})`, cls: "bg-emerald-600 text-white", off: "bg-emerald-100 text-emerald-800" },
              { v: "annule", l: `Annulé (${stats.annule})`, cls: "bg-rose-600 text-white", off: "bg-rose-100 text-rose-700" },
            ].map((p) => (
              <button
                key={p.v}
                type="button"
                onClick={() => setFEtat(p.v)}
                className={"rounded-lg px-2.5 py-1 font-bold transition " + (fEtat === p.v ? p.cls : p.off + " hover:opacity-80")}
              >
                {p.l}
              </button>
            ))}
            {carriedCount > 0 && (
              <span className="rounded-lg bg-amber-50 px-2 py-1 font-bold text-amber-700">
                مُرحَّل: {carriedCount}
              </span>
            )}
          </div>
          {(fChannel || fTech || fWorker || fEtat || onlyMine || onlyUrgent || search) && (
            <button
              onClick={() => { setSearch(""); setFChannel(""); setFTech(""); setFWorker(""); setFEtat(""); setOnlyMine(false); setOnlyUrgent(false); }}
              className="font-bold text-rose-600 hover:underline"
            >
              مسح الفلاتر ✕
            </button>
          )}
        </div>
      </div>

      {/* سطور الفواصل في Sérigraphie */}
      {origin === "serigraphie" && visibleSeps.length > 0 && (
        <div className="mb-3 space-y-1.5">
          {visibleSeps.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-xl border-2 border-dashed border-amber-300 bg-amber-50 px-4 py-2 text-xs font-extrabold text-amber-800">
              <span>▼ {s.label} ▼</span>
              {me?.role === "manager" && (
                <button
                  onClick={async () => { await supabase.from("workshop_separators").delete().eq("id", s.id); loadRows(true); }}
                  className="text-amber-500 hover:text-rose-600"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-400">
          جارٍ تحميل جدول {monthLabel(month)}…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white py-14 text-center text-sm text-slate-400">
          لا توجد طلبات مطابقة في هذا العرض — اضغط <b>+ طلب جديد</b> لإضافة أول طلب.
        </div>
      ) : (
        <>
          {/* جدول سطح المكتب: كل زبون صف واحد موحد في Date/Page/Client/Infographe/Etat/Remarque */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:block">
            <table className="w-full table-fixed border-collapse text-right text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-900 text-[11px] text-white">
                  {origin === "serigraphie" && <th className="w-[32px] px-1 py-2 text-center">#</th>}
                  <th className="w-[78px] px-1.5 py-2">Date</th>
                  <th className="w-[92px] px-1.5 py-2">Page</th>
                  <th className="w-[132px] px-1.5 py-2">Client</th>
                  <th className="w-[86px] px-1 py-2">Infographe</th>
                  {origin === "impression" && <th className="w-[92px] px-1.5 py-2">Déstiner à</th>}
                  <th className="px-2 py-2">Article</th>
                  <th className="w-[58px] px-1 py-2 text-center">Qté</th>
                  {origin === "impression" ? (
                    <th className="w-[84px] px-1 py-2">Envoyer</th>
                  ) : (
                    <th className="w-[82px] px-1 py-2">Sérigraphe</th>
                  )}
                  <th className="w-[92px] px-1 py-2">Etat</th>
                  <th className="w-[138px] px-1.5 py-2">Remarque</th>
                  <th className="w-[112px] px-1.5 py-2">Photo</th>
                </tr>
              </thead>
              <tbody>
                {visibleGroups.map((g, groupIdx) => {
                  const ch = g.order?.channels;
                  const isUrgent = g.order?.priority === "urgent";
                  const span = g.lines.length;
                  const zebra = groupIdx % 2 === 1 ? "bg-slate-50/40" : "bg-white";
                  const groupEtat = g.etatSummary.etat;
                  const orderClosed = g.order?.etat === "finie" || g.order?.etat === "annule";
                  const activeLines = g.lines.filter((l) => l.etat !== "annule");
                  const allLinesFinie = activeLines.length > 0 && activeLines.every((l) => l.etat === "finie");
                  const editableOrder = canModifyOrder(g.order);
                  const ownerLabel = g.order?.created_by_account_id ? accountLabels.get(g.order.created_by_account_id) : null;

                  return g.lines.map((r, lineIdx) => {
                    const isFirst = lineIdx === 0;
                    const photos = (r.assets ?? []).filter((a: any) => ["photo", "mockup", "bat", "video"].includes(a.kind));
                    const envDest = r.external_jobs?.[0]?.destination ?? r.attributes?.envoyer_pour ?? "";
                    const matchedBag =
                      origin === "serigraphie"
                        ? stockItems.find((s) => s.id === r.attributes?.stock_item_id) ??
                          matchStockBag(stockItems, r.article_text, r.attributes?.sac)
                        : null;
                    const bomReqs =
                      bomCache && r.etat !== "finie" && r.etat !== "annule"
                        ? computeBomRequirements({
                            cache: bomCache,
                            stockItems,
                            productId: r.product_id,
                            articleText: r.article_text,
                            quantite: Number(r.quantite ?? 0),
                            technique: r.technique ?? (origin === "serigraphie" ? "Sérigraphie" : "Impression"),
                            sacSpecs: r.attributes?.sac,
                            explicitStockItemId: r.attributes?.stock_item_id,
                          }).requirements
                        : [];

                    return (
                      <tr
                        key={r.id}
                        className={
                          (isFirst ? "border-t-2 border-slate-300 " : "border-t border-slate-100 ") +
                          "transition hover:bg-slate-50/90 " +
                          (ETAT_ROW_BG[r.etat as Etat] ?? "")
                        }
                      >
                        {origin === "serigraphie" && (
                          <td className="px-1 py-1.5 text-center align-top">
                            <div className="flex flex-col items-center">
                              <button onClick={() => moveQueue(r.id, -1)} className="text-[10px] leading-none text-slate-400 hover:text-rose-600" title="أعلى">▲</button>
                              <button onClick={() => moveQueue(r.id, 1)} className="text-[10px] leading-none text-slate-400 hover:text-rose-600" title="أسفل">▼</button>
                            </div>
                          </td>
                        )}

                        {/* Date (مرة واحدة للزبون) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1.5 py-1.5 align-top ${zebra}`}>
                            <div className="font-mono text-[10px] font-bold text-slate-700">{g.order?.date?.slice(2)}</div>
                            <div className="mt-0.5 flex flex-wrap gap-0.5">
                              {g.carried && <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">مُرحَّل</span>}
                              {g.order?.due_date && (
                                <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold text-slate-600">
                                  {g.order.due_date.slice(5)}
                                </span>
                              )}
                              <button
                                onClick={() => toggleUrgent(g.orderId, g.order?.priority)}
                                className={"rounded px-1 py-0.5 text-[9px] font-bold " + (isUrgent ? "bg-red-600 text-white" : "bg-slate-100 text-slate-400 hover:text-red-600")}
                                title="تبديل عاجل"
                              >
                                {isUrgent ? "Urgent" : "عادي"}
                              </button>
                            </div>
                          </td>
                        )}

                        {/* Page (مرة واحدة للزبون) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1.5 py-1.5 align-top ${zebra}`}>
                            <span
                              className="inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                              style={{ background: ch?.color ?? "#64748b" }}
                              title={ch?.name ?? ""}
                            >
                              {ch?.name ?? "—"}
                            </span>
                          </td>
                        )}

                        {/* Client (مرة واحدة للزبون + إتمام الطلب كاملاً) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1.5 py-1.5 align-top ${zebra}`}>
                            <div className="break-words text-[11px] font-extrabold leading-snug text-slate-900">{g.order?.customers?.name}</div>
                            {!editableOrder && ownerLabel && (
                              <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500">
                                🔒 {ownerLabel}
                              </div>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[9px] font-bold text-slate-700">
                                {g.etatSummary.doneCount}/{g.etatSummary.totalCount} منتهي
                              </span>
                              {canCreate && editableOrder && (
                                <button
                                  onClick={() => {
                                    setAppendTarget({
                                      orderId: g.orderId,
                                      customerName: g.order?.customers?.name ?? "",
                                      channelName: ch?.name ?? "",
                                      date: g.order?.date ?? "",
                                      infographeId: g.infographeId,
                                      photographerId: g.photographerId,
                                      etat: groupEtat,
                                      remarque: g.remarqueText,
                                      montage: g.hasMontage,
                                    });
                                    setDrawerOpen(true);
                                  }}
                                  className="rounded border border-dashed border-slate-300 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 hover:border-rose-400 hover:text-rose-600"
                                >
                                  + صنف
                                </button>
                              )}
                              {canDeleteOrArchive && editableOrder && (
                                <button
                                  onClick={() => archiveOrder(g)}
                                  className="rounded px-1 py-0.5 text-[9px] text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                                  title="أرشفة الطلب"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                            <div className="mt-1">
                              {!orderClosed ? (
                                canComplete && (
                                  <button
                                    onClick={() => completeWholeOrder(g)}
                                    className={
                                      "w-full rounded-lg px-1.5 py-1 text-[9px] font-extrabold transition " +
                                      (allLinesFinie
                                        ? "bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
                                        : "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100")
                                    }
                                    title="إنهاء طلب الزبون كاملاً وإغلاقه"
                                  >
                                    {allLinesFinie ? "✓ إتمام الطلب كاملاً" : "✓ إتمام الكل"}
                                  </button>
                                )
                              ) : (
                                <div className="flex items-center justify-between gap-1 rounded-lg bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                                  <span>مكتمل ✓</span>
                                  {canComplete && (
                                    <button onClick={() => reopenOrder(g)} className="text-slate-400 hover:text-rose-600" title="إعادة فتح">
                                      ↺
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        {/* Infographe (مرة واحدة للزبون + شارة BAT) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1 py-1.5 align-top ${zebra}`}>
                            <select
                              value={g.infographeId}
                              onChange={(e) => updateOrderInfographe(g, e.target.value)}
                              className="w-full rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px] font-semibold text-slate-700"
                            >
                              <option value="">—</option>
                              {infographes.map((u) => (
                                <option key={u.id} value={u.id}>{u.name}</option>
                              ))}
                            </select>
                            {g.infographeId && (
                              <button
                                onClick={() => toggleOrderDesignApproved(g)}
                                className={"mt-1 w-full rounded px-1 py-0.5 text-[9px] font-bold " + (g.designApproved ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500 hover:bg-emerald-50")}
                                title="تأكيد جاهزية التصميم BAT"
                              >
                                {g.designApproved ? "BAT ✓" : "تصميم…"}
                              </button>
                            )}
                          </td>
                        )}

                        {/* Déstiner à (Impression only - per item) */}
                        {origin === "impression" && (
                          <td className="px-1 py-1.5 align-top">
                            <select
                              value={r.technique}
                              onChange={async (e) => {
                                const t = e.target.value;
                                await patchLine(r.id, { technique: t });
                                if (t === "Sérigraphie") {
                                  const { data: existingChild } = await supabase
                                    .from("order_lines")
                                    .select("id")
                                    .eq("parent_line_id", r.id)
                                    .maybeSingle();
                                  if (!existingChild) {
                                    await supabase.from("order_lines").insert({
                                      order_id: r.order_id,
                                      parent_line_id: r.id,
                                      article_text: r.article_text,
                                      quantite: r.quantite,
                                      qty_detail: r.qty_detail,
                                      technique: "Sérigraphie",
                                      origin: "serigraphie",
                                      etat: r.etat,
                                      infographe_id: r.infographe_id,
                                      photographer_id: r.photographer_id,
                                      remarque: r.remarque,
                                      montage_state: r.montage_state,
                                    });
                                    notifyToast("تم إرسال الصنف تلقائياً لصفحة Sérigraphie ✓");
                                  }
                                }
                              }}
                              className={"w-full rounded-md border px-1 py-0.5 text-[10px] font-bold " + (r.technique === "Sérigraphie" ? "border-pink-200 bg-pink-50 text-pink-800" : "border-slate-200 bg-slate-50 text-slate-700")}
                            >
                              {techOptions.map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                          </td>
                        )}

                        {/* Article (قابل للتعديل السريع بالنقر + التفاصيل والملاحظة الخاصة بالمنتج) */}
                        <td className="px-2 py-1.5 align-top">
                          {editArtId === r.id && editableOrder ? (
                            <input
                              autoFocus
                              value={editArtVal}
                              onChange={(e) => setEditArtVal(e.target.value)}
                              onBlur={async () => {
                                if (editArtVal.trim()) await patchLine(r.id, { article_text: editArtVal.trim() });
                                setEditArtId(null);
                              }}
                              onKeyDown={async (e) => {
                                if (e.key === "Enter") {
                                  if (editArtVal.trim()) await patchLine(r.id, { article_text: editArtVal.trim() });
                                  setEditArtId(null);
                                }
                              }}
                              className="w-full rounded border border-rose-400 px-1.5 py-0.5 text-[11px]"
                            />
                          ) : (
                            <div
                              onClick={() => { if (editableOrder) { setEditArtId(r.id); setEditArtVal(r.article_text ?? ""); } }}
                              className={"break-words text-[11px] font-semibold leading-snug text-slate-900 " + (editableOrder ? "cursor-pointer hover:text-rose-600 " : "") + (r.etat === "annule" ? "line-through" : "")}
                              title={editableOrder ? "اضغط لتعديل الصنف" : "عرض فقط"}
                            >
                              {r.article_text}
                            </div>
                          )}
                          {r.details && (
                            <div className="mt-0.5 break-words text-[10px] text-slate-500">
                              <span className="font-bold text-slate-600">تفاصيل:</span> {r.details}
                            </div>
                          )}
                          {r.remarque && r.remarque !== g.order?.notes && (
                            <div className="mt-0.5 break-words text-[10px] text-indigo-700">
                              <span className="font-bold">ملاحظة:</span> {r.remarque}
                            </div>
                          )}
                          {bomReqs.length > 0 ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {bomReqs.slice(0, 3).map((b) => {
                                const low = b.on_hand < b.need || b.shortage > 0;
                                return (
                                  <span
                                    key={b.stock_item_id}
                                    className={
                                      "inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold " +
                                      (low ? "bg-red-100 text-red-700" : "bg-emerald-50 text-emerald-700")
                                    }
                                    title={`${b.stock_item_name}: مطلوب ${fmtNum(b.need)} ${b.unit} • متوفر ${fmtNum(b.on_hand)}`}
                                  >
                                    {b.stock_item_name.split("(")[0].trim()}: {fmtNum(b.need)}/{fmtNum(b.on_hand)}
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            origin === "serigraphie" && matchedBag && r.etat !== "finie" && r.etat !== "annule" && (
                              <div
                                className={
                                  "mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-bold " +
                                  (matchedBag.on_hand >= Number(r.quantite)
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-red-100 text-red-700")
                                }
                              >
                                <span>{matchedBag.name}:</span>
                                <span>{fmtNum(matchedBag.on_hand)} متاح</span>
                              </div>
                            )
                          )}
                        </td>

                        {/* Quantité (قابل للتعديل السريع بالنقر) */}
                        <td className="px-1 py-1.5 text-center align-top">
                          {editQtyId === r.id ? (
                            <input
                              autoFocus
                              value={editQtyVal}
                              onChange={(e) => setEditQtyVal(e.target.value)}
                              onBlur={async () => {
                                const { qty, detail } = parseQtyInput(editQtyVal);
                                await patchLine(r.id, { quantite: qty, qty_detail: detail });
                                setEditQtyId(null);
                              }}
                              onKeyDown={async (e) => {
                                if (e.key === "Enter") {
                                  const { qty, detail } = parseQtyInput(editQtyVal);
                                  await patchLine(r.id, { quantite: qty, qty_detail: detail });
                                  setEditQtyId(null);
                                }
                              }}
                              className="w-full rounded border border-rose-400 px-1 py-0.5 text-center text-[10px]"
                            />
                          ) : (
                            <button
                              onClick={() => { setEditQtyId(r.id); setEditQtyVal(String(r.qty_detail ?? r.quantite)); }}
                              className="inline-block max-w-full truncate rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-rose-600"
                              title="اضغط لتعديل الكمية"
                            >
                              {r.qty_detail === "غير محدد" ? "—" : (r.qty_detail ?? fmtNum(r.quantite))}
                            </button>
                          )}
                        </td>

                        {/* Envoyer pour / Sérigraphe */}
                        {origin === "impression" ? (
                          <td className="px-1 py-1.5 align-top">
                            <select
                              value={envDest}
                              onChange={async (e) => {
                                const v = e.target.value;
                                const nextAttrs = { ...(r.attributes ?? {}), envoyer_pour: v || undefined };
                                await patchLine(r.id, { attributes: nextAttrs });
                                if (v) {
                                  await supabase.from("external_jobs").insert({
                                    order_line_id: r.id,
                                    destination: v,
                                    sent_date: new Date().toISOString().slice(0, 10),
                                  });
                                }
                              }}
                              className="w-full rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px]"
                            >
                              <option value="">داخلي</option>
                              {envOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          </td>
                        ) : (
                          <td className="px-1 py-1.5 align-top">
                            <select
                              value={r.serigraphe_id ?? ""}
                              onChange={async (e) => {
                                const uid = e.target.value || null;
                                await patchLine(r.id, { serigraphe_id: uid });
                                if (uid) {
                                  pushToUsers(
                                    [uid],
                                    `تعيين سيريغرافي: ${g.order?.customers?.name ?? ""}`,
                                    `${r.article_text} (×${r.qty_detail ?? r.quantite})`,
                                    `assign-ser-${r.id}`
                                  );
                                }
                              }}
                              className="w-full rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px] font-bold text-slate-800"
                            >
                              <option value="">—</option>
                              {serigraphes.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                          </td>
                        )}

                        {/* Etat (لكل منتج على حدة) */}
                        <td className="px-1 py-1.5 align-top">
                          <select
                            disabled={!canChangeEtat}
                            value={r.etat}
                            onChange={(e) => updateLineEtat(r, e.target.value as Etat)}
                            className={"w-full rounded-full border px-1.5 py-0.5 text-[10px] font-bold outline-none disabled:opacity-70 " + ETAT_STYLE[r.etat as Etat]}
                          >
                            <option value="en_attente">En attente</option>
                            <option value="en_cours">En cours</option>
                            <option value="finie">Finie</option>
                            <option value="annule">Annulé</option>
                          </select>
                        </td>

                        {/* Remarque + Montage (مرة واحدة للزبون) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1.5 py-1.5 align-top ${zebra}`}>
                            <div className="flex items-start gap-1">
                              <button
                                disabled={!editableOrder}
                                onClick={() => toggleOrderMontage(g)}
                                className={"shrink-0 rounded px-1 py-0.5 text-[9px] font-bold disabled:opacity-60 " + (g.hasMontage ? "bg-red-600 text-white" : "bg-slate-100 text-slate-400 hover:text-red-600")}
                                title="تبديل حالة Montage للطلب"
                              >
                                Montage
                              </button>
                              {editRemOrderId === g.orderId && editableOrder ? (
                                <input
                                  autoFocus
                                  value={editRemVal}
                                  onChange={(e) => setEditRemVal(e.target.value)}
                                  onBlur={async () => {
                                    await updateOrderRemarque(g, editRemVal);
                                    setEditRemOrderId(null);
                                  }}
                                  onKeyDown={async (e) => {
                                    if (e.key === "Enter") {
                                      await updateOrderRemarque(g, editRemVal);
                                      setEditRemOrderId(null);
                                    }
                                  }}
                                  className="w-full rounded border border-rose-400 px-1 py-0.5 text-[10px]"
                                />
                              ) : (
                                <button
                                  disabled={!editableOrder}
                                  onClick={() => { setEditRemOrderId(g.orderId); setEditRemVal(g.remarqueText); }}
                                  className="min-w-0 break-words text-right text-[10px] leading-snug text-slate-600 hover:text-rose-600 disabled:hover:text-slate-600"
                                  title={editableOrder ? "اضغط لتعديل الملاحظة" : "عرض فقط"}
                                >
                                  {g.remarqueText || <span className="text-slate-300">+ ملاحظة</span>}
                                </button>
                              )}
                            </div>
                          </td>
                        )}

                        {/* Vidéographe (مرة واحدة للطلب كاملاً) + مرفقات كل منتج */}
                        <td className="px-1 py-1.5 align-top">
                          {isFirst && (
                            <select
                              disabled={!editableOrder}
                              value={g.photographerId}
                              onChange={(e) => updateOrderPhotographer(g, e.target.value)}
                              className="mb-1 w-full rounded-lg border border-slate-200 bg-white px-1 py-0.5 text-[10px] font-bold text-slate-700 disabled:opacity-60"
                              title="Vidéographe للطلب كاملاً"
                            >
                              <option value="">Vidéographe: —</option>
                              {photographers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                          )}
                          <div className="flex items-center gap-0.5">
                            {photos.length > 0 && (
                              <button
                                onClick={() => setPhotoModal(r)}
                                className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                                title="معاينة المرفقات / Mockup"
                              >
                                📷{photos.length}
                              </button>
                            )}
                            {canUpload && editableOrder && (
                              <button
                                onClick={() => triggerPhotoUpload(r.id)}
                                className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:border-rose-400 hover:text-rose-600"
                                title="رفع صورة / فيديو / PDF"
                              >
                                +
                              </button>
                            )}
                            <button
                              onClick={() => setDetailsTarget({ order: g.order, line: r, allOrderLines: g.lines })}
                              className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:border-slate-900 hover:bg-slate-900 hover:text-white"
                              title="تفاصيل وسجل وتعديل متقدم"
                            >
                              ⓘ
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>

          {/* عرض البطاقات للهاتف والأجهزة اللوحية (بطاقة واحدة لكل زبون) */}
          <div className="space-y-2.5 lg:hidden">
            {visibleGroups.map((g) => {
              const ch = g.order?.channels;
              const isUrgent = g.order?.priority === "urgent";
              const groupEtat = g.etatSummary.etat;
              const orderClosed = g.order?.etat === "finie" || g.order?.etat === "annule";
              const activeLines = g.lines.filter((l) => l.etat !== "annule");
              const allLinesFinie = activeLines.length > 0 && activeLines.every((l) => l.etat === "finie");
              return (
                <div key={g.orderId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="space-y-1.5 border-b border-slate-100 bg-slate-50/80 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: ch?.color ?? "#64748b" }}>
                          {ch?.name}
                        </span>
                        <span className="text-xs font-extrabold text-slate-900">{g.order?.customers?.name}</span>
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">{g.etatSummary.doneCount}/{g.etatSummary.totalCount} منتهي</span>
                        {isUrgent && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white">Urgent</span>}
                        {g.carried && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">مُرحَّل</span>}
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">{g.order?.date}</span>
                    </div>

                    {/* Infographe + Montage + إتمام الطلب مرة واحدة للزبون على الهاتف */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={g.infographeId}
                        onChange={(e) => updateOrderInfographe(g, e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold"
                      >
                        <option value="">Infographe: —</option>
                        {infographes.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                      <button
                        onClick={() => toggleOrderMontage(g)}
                        className={"rounded-lg px-2 py-1 text-[10px] font-bold " + (g.hasMontage ? "bg-red-600 text-white" : "border border-slate-200 bg-white text-slate-500")}
                      >
                        Montage
                      </button>
                      {!orderClosed ? (
                        <button
                          onClick={() => completeWholeOrder(g)}
                          className={
                            "rounded-lg px-2.5 py-1 text-[10px] font-extrabold " +
                            (allLinesFinie ? "bg-emerald-600 text-white" : "border border-emerald-300 bg-emerald-50 text-emerald-800")
                          }
                        >
                          {allLinesFinie ? "✓ إتمام الطلب كاملاً" : "✓ إتمام الكل"}
                        </button>
                      ) : (
                        <span className="rounded-lg bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800">مكتمل ✓</span>
                      )}
                      <button
                        onClick={() => {
                          setAppendTarget({
                            orderId: g.orderId,
                            customerName: g.order?.customers?.name ?? "",
                            channelName: ch?.name ?? "",
                            date: g.order?.date ?? "",
                            infographeId: g.infographeId,
                            etat: groupEtat,
                            remarque: g.remarqueText,
                            montage: g.hasMontage,
                          });
                          setDrawerOpen(true);
                        }}
                        className="mr-auto rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700"
                      >
                        + صنف
                      </button>
                    </div>
                    {g.remarqueText && <div className="text-[11px] text-slate-600">📝 {g.remarqueText}</div>}
                  </div>

                  <div className="divide-y divide-slate-100">
                    {g.lines.map((r) => {
                      const photos = (r.assets ?? []).filter((a: any) => ["photo", "mockup", "bat", "video"].includes(a.kind));
                      return (
                        <div key={r.id} className={"px-3 py-2 " + (ETAT_ROW_BG[r.etat as Etat] ?? "")}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-bold text-slate-800">{r.article_text}</div>
                            <span className="shrink-0 rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">× {r.qty_detail === "غير محدد" ? "—" : (r.qty_detail ?? fmtNum(r.quantite))}</span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <select
                              value={r.etat}
                              onChange={(e) => updateLineEtat(r, e.target.value as Etat)}
                              className={"rounded-full border px-2.5 py-0.5 text-[11px] font-bold " + ETAT_STYLE[r.etat as Etat]}
                            >
                              <option value="en_attente">En attente</option>
                              <option value="en_cours">En cours</option>
                              <option value="finie">Finie</option>
                              <option value="annule">Annulé</option>
                            </select>
                            {origin === "serigraphie" && (
                              <>
                                <button onClick={() => moveQueue(r.id, -1)} className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs">▲</button>
                                <button onClick={() => moveQueue(r.id, 1)} className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs">▼</button>
                                <select
                                  value={r.serigraphe_id ?? ""}
                                  onChange={(e) => patchLine(r.id, { serigraphe_id: e.target.value || null })}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px]"
                                >
                                  <option value="">Sérigraphe</option>
                                  {serigraphes.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                                </select>
                              </>
                            )}
                            {photos.length > 0 && (
                              <button onClick={() => setPhotoModal(r)} className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                                📷 {photos.length}
                              </button>
                            )}
                            <button onClick={() => triggerPhotoUpload(r.id)} className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600">
                              + مرفق
                            </button>
                            <button
                              onClick={() => setDetailsTarget({ order: g.order, line: r, allOrderLines: g.lines })}
                              className="rounded-lg border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700"
                            >
                              ⓘ تفاصيل
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {groupedOrders.length > limitShow && (
            <div className="mt-4 text-center">
              <button
                onClick={() => setLimitShow((n) => n + 60)}
                className="rounded-xl border border-slate-200 bg-white px-6 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
              >
                عرض المزيد ({visibleGroups.length} من {groupedOrders.length} زبون)
              </button>
            </div>
          )}
        </>
      )}

      {/* مودال معاينة الصور */}
      {photoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setPhotoModal(null)}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <div className="text-sm font-extrabold">{photoModal.orders?.customers?.name} — {photoModal.article_text}</div>
                <div className="text-xs text-slate-400">مرفقات الطلب ({photoModal.assets?.length ?? 0})</div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => triggerPhotoUpload(photoModal.id)} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">
                  + رفع صورة
                </button>
                <button onClick={() => setPhotoModal(null)} className="rounded-lg px-2 py-1 text-sm text-slate-400">✕</button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(photoModal.assets ?? []).map((a: any) => {
                const isVideo = a.kind === "video" || /\.(mp4|webm|mov)$/i.test(a.file_url);
                const isPdf = a.kind === "bat" && /\.pdf$/i.test(a.file_url);
                return (
                  <div key={a.id} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-1.5">
                    {isVideo ? (
                      <video src={a.file_url} controls className="h-56 w-full rounded-lg bg-black object-contain" />
                    ) : isPdf ? (
                      <a href={a.file_url} target="_blank" rel="noreferrer" className="flex h-56 flex-col items-center justify-center gap-2 text-xs font-bold text-rose-700 hover:underline">
                        <span className="text-3xl">📄</span>
                        <span>فتح ملف BAT / PDF</span>
                      </a>
                    ) : (
                      <a href={a.file_url} target="_blank" rel="noreferrer" className="block">
                        <img src={a.file_url} alt="مرفق الطلب" className="h-56 w-full object-contain" />
                      </a>
                    )}
                    <div className="mt-1 flex items-center justify-between px-1 text-[10px] text-slate-500">
                      <span className="font-mono uppercase">{a.kind}</span>
                      <a href={a.file_url} target="_blank" rel="noreferrer" className="font-bold text-indigo-600 hover:underline">
                        فتح ↗
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <QuickOrderDrawer
        open={drawerOpen}
        origin={origin}
        appendToOrder={appendTarget}
        onClose={() => { setDrawerOpen(false); setAppendTarget(null); }}
        onSaved={() => {
          loadRows(true);
          loadMeta();
          notifyToast("تم حفظ الطلب بنجاح ✓");
        }}
      />

      <LineDetailsDrawer
        target={detailsTarget}
        me={me}
        channels={channels}
        stockItems={stockItems}
        bomCache={bomCache}
        onClose={() => setDetailsTarget(null)}
        onChanged={() => {
          loadRows(true);
          loadMeta();
        }}
        onToast={notifyToast}
      />
      </>
      )}
    </main>
  );
}
