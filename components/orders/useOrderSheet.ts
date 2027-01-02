"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/me";
import type { AppendOrderTarget, EditOrderTarget } from "@/components/QuickOrderDrawer";
import {
  BomCatalogCache,
  computeBomRequirements,
  loadBomCatalogCache,
  syncAllStockForLineEtat,
} from "@/lib/bomEngine";
import {
  Etat,
  ETAT_LABEL,
  TECHNIQUES,
  ENVOYER_POUR_DEFAULT,
  StockRow,
  fmtNum,
  loadStockWithBalances,
  matchStockBag,
  mergeUnifiedDestinations,
  parseQtyInput,
  syncStockForLine,
} from "@/lib/shop";
import { getSheetMonths, monthBounds, summarizeOrderEtat, summarizeRemarque } from "@/lib/orderSheetHelpers";
import { broadcastLiveUpdate, useLiveAutoSync } from "@/lib/liveSync";
import {
  syncTasksForCreatedLines,
  syncTasksOnDesignApproved,
  syncTasksOnLineEtat,
  syncTasksOnOrderCompleted,
  upsertWorkflowTask,
} from "@/lib/taskEngine";

export function useOrderSheet(origin: "impression" | "serigraphie") {
  const sheetMonths = useMemo(() => getSheetMonths(), []);
  const currentYm = useMemo(() => new Date().toISOString().slice(0, 7), []);
  const defaultMonth = sheetMonths.includes(currentYm) ? currentYm : sheetMonths[0] ?? "active";
  const storageKey = `orderSheet:${origin}:view`;

  const [month, setMonth] = useState<string>(defaultMonth);
  const [viewRestored, setViewRestored] = useState(false);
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
  const [datePreset, setDatePreset] = useState<"all" | "today" | "yesterday" | "this_week" | "last_7" | "last_30" | "custom">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "urgent" | "client">("newest");
  const [pageSize, setPageSize] = useState<number>(50);
  const [onlyMine, setOnlyMine] = useState(false);
  const [onlyUrgent, setOnlyUrgent] = useState(false);
  const [limitShow, setLimitShow] = useState(50);

  // استعادة نفس الشهر والفلاتر عند إعادة تحديث الصفحة
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const s = JSON.parse(raw);
        if (s.month) setMonth(s.month);
        if (typeof s.search === "string") setSearch(s.search);
        if (typeof s.fChannel === "string") setFChannel(s.fChannel);
        if (typeof s.fWorker === "string") setFWorker(s.fWorker);
        if (typeof s.fTech === "string") setFTech(s.fTech);
        if (typeof s.fEtat === "string") setFEtat(s.fEtat);
        if (s.datePreset) setDatePreset(s.datePreset);
        if (typeof s.dateFrom === "string") setDateFrom(s.dateFrom);
        if (typeof s.dateTo === "string") setDateTo(s.dateTo);
        if (s.sortBy) setSortBy(s.sortBy);
        if (typeof s.pageSize === "number") {
          setPageSize(s.pageSize);
          setLimitShow(s.pageSize);
        }
        if (typeof s.onlyMine === "boolean") setOnlyMine(s.onlyMine);
        if (typeof s.onlyUrgent === "boolean") setOnlyUrgent(s.onlyUrgent);
      }
    } catch {
      // ignore
    } finally {
      setViewRestored(true);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!viewRestored || typeof window === "undefined") return;
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          month,
          search,
          fChannel,
          fWorker,
          fTech,
          fEtat,
          datePreset,
          dateFrom,
          dateTo,
          sortBy,
          pageSize,
          onlyMine,
          onlyUrgent,
        })
      );
    } catch {
      // ignore
    }
  }, [viewRestored, storageKey, month, search, fChannel, fWorker, fTech, fEtat, datePreset, dateFrom, dateTo, sortBy, pageSize, onlyMine, onlyUrgent]);

  // التعديل السريع والمودالات
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [appendTarget, setAppendTarget] = useState<AppendOrderTarget | null>(null);
  const [editOrderTarget, setEditOrderTarget] = useState<EditOrderTarget | null>(null);
  const [defectiveTarget, setDefectiveTarget] = useState<any | null>(null);
  const [etatTarget, setEtatTarget] = useState<{ line: any; newEtat: Etat } | null>(null);
  const [bomCache, setBomCache] = useState<BomCatalogCache | null>(null);
  const [photoModal, setPhotoModal] = useState<any | null>(null);
  const [editRemOrderId, setEditRemOrderId] = useState<string | null>(null);
  const [editRemVal, setEditRemVal] = useState("");
  const [editRemLineId, setEditRemLineId] = useState<string | null>(null);
  const [editRemLineVal, setEditRemLineVal] = useState("");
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
      "id, order_id, product_id, bom_version_id, article_text, details, quantite, qty_detail, defective_qty, defective_reason, defective_worker_name, defective_by_account_id, defective_at, etat_worker_name, etat_updated_at, etat_history, technique, attributes, etat, design_state, infographe_id, serigraphe_id, photographer_id, remarque, montage_state, parent_line_id, origin, sort_order, created_at, orders!inner(id, order_no, date, due_date, priority, etat, notes, archived, channel_id, customer_id, commercial_id, created_by_account_id, photographer_id, created_at, customers(name), channels(id, name, color)), assets(id, kind, file_url), external_jobs(id, destination, sent_date, return_date)";

    let combined: any[] = [];
    let carried = 0;

    if (month === "active") {
      const { data } = await supabase
        .from("order_lines")
        .select(selectStr)
        .eq("origin", origin)
        .eq("orders.archived", false)
        .in("orders.etat", ["en_attente", "imprime", "en_cours"])
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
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
          .in("orders.etat", ["en_attente", "imprime", "en_cours"])
          .order("id", { ascending: true })
          .limit(300),
      ]);
      const earlierMarked = (openEarlier ?? []).map((r: any) => ({ ...r, _carried: true }));
      carried = earlierMarked.length;
      combined = [...earlierMarked, ...(monthRows ?? [])];
    }

    combined.sort((a, b) => {
      if (origin === "serigraphie") {
        const sa = Number(a.sort_order ?? 0);
        const sb = Number(b.sort_order ?? 0);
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
      .on("postgres_changes", { event: "*", schema: "public", table: "external_jobs" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "customers" }, scheduleReload)
      .on("postgres_changes", { event: "*", schema: "public", table: "workshop_separators" }, scheduleReload)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [origin, loadRows]);

  // مزامنة تلقائية فورية بين التبويبات وفي الخلفية بدون الحاجة لإعادة التحديث
  useLiveAutoSync(() => {
    loadRows(true);
  }, 6000);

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

  const isAdminAccount = Boolean(me?.is_admin || me?.account?.group_type === "admin" || canEditOthers);
  const canRecordDefective = Boolean(isAdminAccount || !perms || perms.record_defective);
  const isCommercial = me?.account?.group_type === "commercial";
  const canModifyOrder = (order: any) => {
    if (isAdminAccount) return true;
    if (!canEdit) return false;
    const ownerAccId = order?.created_by_account_id ?? null;
    return Boolean(ownerAccId && me?.account?.id && ownerAccId === me.account.id);
  };
  const canChangeOrderEtat = (order: any) => {
    if (!canChangeEtat) return false;
    if (isCommercial && !canModifyOrder(order)) return false;
    return true;
  };
  const canCompleteThisOrder = (order: any) => {
    if (!canComplete) return false;
    if (isCommercial && !canModifyOrder(order)) return false;
    return true;
  };
  const canDeleteThisOrder = (order: any) => {
    if (isAdminAccount) return true;
    if (isCommercial) return canModifyOrder(order);
    return canDeleteOrArchive && canModifyOrder(order);
  };
  const canPickSerigraphe = (order: any) => {
    if (isAdminAccount || me?.account?.group_type === "serigraphe" || me?.role === "serigraphe") return true;
    return canModifyOrder(order);
  };

  const { effectiveFrom, effectiveTo } = useMemo(() => {
    const fmt = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    };
    const now = new Date();
    const today = fmt(now);
    if (datePreset === "today") return { effectiveFrom: today, effectiveTo: today };
    if (datePreset === "yesterday") {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const ys = fmt(y);
      return { effectiveFrom: ys, effectiveTo: ys };
    }
    if (datePreset === "this_week") {
      const start = new Date(now);
      const diffToSat = (start.getDay() + 1) % 7;
      start.setDate(start.getDate() - diffToSat);
      return { effectiveFrom: fmt(start), effectiveTo: today };
    }
    if (datePreset === "last_7") {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      return { effectiveFrom: fmt(s), effectiveTo: today };
    }
    if (datePreset === "last_30") {
      const s = new Date(now);
      s.setDate(s.getDate() - 29);
      return { effectiveFrom: fmt(s), effectiveTo: today };
    }
    if (datePreset === "custom") {
      return { effectiveFrom: dateFrom || "", effectiveTo: dateTo || "" };
    }
    return { effectiveFrom: "", effectiveTo: "" };
  }, [datePreset, dateFrom, dateTo]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const todayStr = new Date().toISOString().slice(0, 10);
    return rows.filter((r) => {
      if (allowedChannelIds && allowedChannelIds.length > 0 && !allowedChannelIds.includes(r.orders?.channel_id)) return false;
      if (fChannel && r.orders?.channel_id !== fChannel) return false;
      if (fTech && r.technique !== fTech) return false;
      if (fEtat && r.etat !== fEtat) return false;
      if (effectiveFrom && (r.orders?.date ?? "") < effectiveFrom) return false;
      if (effectiveTo && (r.orders?.date ?? "") > effectiveTo) return false;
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
  }, [rows, allowedChannelIds, fChannel, fTech, fEtat, effectiveFrom, effectiveTo, fWorker, onlyMine, onlyUrgent, search, me?.id]);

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
    if (sortBy === "oldest") {
      groups.sort((a, b) => String(a.order?.date ?? "").localeCompare(String(b.order?.date ?? "")));
    } else if (sortBy === "urgent") {
      groups.sort((a, b) => {
        const ua = a.order?.priority === "urgent" ? 0 : 1;
        const ub = b.order?.priority === "urgent" ? 0 : 1;
        if (ua !== ub) return ua - ub;
        return String(b.order?.date ?? "").localeCompare(String(a.order?.date ?? ""));
      });
    } else if (sortBy === "client") {
      groups.sort((a, b) => String(a.order?.customers?.name ?? "").localeCompare(String(b.order?.customers?.name ?? ""), "ar"));
    }
    return groups;
  }, [filtered, sortBy]);

  const unifiedDestinations = useMemo(
    () => mergeUnifiedDestinations(techOptions, envOptions),
    [techOptions, envOptions]
  );

  const stats = useMemo(() => {
    return {
      clients: groupedOrders.length,
      total: filtered.length,
      attente: filtered.filter((r) => r.etat === "en_attente").length,
      imprime: filtered.filter((r) => r.etat === "imprime").length,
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

  const requestEtatChange = (line: any, newEtat: Etat) => {
    if (line.etat === newEtat) return;
    if (!canChangeOrderEtat(line.orders)) {
      notifyToast("لا يمكنك تغيير حالة طلب أدخله كومرسيال آخر", "err");
      return;
    }
    setEtatTarget({ line, newEtat });
  };

  // تحديث حالة منتج واحد فقط مع إلزامية اسم العامل وبقائه ظاهراً حتى إتمام الطلب كاملاً
  const updateLineEtat = async (line: any, newEtat: Etat, workerName: string): Promise<boolean> => {
    if (line.etat === newEtat) return true;
    const cleanWorker = workerName.trim();
    if (!cleanWorker) {
      notifyToast("يرجى كتابة اسم العامل لتغيير الحالة", "err");
      return false;
    }
    if (!canChangeOrderEtat(line.orders)) {
      notifyToast("لا يمكنك تغيير حالة طلب أدخله كومرسيال آخر", "err");
      return false;
    }
    const stockRes = await syncStockForOrderLine(line, newEtat);
    if (!stockRes.ok) {
      notifyToast(stockRes.warning ?? "رصيد المخزون غير كافٍ", "err");
      return false;
    }
    if (stockRes.warning) notifyToast(stockRes.warning, "err");
    if (newEtat === "imprime" || newEtat === "en_cours" || newEtat === "annule" || newEtat === "finie") loadMeta();

    const nowIso = new Date().toISOString();
    const prevHistory = Array.isArray(line.etat_history) ? line.etat_history : [];
    const nextHistory = [...prevHistory, { etat: newEtat, worker: cleanWorker, at: nowIso }];
    const { error } = await supabase
      .from("order_lines")
      .update({
        etat: newEtat,
        etat_worker_name: cleanWorker,
        etat_updated_at: nowIso,
        etat_history: nextHistory,
      })
      .eq("id", line.id);
    if (error) {
      notifyToast(error.message, "err");
      return false;
    }
    await supabase.from("status_log").insert({
      order_line_id: line.id,
      old_etat: line.etat,
      new_etat: newEtat,
      user_id: me?.id ?? null,
      worker_name: cleanWorker,
    });
    // نبقي حالة الطلب الإجمالية مفتوحة (en_cours) أثناء العمل حتى يضغط المستخدم "إتمام الطلب"
    const nextOrderEtat =
      line.orders?.etat === "en_attente" && (newEtat === "imprime" || newEtat === "en_cours" || newEtat === "finie")
        ? "en_cours"
        : line.orders?.etat;
    if (nextOrderEtat && nextOrderEtat !== line.orders?.etat) {
      await supabase.from("orders").update({ etat: nextOrderEtat }).eq("id", line.order_id);
    }
    await syncTasksOnLineEtat(supabase, {
      line,
      newEtat,
      customerName: line.orders?.customers?.name ?? "",
      priority: line.orders?.priority,
    });
    setRows((prev) =>
      prev.map((x) => {
        if (x.id === line.id) {
          const nextAttrs = { ...(x.attributes ?? {}) };
          if (newEtat === "imprime" || newEtat === "en_cours" || newEtat === "finie") {
            nextAttrs.stock_deducted = true;
            nextAttrs.stock_reserved = false;
          } else if (newEtat === "annule") {
            nextAttrs.stock_deducted = false;
            nextAttrs.stock_reserved = false;
          }
          return {
            ...x,
            etat: newEtat,
            etat_worker_name: cleanWorker,
            etat_updated_at: nowIso,
            etat_history: nextHistory,
            attributes: nextAttrs,
            orders: { ...x.orders, etat: nextOrderEtat ?? x.orders?.etat },
          };
        }
        if (x.order_id === line.order_id && nextOrderEtat) return { ...x, orders: { ...x.orders, etat: nextOrderEtat } };
        return x;
      })
    );
    notifyToast(`تم تحديث "${line.article_text}" → ${ETAT_LABEL[newEtat]} (${cleanWorker})`);
    broadcastLiveUpdate("orders");
    return true;
  };

  // إتمام طلب الزبون كاملاً (إغلاق الطلب بعد انتهاء كافة أصنافه)
  const completeWholeOrder = async (group: (typeof groupedOrders)[number]) => {
    if (!canCompleteThisOrder(group.order)) {
      notifyToast("لا يمكنك إتمام طلب أدخله كومرسيال آخر", "err");
      return;
    }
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
    }
    const { error } = await supabase.from("orders").update({ etat: "finie" }).eq("id", group.orderId);
    if (error) {
      notifyToast(error.message, "err");
      return;
    }
    await syncTasksOnOrderCompleted(supabase, {
      orderId: group.orderId,
      customerName: group.order?.customers?.name ?? "",
      photographerId: group.photographerId || null,
      priority: group.order?.priority,
      lines: group.lines,
    });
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
    if (!canCompleteThisOrder(group.order)) {
      notifyToast("لا يمكنك إعادة فتح طلب أدخله كومرسيال آخر", "err");
      return;
    }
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
    if (infId && group.lines.length > 0) {
      await syncTasksForCreatedLines(supabase, {
        orderId: group.orderId,
        customerName: group.order?.customers?.name ?? "",
        priority: group.order?.priority,
        infographeId: infId,
        lines: group.lines.map((l) => ({ ...l, infographe_id: infId })),
      });
      pushToUsers(
        [infId],
        `مهمة تصميم جديدة: ${group.order?.customers?.name ?? ""}`,
        `${group.lines.length} صنف — ${group.lines[0].article_text}`,
        `assign-design-${group.orderId}`
      );
    } else if (!infId && lineIds.length > 0) {
      for (const l of group.lines) {
        await upsertWorkflowTask(supabase, {
          order_id: group.orderId,
          order_line_id: l.id,
          type: "design",
          assignee_id: null,
          title: `تصميم: ${group.order?.customers?.name ?? ""} — ${l.article_text ?? ""}`,
          unassigned_reason: "تم إلغاء تعيين Infographe",
          priority: group.order?.priority ?? "normal",
          dedupe_key: `design:${l.id}`,
          preserveIfDone: true,
        });
      }
    }
    setRows((prev) => prev.map((x) => (x.order_id === group.orderId ? { ...x, ...patch } : x)));
    notifyToast(infId ? `تم تعيين المصمم: ${userMap.get(infId)?.name}` : "تم إلغاء تعيين المصمم");
  };

  const toggleOrderDesignApproved = async (group: (typeof groupedOrders)[number]) => {
    const nextState = group.designApproved ? "wip" : "approved";
    const lineIds = group.lines.map((l) => l.id);
    const { error } = await supabase.from("order_lines").update({ design_state: nextState }).in("id", lineIds);
    if (!error) {
      if (nextState === "approved") {
        await syncTasksOnDesignApproved(supabase, {
          orderId: group.orderId,
          customerName: group.order?.customers?.name ?? "",
          priority: group.order?.priority,
          lines: group.lines,
        });
      }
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
    await supabase
      .from("tasks")
      .update({
        assignee_id: clean,
        unassigned_reason: clean ? null : "في انتظار تعيين Vidéographe",
        updated_at: new Date().toISOString(),
      })
      .eq("dedupe_key", `photo:${group.orderId}`);
    setRows((prev) =>
      prev.map((x) =>
        x.order_id === group.orderId
          ? { ...x, photographer_id: clean, orders: { ...x.orders, photographer_id: clean } }
          : x
      )
    );
    notifyToast(clean ? `تم تعيين Vidéographe: ${userMap.get(clean)?.name}` : "تم إلغاء تعيين Vidéographe");
  };

  // تحديث الملاحظة الشاملة للزبون (orders.notes) بشكل مستقل عن ملاحظة كل منتج
  const updateOrderRemarque = async (group: (typeof groupedOrders)[number], text: string) => {
    const clean = text.trim() || null;
    const { error: oe } = await supabase.from("orders").update({ notes: clean }).eq("id", group.orderId);
    if (oe) {
      notifyToast(oe.message, "err");
      return;
    }
    setRows((prev) =>
      prev.map((x) =>
        x.order_id === group.orderId
          ? { ...x, orders: { ...x.orders, notes: clean } }
          : x
      )
    );
  };

  // تحديث ملاحظة منتج محدد (order_lines.remarque)
  const updateLineRemarque = async (lineId: string, text: string) => {
    const clean = text.trim() || null;
    await patchLine(lineId, { remarque: clean });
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

  const saveDefective = async (line: any, qty: number, reason: string, workerName = "") => {
    if (!canRecordDefective) {
      notifyToast("لا تملك صلاحية تسجيل المنتجات الفاسدة", "err");
      return false;
    }
    const cleanQty = Math.max(0, Number.isFinite(qty) ? qty : 0);
    const cleanWorker = workerName.trim() || null;
    const patch = {
      defective_qty: cleanQty,
      defective_reason: cleanQty > 0 ? (reason.trim() || null) : null,
      defective_worker_name: cleanQty > 0 ? cleanWorker : null,
      defective_by_account_id: cleanQty > 0 ? (me?.account?.id ?? null) : null,
      defective_at: cleanQty > 0 ? new Date().toISOString() : null,
    };
    const { error } = await supabase.from("order_lines").update(patch).eq("id", line.id);
    if (error) {
      notifyToast(error.message, "err");
      return false;
    }
    setRows((prev) => prev.map((x) => (x.id === line.id ? { ...x, ...patch } : x)));
    notifyToast(cleanQty > 0 ? `تم تسجيل ${fmtNum(cleanQty)} منتج فاسد ✓` : "تم تصفير كمية التالف ✓");
    return true;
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
    if (!canDeleteThisOrder(group.order)) {
      notifyToast("لا يمكنك حذف طلب أدخله مستخدم آخر", "err");
      return;
    }
    if (!confirm(`حذف طلب الزبون "${group.order?.customers?.name}" نهائياً؟ سيتم إرجاع أي مخزون محجوز أو مخصوم.`)) return;

    for (const line of group.lines) {
      if (line.etat !== "annule") {
        await syncStockForOrderLine(line, "annule");
      }
    }
    const lineIds = group.lines.map((l) => l.id);
    if (lineIds.length > 0) {
      await supabase.from("stock_moves").delete().in("order_line_id", lineIds);
    }
    const { error } = await supabase.from("orders").delete().eq("id", group.orderId);
    if (error) {
      notifyToast(error.message, "err");
      return;
    }
    setRows((prev) => prev.filter((x) => x.order_id !== group.orderId));
    loadMeta();
    notifyToast("تم حذف الطلب نهائياً ✓");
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


  return {
    // بيانات
    origin, infographes, serigraphes, photographers,
    me, channels, users, accountLabels, stockItems, separators, techOptions, envOptions, unifiedDestinations, bomCache,
    month, setMonth, rows, filtered, groupedOrders, stats, carriedCount, loading,
    limitShow, setLimitShow, pageSize, setPageSize, sortBy, setSortBy,
    // فلاتر
    search, setSearch, fChannel, setFChannel, fWorker, setFWorker, fTech, setFTech, fEtat, setFEtat,
    datePreset, setDatePreset, dateFrom, setDateFrom, dateTo, setDateTo, effectiveFrom, effectiveTo,
    onlyMine, setOnlyMine, onlyUrgent, setOnlyUrgent,
    myOpenOrderCount,
    // صلاحيات
    canViewPage, canCreate, canEdit, canEditOthers, canChangeEtat, canComplete,
    canDeleteOrArchive, canUpload, canRecordDefective, canExport, canOverrideStock, canModifyOrder, canChangeOrderEtat, canCompleteThisOrder, canDeleteThisOrder, canPickSerigraphe,
    // نوافذ ومودالات
    drawerOpen, setDrawerOpen, appendTarget, setAppendTarget, editOrderTarget, setEditOrderTarget, defectiveTarget, setDefectiveTarget, etatTarget, setEtatTarget,
    photoModal, setPhotoModal,
    // محررات سريعة
    editRemOrderId, setEditRemOrderId, editRemVal, setEditRemVal,
    editRemLineId, setEditRemLineId, editRemLineVal, setEditRemLineVal,
    editArtId, setEditArtId, editArtVal, setEditArtVal,
    editQtyId, setEditQtyId, editQtyVal, setEditQtyVal,
    // إجراءات
    loadMeta, loadRows, notifyToast, toast,
    requestEtatChange, updateLineEtat, completeWholeOrder, reopenOrder, updateOrderInfographe, toggleOrderDesignApproved,
    updateOrderPhotographer, updateOrderRemarque, updateLineRemarque, toggleOrderMontage, patchLine, saveDefective, toggleUrgent,
    archiveOrder, moveQueue, addSeparator, triggerPhotoUpload, handlePhotoFile, fileRef,
    exportCsv, pushToUsers, userMap,
    showSepInput, setShowSepInput, newSepText, setNewSepText,
  };
}

export type OrderSheetController = ReturnType<typeof useOrderSheet>;
