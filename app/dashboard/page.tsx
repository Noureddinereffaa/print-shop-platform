"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/me";
import AdminPanel from "@/components/AdminPanel";
import { getSheetMonths, monthBounds } from "@/lib/orderSheetHelpers";
import { useLiveAutoSync } from "@/lib/liveSync";
import { downloadSummaryCsvReport, openSummaryPrintReport } from "@/lib/dashboardReport";
import {
  fmtNum,
  loadStockWithBalances,
  monthLabel,
  SAC_FAMILIES,
  StockRow,
} from "@/lib/shop";

const MONTHS_DASH = [...getSheetMonths(), "all"];

export default function DashboardPage() {
  const [tab, setTab] = useState<"summary" | "stock" | "admin">("summary");
  const [month, setMonth] = useState<string>("all");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab");
      const m = sp.get("month");
      if (t === "stock" || t === "admin" || t === "summary") setTab(t);
      if (m) setMonth(m);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    sp.set("tab", tab);
    if (month) sp.set("month", month);
    const nextUrl = `${window.location.pathname}?${sp.toString()}`;
    window.history.replaceState(null, "", nextUrl);
  }, [tab, month]);
  const [me, setMe] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string>("");

  // بيانات الملخص
  const [lines, setLines] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [accountsList, setAccountsList] = useState<any[]>([]);
  const [channels, setChannels] = useState<any[]>([]);
  const [externalJobs, setExternalJobs] = useState<any[]>([]);
  const [photoQueue, setPhotoQueue] = useState<any[]>([]);

  // فلاتر الملخص الاحترافية
  const [dashSearch, setDashSearch] = useState("");
  const [datePreset, setDatePreset] = useState<"all" | "today" | "yesterday" | "this_week" | "last_7" | "last_30" | "custom">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [fChannel, setFChannel] = useState("");
  const [fTech, setFTech] = useState("");
  const [fEtat, setFEtat] = useState("");
  const [fAccount, setFAccount] = useState("");
  const [fOrigin, setFOrigin] = useState("");

  // بيانات المخزون
  const [stock, setStock] = useState<StockRow[]>([]);
  const [moves, setMoves] = useState<any[]>([]);
  const [stockSearch, setStockSearch] = useState("");
  const [stockFamily, setStockFamily] = useState("all");
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [moveFor, setMoveFor] = useState<StockRow | null>(null);
  const [moveDir, setMoveDir] = useState<"in" | "out" | "adjust_plus" | "adjust_minus">("in");
  const [moveQty, setMoveQty] = useState("");
  const [moveReason, setMoveReason] = useState("");
  const [newItemOpen, setNewItemOpen] = useState(false);
  const [newItem, setNewItem] = useState({ name: "", unit: "pcs", min_qty: "100", family: "Plastique", dimension: "", color: "" });
  const [editStockItem, setEditStockItem] = useState<StockRow | null>(null);
  const [moveFilter, setMoveFilter] = useState<"all" | "in" | "out" | "adjust">("all");

  // بيانات الإدارة والكتالوج
  const [products, setProducts] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const flash = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 3200);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const [u, us, ch, st, mv, ej, pq, pr, al, accRes] = await Promise.all([
      getMe(),
      supabase.from("users").select("*").order("name"),
      supabase.from("channels").select("*").order("name"),
      loadStockWithBalances(),
      supabase.from("stock_moves").select("*, stock_items(name, unit), users(name)").order("created_at", { ascending: false }).limit(250),
      supabase.from("external_jobs").select("*, order_lines(id, article_text, quantite, etat, orders(order_no, date, customers(name)))").is("return_date", null).order("sent_date", { ascending: false }).limit(30),
      supabase.from("order_lines").select("id, article_text, quantite, etat, origin, photographer_id, orders(date, customers(name)), assets(id)").eq("etat", "finie").not("photographer_id", "is", null).order("created_at", { ascending: false }).limit(60),
      supabase.from("products").select("id, name, category, default_technique, unit, attributes_json").order("name").limit(300),
      supabase.from("audit_log").select("*, users(name)").order("at", { ascending: false }).limit(30),
      fetch("/api/auth/accounts", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { accounts: [] })).catch(() => ({ accounts: [] })),
    ]);

    setMe(u);
    setUsers(us.data ?? []);
    setAccountsList(accRes?.accounts ?? []);
    setChannels(ch.data ?? []);
    setStock(st);
    setMoves(mv.data ?? []);
    setExternalJobs(ej.data ?? []);
    setPhotoQueue((pq.data ?? []).filter((x: any) => !x.assets || x.assets.length === 0));
    setProducts(pr.data ?? []);
    setAuditLogs(al.data ?? []);

    // تحميل جميع أسطر الشهر المحدد (أو الكل) بدون سقف الـ 1000 سجل
    const allLines: any[] = [];
    const pageSize = 1000;
    for (let from = 0; from < 15000; from += pageSize) {
      let q = supabase
        .from("order_lines")
        .select("id, order_id, product_id, article_text, details, qty_detail, quantite, defective_qty, defective_reason, defective_worker_name, etat_worker_name, etat_history, technique, attributes, etat, origin, infographe_id, serigraphe_id, photographer_id, orders!inner(id, order_no, date, due_date, notes, priority, archived, channel_id, created_by_account_id, customers(name), channels(name, color))")
        .eq("orders.archived", false)
        .range(from, from + pageSize - 1);
      if (month !== "all") {
        const { start, end } = monthBounds(month);
        q = q.gte("orders.date", start).lte("orders.date", end);
      }
      const { data: ls, error: lsErr } = await q;
      if (lsErr || !ls || ls.length === 0) break;
      allLines.push(...ls);
      if (ls.length < pageSize) break;
    }
    setLines(allLines);
    if (!silent) setLoading(false);
  }, [month]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    const onMe = () => getMe().then(setMe);
    window.addEventListener("me-changed", onMe);
    return () => window.removeEventListener("me-changed", onMe);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => loadAll(true), 250);
    };
    const ch = supabase
      .channel("dash-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_moves" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_items" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_lines" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "external_jobs" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "bom_lines" }, schedule)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [loadAll]);

  const handleAdminReload = useCallback(() => {
    loadAll(true);
  }, [loadAll]);

  useLiveAutoSync(() => {
    if (tab !== "admin") {
      loadAll(true);
    }
  }, 8000);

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

  const dashTechOptions = useMemo(() => {
    const s = new Set<string>();
    for (const l of lines) if (l.technique) s.add(l.technique);
    return Array.from(s).sort();
  }, [lines]);

  const filteredLines = useMemo(() => {
    const q = dashSearch.trim().toLowerCase();
    return lines.filter((l) => {
      if (fChannel && l.orders?.channel_id !== fChannel) return false;
      if (fTech && l.technique !== fTech) return false;
      if (fEtat && l.etat !== fEtat) return false;
      if (fOrigin && l.origin !== fOrigin) return false;
      if (fAccount && (l.orders?.created_by_account_id ?? "") !== fAccount) return false;
      if (effectiveFrom && (l.orders?.date ?? "") < effectiveFrom) return false;
      if (effectiveTo && (l.orders?.date ?? "") > effectiveTo) return false;
      if (q) {
        const hay = `${l.orders?.customers?.name ?? ""} ${l.article_text ?? ""} ${l.technique ?? ""} ${l.orders?.channels?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [lines, fChannel, fTech, fEtat, fOrigin, fAccount, effectiveFrom, effectiveTo, dashSearch]);

  const canSeeCosts = Boolean(me?.is_admin || me?.role === "manager" || me?.permissions?.see_costs);

  const stats = useMemo(() => {
    const orderIds = new Set<string>();
    const activeDates = new Set<string>();
    const prodCostMap = new Map<string, number>();
    for (const p of products) {
      const c = Number(p.attributes_json?.sous_traitant_cost ?? 0);
      if (c > 0) prodCostMap.set(p.id, c);
    }

    let totalQty = 0;
    let defectiveTotal = 0;
    let defectiveCount = 0;
    let activeNonCancelled = 0;
    let estimatedCostDzd = 0;
    let defectiveCostDzd = 0;
    let pricedLinesCount = 0;

    for (const l of filteredLines) {
      if (l.order_id) orderIds.add(l.order_id);
      if (l.orders?.date) activeDates.add(l.orders.date);
      const q = Number(l.quantite ?? 0);
      const dq = Number(l.defective_qty ?? 0);
      const unitCost = l.product_id ? prodCostMap.get(l.product_id) ?? 0 : 0;

      if (l.etat !== "annule") {
        totalQty += q;
        activeNonCancelled++;
        if (unitCost > 0) {
          estimatedCostDzd += q * unitCost;
          pricedLinesCount++;
        }
      }
      if (dq > 0) {
        defectiveTotal += dq;
        defectiveCount++;
        if (unitCost > 0) defectiveCostDzd += dq * unitCost;
      }
    }
    const finie = filteredLines.filter((l) => l.etat === "finie").length;
    const completionPct = activeNonCancelled > 0 ? Math.round((finie / activeNonCancelled) * 100) : 0;
    const defectivePct = totalQty > 0 ? Number(((defectiveTotal / totalQty) * 100).toFixed(1)) : 0;
    const qualityPct = totalQty > 0 ? Number(Math.max(0, 100 - defectivePct).toFixed(1)) : 100;
    const goodQty = Math.max(0, totalQty - defectiveTotal);
    const activeDays = activeDates.size;
    const avgOrdersPerDay = activeDays > 0 ? Number((orderIds.size / activeDays).toFixed(1)) : 0;
    const avgQtyPerOrder = orderIds.size > 0 ? Math.round(totalQty / orderIds.size) : 0;

    return {
      ordersCount: orderIds.size,
      linesCount: filteredLines.length,
      totalQty,
      goodQty,
      completionPct,
      qualityPct,
      defectivePct,
      avgQtyPerOrder,
      avgOrdersPerDay,
      activeDays,
      estimatedCostDzd: Math.round(estimatedCostDzd),
      defectiveCostDzd: Math.round(defectiveCostDzd),
      pricedLinesCount,
      attente: filteredLines.filter((l) => l.etat === "en_attente").length,
      imprime: filteredLines.filter((l) => l.etat === "imprime").length,
      cours: filteredLines.filter((l) => l.etat === "en_cours").length,
      urgent: filteredLines.filter((l) => l.orders?.priority === "urgent" && !["finie", "annule"].includes(l.etat)).length,
      finie,
      annule: filteredLines.filter((l) => l.etat === "annule").length,
      defectiveTotal,
      defectiveCount,
    };
  }, [filteredLines, products]);

  const defectiveList = useMemo(
    () =>
      filteredLines
        .filter((l) => Number(l.defective_qty ?? 0) > 0)
        .sort((a, b) => Number(b.defective_qty ?? 0) - Number(a.defective_qty ?? 0))
        .slice(0, 15),
    [filteredLines]
  );

  const commercialStats = useMemo(() => {
    const accMap = new Map(accountsList.map((a) => [a.id, a.label]));
    const byAcc = new Map<string, { label: string; orders: Set<string>; lines: number; qty: number; finie: number; open: number; defective: number }>();
    for (const l of filteredLines) {
      const aid = l.orders?.created_by_account_id || "__legacy__";
      const label = aid === "__legacy__" ? "حساب سابق / النظام" : (accMap.get(aid) ?? "حساب آخر");
      const cur = byAcc.get(aid) ?? { label, orders: new Set<string>(), lines: 0, qty: 0, finie: 0, open: 0, defective: 0 };
      if (l.order_id) cur.orders.add(l.order_id);
      cur.lines++;
      if (l.etat !== "annule") cur.qty += Number(l.quantite ?? 0);
      if (l.etat === "finie") cur.finie++;
      else if (l.etat !== "annule") cur.open++;
      cur.defective += Number(l.defective_qty ?? 0);
      byAcc.set(aid, cur);
    }
    return Array.from(byAcc.values())
      .map((x) => {
        const active = x.finie + x.open;
        return {
          ...x,
          ordersCount: x.orders.size,
          completionPct: active > 0 ? Math.round((x.finie / active) * 100) : 0,
        };
      })
      .sort((a, b) => b.ordersCount - a.ordersCount);
  }, [filteredLines, accountsList]);

  const workerStats = useMemo(() => {
    const uMap = new Map(users.map((u) => [u.id, u]));
    const byName = new Map<string, { name: string; role: string; total: number; finie: number; open: number; stageTransitions: number }>();
    const ensure = (name: string, role: string) => {
      const cur = byName.get(name) ?? { name, role, total: 0, finie: 0, open: 0, stageTransitions: 0 };
      byName.set(name, cur);
      return cur;
    };
    for (const l of filteredLines) {
      for (const uid of [l.infographe_id, l.serigraphe_id, l.photographer_id]) {
        if (!uid) continue;
        const u = uMap.get(uid);
        if (!u) continue;
        const cur = ensure(u.name, u.role);
        cur.total++;
        if (l.etat === "finie") cur.finie++;
        else if (l.etat !== "annule") cur.open++;
      }
      if (Array.isArray(l.etat_history)) {
        for (const h of l.etat_history) {
          if (!h?.worker) continue;
          const names = String(h.worker)
            .split(/\s*\+\s*|\s*[,،]\s*/)
            .map((s) => s.trim())
            .filter(Boolean);
          for (const wName of names) {
            const u = users.find((x) => x.name === wName);
            const cur = ensure(wName, u?.role ?? "عامل");
            cur.stageTransitions++;
          }
        }
      }
    }
    return Array.from(byName.values())
      .map((w) => {
        const active = w.finie + w.open;
        return { ...w, completionPct: active > 0 ? Math.round((w.finie / active) * 100) : 0 };
      })
      .sort((a, b) => b.stageTransitions + b.total - (a.stageTransitions + a.total));
  }, [filteredLines, users]);

  const dailyChart = useMemo(() => {
    const m = new Map<string, { orders: Set<string>; qty: number }>();
    for (const l of filteredLines) {
      const d = l.orders?.date;
      if (!d || l.etat === "annule") continue;
      const cur = m.get(d) ?? { orders: new Set<string>(), qty: 0 };
      if (l.order_id) cur.orders.add(l.order_id);
      cur.qty += Number(l.quantite ?? 0);
      m.set(d, cur);
    }
    return Array.from(m.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-20)
      .map(([date, v]) => ({ date: date.slice(5), الطلبات: v.orders.size, القطع: v.qty }));
  }, [filteredLines]);

  const channelChart = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of filteredLines) {
      if (l.etat === "annule") continue;
      const n = l.orders?.channels?.name ?? "أخرى";
      m.set(n, (m.get(n) ?? 0) + Number(l.quantite ?? 0));
    }
    return Array.from(m.entries())
      .map(([name, الكمية]) => ({ name, الكمية }))
      .sort((a, b) => b.الكمية - a.الكمية)
      .slice(0, 8);
  }, [filteredLines]);

  const techChart = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of filteredLines) {
      if (l.etat === "annule") continue;
      const t = l.technique || "Impression";
      m.set(t, (m.get(t) ?? 0) + 1);
    }
    return Array.from(m.entries())
      .map(([name, الطلبات]) => ({ name, الطلبات }))
      .sort((a, b) => b.الطلبات - a.الطلبات)
      .slice(0, 8);
  }, [filteredLines]);

  const workerLoad = useMemo(() => {
    const open = filteredLines.filter((l) => l.etat === "en_attente" || l.etat === "imprime" || l.etat === "en_cours");
    const uMap = new Map(users.map((u) => [u.id, u]));
    const countMap = new Map<string, { name: string; role: string; count: number }>();
    for (const l of open) {
      for (const uid of [l.infographe_id, l.serigraphe_id]) {
        if (!uid) continue;
        const u = uMap.get(uid);
        if (!u) continue;
        const cur = countMap.get(uid) ?? { name: u.name, role: u.role, count: 0 };
        cur.count++;
        countMap.set(uid, cur);
      }
    }
    return Array.from(countMap.values()).sort((a, b) => b.count - a.count);
  }, [filteredLines, users]);

  const movesInPeriod = useMemo(() => {
    return moves.filter((m) => {
      const d = String(m.created_at ?? "").slice(0, 10);
      if (effectiveFrom && d < effectiveFrom) return false;
      if (effectiveTo && d > effectiveTo) return false;
      if (!effectiveFrom && !effectiveTo && month !== "all") {
        const { start, end } = monthBounds(month);
        if (d < start || d > end) return false;
      }
      return true;
    });
  }, [moves, effectiveFrom, effectiveTo, month]);

  const stockPeriodStats = useMemo(() => {
    let inTotal = 0;
    let outTotal = 0;
    let adjustPlus = 0;
    let adjustMinus = 0;
    for (const m of movesInPeriod) {
      const q = Number(m.qty ?? 0);
      if (m.direction === "in") inTotal += q;
      else if (m.direction === "out") outTotal += q;
      else if (m.direction === "adjust") {
        if (String(m.reason ?? "").startsWith("ADJUST_MINUS")) adjustMinus += q;
        else if (!String(m.reason ?? "").startsWith("RESERVE")) adjustPlus += q;
      }
    }
    const netChange = inTotal + adjustPlus - outTotal - adjustMinus;
    return { inTotal, outTotal, adjustPlus, adjustMinus, netChange, movesCount: movesInPeriod.length };
  }, [movesInPeriod]);

  const reportPayload = useMemo(() => {
    const periodLabel =
      effectiveFrom || effectiveTo
        ? `${effectiveFrom || "البداية"} ← ${effectiveTo || "اليوم"}`
        : monthLabel(month);
    return {
      periodLabel,
      generatedBy: me?.account?.label ?? me?.name ?? "المدير",
      canSeeCosts,
      stats,
      stockPeriodStats,
      commercialStats,
      workerStats,
      dailyChart,
      channelChart,
      techChart,
      workerLoad,
      defectiveList,
      movesInPeriod,
      stock,
      filteredLines,
      users,
      accountsList,
      effectiveFrom,
      effectiveTo,
    };
  }, [
    effectiveFrom, effectiveTo, month, me, canSeeCosts, stats, stockPeriodStats, commercialStats,
    workerStats, dailyChart, channelChart, techChart, workerLoad, defectiveList, movesInPeriod,
    stock, filteredLines, users, accountsList,
  ]);

  const stockBomSummary = useMemo(() => {
    const totalOnHand = stock.reduce((a, s) => a + Number(s.on_hand ?? 0), 0);
    const totalReserved = stock.reduce((a, s) => a + Number(s.reserved ?? 0), 0);
    const deductedLines = filteredLines.filter((l) => Boolean(l.attributes?.stock_deducted)).length;
    const finishedCount = filteredLines.filter((l) => l.etat === "finie").length;

    const consumedByItem = new Map<string, number>();
    let totalConsumed = 0;
    for (const m of moves) {
      if (m.direction === "out" && m.order_line_id) {
        const q = Number(m.qty ?? 0);
        totalConsumed += q;
        consumedByItem.set(m.item_id, (consumedByItem.get(m.item_id) ?? 0) + q);
      }
    }

    const topItems = stock
      .map((s) => ({ ...s, consumed: consumedByItem.get(s.id) ?? 0 }))
      .filter((s) => s.consumed > 0 || s.reserved > 0 || s.available <= s.min_qty)
      .sort((a, b) => b.consumed - a.consumed || b.reserved - a.reserved || a.available - b.available)
      .slice(0, 12);

    return { totalOnHand, totalReserved, deductedLines, finishedCount, totalConsumed, topItems };
  }, [stock, moves, filteredLines]);

  const lowStock = useMemo(() => stock.filter((s) => s.available <= s.min_qty), [stock]);
  const warnStock = useMemo(() => stock.filter((s) => s.available > s.min_qty && s.available <= s.min_qty * 1.5), [stock]);
  const okStockCount = Math.max(0, stock.length - lowStock.length - warnStock.length);

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return stock.filter((s) => {
      if (onlyLowStock && s.available > s.min_qty) return false;
      const fam = s.attributes?.family ?? "أخرى";
      if (stockFamily !== "all" && fam !== stockFamily) return false;
      if (q && !`${s.name} ${fam} ${s.attributes?.dimension ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stock, stockSearch, stockFamily, onlyLowStock]);

  const submitMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveFor) return;
    const n = Number(moveQty);
    if (!n || n <= 0) return;

    const direction = moveDir === "adjust_plus" || moveDir === "adjust_minus" ? "adjust" : moveDir;
    const prefix = moveDir === "adjust_minus" ? "ADJUST_MINUS: " : moveDir === "adjust_plus" ? "ADJUST_PLUS: " : "";
    const reason = `${prefix}${moveReason.trim() || (direction === "in" ? "توريد مخزون" : direction === "out" ? "صرف مخزون" : "تسوية جرد")}`;

    const { error } = await supabase.from("stock_moves").insert({
      item_id: moveFor.id,
      direction,
      qty: n,
      reason,
      user_id: me?.id ?? null,
    });
    if (error) {
      flash("خطأ: " + error.message);
      return;
    }
    setMoveFor(null);
    setMoveQty("");
    setMoveReason("");
    flash("تم تسجيل حركة المخزون ✓");
    loadAll();
  };

  const createStockItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.name.trim()) return;
    const { error } = await supabase.from("stock_items").insert({
      name: newItem.name.trim(),
      unit: newItem.unit,
      min_qty: Number(newItem.min_qty) || 0,
      attributes: {
        type: SAC_FAMILIES.includes(newItem.family) ? "sac" : "consommable",
        family: newItem.family,
        dimension: newItem.dimension || undefined,
        color: newItem.color || undefined,
      },
    });
    if (error) {
      flash("خطأ: " + error.message);
      return;
    }
    setNewItemOpen(false);
    setNewItem({ name: "", unit: "pcs", min_qty: "100", family: "Plastique", dimension: "", color: "" });
    flash("تمت إضافة الصنف ✓");
    loadAll();
  };

  const canSummary = !me?.permissions || Boolean(me.permissions.view_dashboard_summary);
  const canStock = !me?.permissions || Boolean(me.permissions.view_dashboard_stock);
  const canAdmin = !me?.permissions || Boolean(me.permissions.view_admin);
  const canManageStock = !me?.permissions || Boolean(me.permissions.manage_stock);

  useEffect(() => {
    if (!me?.permissions) return;
    if (tab === "summary" && !canSummary) {
      if (canStock) setTab("stock");
      else if (canAdmin) setTab("admin");
    } else if (tab === "stock" && !canStock) {
      if (canSummary) setTab("summary");
      else if (canAdmin) setTab("admin");
    } else if (tab === "admin" && !canAdmin) {
      if (canSummary) setTab("summary");
      else if (canStock) setTab("stock");
    }
  }, [me?.permissions, tab, canSummary, canStock, canAdmin]);

  return (
    <main className="mx-auto max-w-[1440px] px-3 py-4 sm:px-5">
      {toast && (
        <div className="fixed bottom-20 left-4 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-lg sm:bottom-5">
          {toast}
        </div>
      )}

      {!canSummary && !canStock && !canAdmin ? (
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm font-bold text-rose-800">
          لا تملك صلاحية عرض لوحة الملخص والمخزون والإدارة. تواصل مع الأدمن.
        </div>
      ) : (
        <>
      {/* رأس الصفحة والتبويبات الثلاثة */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">صفحة 3 — الملخص والمخزون والإدارة</h1>
          <p className="text-xs text-slate-500">مراقبة الأداء والإنتاج، أرصدة الأكياس والمواد ({stock.length} صنف)، وإعدادات المنصة</p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          {[
            ...(canSummary ? [{ id: "summary", label: "📊 الملخص والتشغيل" }] : []),
            ...(canStock ? [{ id: "stock", label: `📦 المخزون (${stock.length})` }] : []),
            ...(canAdmin ? [{ id: "admin", label: "⚙ الإدارة والكتالوج" }] : []),
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={
                "rounded-lg px-3 py-1.5 text-xs font-bold transition " +
                (tab === t.id ? "bg-rose-600 text-white" : "text-slate-600 hover:bg-slate-100")
              }
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* ================= TAB 1: SUMMARY ================= */}
      {tab === "summary" && (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {MONTHS_DASH.map((m) => (
              <button
                key={m}
                onClick={() => setMonth(m)}
                className={
                  "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
                  (month === m ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
                }
              >
                {monthLabel(m)}
              </button>
            ))}
          </div>

          {/* شريط الفلترة الاحترافي للملخص */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <input
                  value={dashSearch}
                  onChange={(e) => setDashSearch(e.target.value)}
                  placeholder="🔍 بحث في الملخص: زبون، منتج، قناة، تقنية..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-7 text-xs outline-none focus:border-rose-400 focus:bg-white"
                />
                {dashSearch && (
                  <button
                    type="button"
                    onClick={() => setDashSearch("")}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 hover:text-slate-700"
                  >
                    ✕
                  </button>
                )}
              </div>
              <select
                value={datePreset}
                onChange={(e) => {
                  const v = e.target.value as any;
                  setDatePreset(v);
                  if (v !== "all" && month !== "all") setMonth("all");
                }}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                <option value="all">📅 كل التواريخ</option>
                <option value="today">اليوم</option>
                <option value="yesterday">أمس</option>
                <option value="this_week">هذا الأسبوع</option>
                <option value="last_7">آخر 7 أيام</option>
                <option value="last_30">آخر 30 يوماً</option>
                <option value="custom">فترة مخصصة (من / إلى)</option>
              </select>
              <select value={fChannel} onChange={(e) => setFChannel(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium">
                <option value="">كل القنوات</option>
                {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={fTech} onChange={(e) => setFTech(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium">
                <option value="">كل الوجهات</option>
                {dashTechOptions.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <select value={fOrigin} onChange={(e) => setFOrigin(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium">
                <option value="">كل الأقسام</option>
                <option value="impression">Impression</option>
                <option value="serigraphie">Sérigraphie</option>
              </select>
              <select value={fAccount} onChange={(e) => setFAccount(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium">
                <option value="">كل الحسابات</option>
                {accountsList.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
              <select value={fEtat} onChange={(e) => setFEtat(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium">
                <option value="">كل الحالات</option>
                <option value="en_attente">En attente</option>
                <option value="imprime">Imprimé</option>
                <option value="en_cours">En cours</option>
                <option value="finie">Finie</option>
                <option value="annule">Annulé</option>
              </select>
              <button
                type="button"
                onClick={() => loadAll(true)}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                title="تحديث البيانات"
              >
                ↻
              </button>
              <button
                type="button"
                onClick={() => downloadSummaryCsvReport(reportPayload)}
                className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
                title="تحميل ملف Excel/CSV شامل للفترة المحددة"
              >
                ⬇ تحميل تقرير Excel
              </button>
              <button
                type="button"
                onClick={() => openSummaryPrintReport(reportPayload)}
                className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-slate-800"
                title="فتح تقرير منسق للطباعة أو الحفظ بصيغة PDF"
              >
                🖨 تقرير PDF
              </button>
              {(dashSearch || datePreset !== "all" || fChannel || fTech || fEtat || fOrigin || fAccount) && (
                <button
                  type="button"
                  onClick={() => {
                    setDashSearch(""); setDatePreset("all"); setDateFrom(""); setDateTo("");
                    setFChannel(""); setFTech(""); setFEtat(""); setFOrigin(""); setFAccount("");
                  }}
                  className="rounded-xl bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100"
                >
                  مسح ✕
                </button>
              )}
            </div>

            {(datePreset === "custom" || effectiveFrom || effectiveTo) && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-1.5 text-[11px]">
                <span className="font-bold text-indigo-800">📅 النطاق الزمني:</span>
                {datePreset === "custom" ? (
                  <>
                    <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold" />
                    <span className="text-slate-400">←</span>
                    <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold" />
                  </>
                ) : (
                  <span className="font-mono font-bold text-indigo-900">{effectiveFrom} ← {effectiveTo}</span>
                )}
              </div>
            )}
          </div>

          {/* المؤشرات التنفيذية والحسابات الشاملة للمدير */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-slate-900 p-3.5 text-white shadow-sm">
              <div className="text-2xl font-black tabular-nums">{loading ? "…" : fmtNum(stats.ordersCount)}</div>
              <div className="mt-0.5 text-xs font-bold text-slate-300">إجمالي الطلبات (الزبائن)</div>
              <div className="mt-1 text-[10px] text-slate-400">معدل {stats.avgOrdersPerDay} طلب/يوم ({stats.activeDays} أيام)</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <div className="text-2xl font-black tabular-nums text-slate-900">{loading ? "…" : fmtNum(stats.linesCount)}</div>
              <div className="mt-0.5 text-xs font-bold text-slate-500">إجمالي الأصناف</div>
              <div className="mt-1 text-[10px] text-slate-400">متوسط {fmtNum(stats.avgQtyPerOrder)} قطعة/طلب</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <div className="text-2xl font-black tabular-nums text-slate-900">{loading ? "…" : fmtNum(stats.totalQty)}</div>
              <div className="mt-0.5 text-xs font-bold text-slate-500">إجمالي القطع المطلوبة</div>
              <div className="mt-1 text-[10px] font-semibold text-emerald-700">سليمة: {fmtNum(stats.goodQty)}</div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 shadow-sm">
              <div className="text-2xl font-black tabular-nums text-emerald-800">{loading ? "…" : `${stats.completionPct}%`}</div>
              <div className="mt-0.5 text-xs font-bold text-emerald-700">نسبة الإنجاز (Finie)</div>
              <div className="mt-1 text-[10px] text-emerald-700">{fmtNum(stats.finie)} صنف منتهي</div>
            </div>
            <div className="rounded-2xl border border-orange-200 bg-orange-50 p-3.5 shadow-sm">
              <div className="text-2xl font-black tabular-nums text-orange-800">{loading ? "…" : `${stats.qualityPct}%`}</div>
              <div className="mt-0.5 text-xs font-bold text-orange-700">معدل الجودة</div>
              <div className="mt-1 text-[10px] text-orange-700">التالف: {fmtNum(stats.defectiveTotal)} ({stats.defectivePct}%)</div>
            </div>
            {canSeeCosts ? (
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3.5 shadow-sm">
                <div className="text-xl font-black tabular-nums text-indigo-900">{loading ? "…" : `${fmtNum(stats.estimatedCostDzd)} دج`}</div>
                <div className="mt-0.5 text-xs font-bold text-indigo-800">التكلفة التقديرية</div>
                <div className="mt-1 text-[10px] text-indigo-700">
                  {stats.pricedLinesCount} صنف مسعّر • خسارة تالف: {fmtNum(stats.defectiveCostDzd)} دج
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <div className="text-2xl font-black tabular-nums text-slate-900">{loading ? "…" : fmtNum(stockPeriodStats.movesCount)}</div>
                <div className="mt-0.5 text-xs font-bold text-slate-500">حركات المخزون بالفترة</div>
                <div className="mt-1 text-[10px] text-slate-400">صرف: {fmtNum(stockPeriodStats.outTotal)}</div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
            {[
              { l: "En attente", v: stats.attente, c: "bg-white border-slate-200 text-slate-800" },
              { l: "Imprimé", v: stats.imprime, c: "bg-indigo-50 border-indigo-200 text-indigo-800" },
              { l: "En cours", v: stats.cours, c: "bg-amber-50 border-amber-200 text-amber-800" },
              { l: "عاجل / متأخر", v: stats.urgent, c: "bg-red-50 border-red-200 text-red-700" },
              { l: "Finie", v: stats.finie, c: "bg-emerald-50 border-emerald-200 text-emerald-800" },
              { l: "Annulé", v: stats.annule, c: "bg-rose-50 border-rose-200 text-rose-700" },
              { l: `منتجات فاسدة (${stats.defectiveCount})`, v: stats.defectiveTotal, c: "bg-orange-50 border-orange-200 text-orange-800" },
            ].map((k) => (
              <div key={k.l} className={`rounded-2xl border p-3.5 shadow-sm ${k.c}`}>
                <div className="text-2xl font-black tabular-nums">{loading ? "…" : fmtNum(k.v)}</div>
                <div className="mt-0.5 text-xs font-bold opacity-80">{k.l}</div>
              </div>
            ))}
          </div>

          {/* ربط الملخص بالمخزون ووصفات الاستهلاك BOM */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-extrabold text-slate-900">📦 ترابط المخزون واستهلاك الوصفات (BOM)</div>
                <div className="text-[11px] text-slate-500">
                  متابعة المخزون المتاح، الكميات المحجوزة للطلبات المفتوحة، وما تم خصمه فعلياً عند الإنتاج والإنهاء
                </div>
              </div>
              {canStock && (
                <button
                  type="button"
                  onClick={() => setTab("stock")}
                  className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  فتح صفحة المخزون كاملة ←
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="text-lg font-black tabular-nums text-slate-900">{fmtNum(stock.length)} صنف</div>
                <div className="text-[11px] font-bold text-slate-500">المتاح الفعلي: {fmtNum(stockBomSummary.totalOnHand)}</div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                <div className="text-lg font-black tabular-nums text-amber-800">{fmtNum(stockBomSummary.totalReserved)}</div>
                <div className="text-[11px] font-bold text-amber-700">محجوز حالياً للطلبات المفتوحة</div>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
                <div className="text-lg font-black tabular-nums text-indigo-800">{fmtNum(stockBomSummary.totalConsumed)}</div>
                <div className="text-[11px] font-bold text-indigo-700">مخصوم فعلياً للإنتاج (BOM/أكياس)</div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                <div className="text-lg font-black tabular-nums text-emerald-800">
                  {fmtNum(stockBomSummary.deductedLines)} / {fmtNum(stockBomSummary.finishedCount)}
                </div>
                <div className="text-[11px] font-bold text-emerald-700">أصناف مخصومة من المخزون</div>
              </div>
            </div>

            {stockBomSummary.topItems.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-900 text-[11px] text-white">
                      <th className="px-3 py-2">الخامة / الكيس</th>
                      <th className="px-3 py-2">المتاح</th>
                      <th className="px-3 py-2">المحجوز</th>
                      <th className="px-3 py-2">الصافي</th>
                      <th className="px-3 py-2">المخصوم للإنتاج</th>
                      <th className="px-3 py-2">الحالة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stockBomSummary.topItems.map((s) => {
                      const isLow = s.available <= s.min_qty;
                      return (
                        <tr key={s.id} className={isLow ? "bg-red-50/50" : ""}>
                          <td className="px-3 py-1.5 font-bold text-slate-800">{s.name}</td>
                          <td className="px-3 py-1.5 font-mono">{fmtNum(s.on_hand)} {s.unit}</td>
                          <td className="px-3 py-1.5 font-mono text-amber-700">{fmtNum(s.reserved)}</td>
                          <td className="px-3 py-1.5 font-mono font-bold text-slate-900">{fmtNum(s.available)}</td>
                          <td className="px-3 py-1.5 font-mono font-bold text-indigo-700">{fmtNum(s.consumed)}</td>
                          <td className="px-3 py-1.5">
                            <span className={"rounded-full px-2 py-0.5 text-[10px] font-bold " + (isLow ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700")}>
                              {isLow ? "نقص تحت الحد" : "متوفر"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 text-sm font-extrabold text-slate-800">الكميات حسب القناة ({monthLabel(month)})</div>
              <div dir="ltr">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={channelChart} margin={{ top: 8, right: 12, left: 16, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis width={58} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="الكمية" fill="#e11d48" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 text-sm font-extrabold text-slate-800">عدد الطلبات حسب التقنية ({monthLabel(month)})</div>
              <div dir="ltr">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={techChart} margin={{ top: 8, right: 12, left: 12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis width={48} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="الطلبات" fill="#0f172a" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* النشاط اليومي */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 text-sm font-extrabold text-slate-800">📈 النشاط اليومي (عدد الطلبات خلال الفترة)</div>
              {dailyChart.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-400">لا توجد بيانات يومية في هذه الفترة</div>
              ) : (
                <div dir="ltr">
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={dailyChart} margin={{ top: 8, right: 12, left: 12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis width={40} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="الطلبات" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* أداء الطاقم وتغييرات المراحل */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-sm font-extrabold text-slate-800">👷 أداء الطاقم وتغييرات Etat ({workerStats.length})</span>
                <span className="text-[11px] font-semibold text-slate-400">مرتب حسب النشاط الفعلي</span>
              </div>
              <div className="max-h-56 space-y-1.5 overflow-y-auto">
                {workerStats.length === 0 && <div className="text-xs text-slate-400">لا توجد بيانات طاقم في هذه الفترة</div>}
                {workerStats.map((w) => (
                  <div key={w.name} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <span className="font-extrabold text-slate-800">{w.name}</span>
                      <span className="mr-1.5 text-[10px] text-slate-400">({w.role})</span>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-bold">
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-indigo-800">تغييرات Etat: {w.stageTransitions}</span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">منتهي: {w.finie} ({w.completionPct}%)</span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">مفتوح: {w.open}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* ضغط العمل على الفريق */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 text-sm font-extrabold text-slate-800">ضغط العمل الحالي للفريق</div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {workerLoad.length === 0 && <div className="text-xs text-slate-400">لا توجد مهام مفتوحة مسندة</div>}
                {workerLoad.map((w) => (
                  <div key={w.name} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-800">{w.name}</span>
                      <span className="mr-1.5 text-[10px] text-slate-400">({w.role})</span>
                    </div>
                    <span className="rounded-lg bg-slate-900 px-2 py-0.5 font-bold text-white">{w.count} طلب</span>
                  </div>
                ))}
              </div>
            </div>

            {/* سجل المنتجات الفاسدة / التالف */}
            <div className="rounded-2xl border border-orange-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-sm font-extrabold text-slate-800">⚠ المنتجات الفاسدة / التالف ({stats.defectiveCount})</span>
                <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-extrabold text-orange-800">
                  الإجمالي: {fmtNum(stats.defectiveTotal)} قطعة
                </span>
              </div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {defectiveList.length === 0 && <div className="text-xs text-slate-400">لا توجد منتجات فاسدة مسجلة في هذه الفترة</div>}
                {defectiveList.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 rounded-xl border border-orange-100 bg-orange-50/50 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-800">{d.orders?.customers?.name} — {d.article_text}</div>
                      {(d.defective_reason || d.defective_worker_name) && (
                        <div className="truncate text-[11px] text-orange-800">
                          {d.defective_reason ?? ""}
                          {d.defective_worker_name ? `${d.defective_reason ? " • " : ""}👤 ${d.defective_worker_name}` : ""}
                        </div>
                      )}
                    </div>
                    <span className="shrink-0 rounded-lg bg-rose-600 px-2 py-0.5 font-mono text-[11px] font-extrabold text-white">
                      {fmtNum(d.defective_qty)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* طلبات منتهية بانتظار التصوير */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 text-sm font-extrabold text-slate-800">📷 منتهية بانتظار Video/Photo ({photoQueue.length})</div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {photoQueue.length === 0 && <div className="text-xs text-slate-400">لا توجد طلبات بانتظار التصوير</div>}
                {photoQueue.slice(0, 15).map((q) => (
                  <div key={q.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <div className="font-bold text-slate-800">{q.orders?.customers?.name}</div>
                    <div className="text-[11px] text-slate-500">{q.article_text} × {fmtNum(q.quantite)}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* متابعة الأعمال الخارجية Envoyer pour */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 text-sm font-extrabold text-slate-800">🚚 أعمال خارجية (Envoyer pour) ({externalJobs.length})</div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {externalJobs.length === 0 && <div className="text-xs text-slate-400">لا أعمال خارجية مفتوحة</div>}
                {externalJobs.slice(0, 15).map((j) => (
                  <div key={j.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-800">{j.order_lines?.orders?.customers?.name} — {j.destination}</div>
                      <div className="truncate text-[11px] text-slate-500">{j.order_lines?.article_text}</div>
                    </div>
                    <button
                      onClick={async () => {
                        await supabase.from("external_jobs").update({ return_date: new Date().toISOString().slice(0, 10) }).eq("id", j.id);
                        flash("تم تسجيل الاسترجاع ✓");
                        loadAll();
                      }}
                      className="shrink-0 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white"
                    >
                      تم الاستلام
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* أداء الحسابات / الكومرسيال */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 text-sm font-extrabold text-slate-800">👤 نشاط الحسابات والكومرسيال</div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {commercialStats.length === 0 && <div className="text-xs text-slate-400">لا توجد بيانات مطابقة</div>}
                {commercialStats.map((c) => (
                  <div key={c.label} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <div className="font-extrabold text-slate-800">{c.label}</div>
                      <div className="text-[10px] text-slate-500">
                        {fmtNum(c.ordersCount)} طلب • {fmtNum(c.lines)} صنف • {fmtNum(c.qty)} قطعة
                      </div>
                    </div>
                    <div className="flex items-center gap-1 text-[10px] font-bold">
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">مفتوح: {c.open}</span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">منتهي: {c.finie}</span>
                      {c.defective > 0 && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-700">فاسد: {fmtNum(c.defective)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* سجل رقابة المدير (آخر التعديلات والحركات) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 text-sm font-extrabold text-slate-800">🛡 آخر التعديلات والرقابة ({auditLogs.length})</div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
                {auditLogs.length === 0 && <div className="text-xs text-slate-400">لا توجد حركات مسجلة</div>}
                {auditLogs.slice(0, 15).map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-800">
                        {a.users?.name ?? "النظام"} • <span className="font-mono text-rose-700">{a.action}</span> ({a.table_name})
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">
                      {new Date(a.at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: STOCK ================= */}
      {tab === "stock" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
              <div className="text-2xl font-black tabular-nums text-slate-900">{fmtNum(stock.length)}</div>
              <div className="mt-0.5 text-xs font-bold text-slate-500">إجمالي أصناف المخزون</div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 shadow-sm">
              <div className="text-2xl font-black tabular-nums text-emerald-800">{fmtNum(okStockCount)}</div>
              <div className="mt-0.5 text-xs font-bold text-emerald-700">متوفر بشكل جيد</div>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 shadow-sm">
              <div className="text-2xl font-black tabular-nums text-amber-800">{fmtNum(warnStock.length)}</div>
              <div className="mt-0.5 text-xs font-bold text-amber-700">قريب من الحد الأدنى</div>
            </div>
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 shadow-sm">
              <div className="text-2xl font-black tabular-nums text-red-700">{fmtNum(lowStock.length)}</div>
              <div className="mt-0.5 text-xs font-bold text-red-700">تحت الحد الأدنى (نواقص)</div>
            </div>
          </div>

          {lowStock.length > 0 && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
              <div className="mb-1 font-extrabold">⚠ تنبيه نقص المخزون ({lowStock.length} صنف تحت الحد الأدنى) — قائمة الشراء المقترحة:</div>
              <div className="flex flex-wrap gap-1.5">
                {lowStock.slice(0, 16).map((s) => (
                  <span key={s.id} className="rounded-lg bg-white px-2 py-1 font-semibold shadow-sm">
                    {s.name}: اطلب {fmtNum(Math.max(s.min_qty * 2 - s.available, s.min_qty))} {s.unit}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[240px]">
                <input
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="🔍 بحث في المخزون (مقاس 30*40، Kraft، حبر...)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-7 text-xs outline-none focus:border-rose-400 focus:bg-white"
                />
                {stockSearch && (
                  <button
                    type="button"
                    onClick={() => setStockSearch("")}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 hover:text-slate-700"
                  >
                    ✕
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOnlyLowStock((v) => !v)}
                className={
                  "rounded-xl border px-3 py-1.5 text-xs font-bold transition " +
                  (onlyLowStock
                    ? "border-red-600 bg-red-600 text-white"
                    : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100")
                }
              >
                ⚠ النواقص فقط ({lowStock.length})
              </button>
              <div className="flex flex-wrap gap-1">
                {["all", ...SAC_FAMILIES, "encre", "papier", "media", "support", "consommable", "outil"].map((fam) => {
                  const labels: Record<string, string> = {
                    all: "الكل",
                    encre: "أحبار",
                    papier: "ورق وظروف",
                    media: "أفلام/رولات",
                    support: "دعامات وهياكل",
                    consommable: "مواد مستهلكة",
                    outil: "أدوات الورشة",
                  };
                  return (
                    <button
                      key={fam}
                      onClick={() => setStockFamily(fam)}
                      className={
                        "rounded-lg px-2.5 py-1 text-[11px] font-bold " +
                        (stockFamily === fam ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")
                      }
                    >
                      {labels[fam] ?? fam}
                    </button>
                  );
                })}
              </div>
            </div>
            {canManageStock && (
              <button
                onClick={() => setNewItemOpen(true)}
                className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white"
              >
                + صنف مخزون جديد
              </button>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="max-h-[620px] overflow-auto rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
              <table className="w-full text-right text-xs">
                <thead className="sticky top-0 z-10">
                  <tr className="border-b border-slate-200 bg-slate-900 text-white">
                    <th className="px-3 py-2.5">الصنف</th>
                    <th className="px-3 py-2.5">المتاح الفعلي</th>
                    <th className="px-3 py-2.5">المحجوز</th>
                    <th className="px-3 py-2.5">الصافي</th>
                    <th className="px-3 py-2.5">الحد الأدنى</th>
                    <th className="px-3 py-2.5 text-center">حركة سريعة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStock.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-xs font-semibold text-slate-400">
                        لا توجد أصناف مطابقة للفلتر الحالي
                      </td>
                    </tr>
                  )}
                  {filteredStock.map((s) => {
                    const isRed = s.available <= s.min_qty;
                    const isOrange = !isRed && s.available <= s.min_qty * 1.5;
                    const rowCls = isRed ? "bg-red-50/60" : isOrange ? "bg-orange-50/60" : "";
                    const dotCls = isRed ? "bg-red-500" : isOrange ? "bg-orange-400" : "bg-emerald-500";
                    return (
                      <tr key={s.id} className={rowCls}>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5 font-bold text-slate-800">
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotCls}`} />
                            {s.name}
                          </div>
                          {s.attributes?.family && (
                            <div className="text-[10px] text-slate-400">{s.attributes.family} {s.attributes.dimension ?? ""}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 font-extrabold">{fmtNum(s.on_hand)} <span className="text-[10px] font-normal text-slate-400">{s.unit}</span></td>
                        <td className="px-3 py-2 text-amber-700 font-semibold">{fmtNum(s.reserved)}</td>
                        <td className="px-3 py-2 font-extrabold text-slate-900">{fmtNum(s.available)}</td>
                        <td className="px-3 py-2 text-slate-400">{fmtNum(s.min_qty)}</td>
                        <td className="px-3 py-2 text-center">
                          {canManageStock ? (
                            <div className="inline-flex gap-1">
                              <button
                                onClick={() => { setMoveFor(s); setMoveDir("in"); setMoveQty(""); setMoveReason(""); }}
                                className="rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white"
                              >
                                + دخول
                              </button>
                              <button
                                onClick={() => { setMoveFor(s); setMoveDir("out"); setMoveQty(""); setMoveReason(""); }}
                                className="rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-bold text-white"
                              >
                                - خروج
                              </button>
                              <button
                                onClick={() => { setMoveFor(s); setMoveDir("adjust_plus"); setMoveQty(""); setMoveReason(""); }}
                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700"
                              >
                                جرد
                              </button>
                              <button
                                onClick={() => {
                                  setEditStockItem(s);
                                  setNewItem({
                                    name: s.name,
                                    unit: s.unit,
                                    min_qty: String(s.min_qty ?? 0),
                                    family: s.attributes?.family ?? "Plastique",
                                    dimension: s.attributes?.dimension ?? "",
                                    color: s.attributes?.color ?? "",
                                  });
                                  setNewItemOpen(true);
                                }}
                                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-600 hover:border-rose-400"
                                title="تعديل بيانات الصنف"
                              >
                                ✏️
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">عرض فقط</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* سجل حركات المخزون */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-extrabold text-slate-800">آخر حركات المخزون (Ledger)</div>
                <select
                  value={moveFilter}
                  onChange={(e) => setMoveFilter(e.target.value as any)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700"
                >
                  <option value="all">الكل</option>
                  <option value="in">+ دخول</option>
                  <option value="out">- خروج</option>
                  <option value="adjust">± جرد</option>
                </select>
              </div>
              <div className="max-h-[540px] space-y-1.5 overflow-y-auto">
                {moves.filter((m) => moveFilter === "all" || m.direction === moveFilter).map((m) => (
                  <div key={m.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800">{m.stock_items?.name}</span>
                      <span
                        className={
                          "rounded px-1.5 py-0.5 text-[10px] font-bold text-white " +
                          (m.direction === "in" ? "bg-emerald-600" : m.direction === "out" ? "bg-rose-600" : "bg-indigo-600")
                        }
                      >
                        {m.direction === "in" ? "+" : m.direction === "out" ? "-" : "±"} {fmtNum(m.qty)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">{m.reason}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">
                      {m.users?.name ?? "النظام"} • {new Date(m.created_at).toLocaleString("fr-FR")}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 3: ADMIN & CATALOG ================= */}
      {tab === "admin" && (
        <AdminPanel
          me={me}
          channels={channels}
          users={users}
          stock={stock}
          products={products}
          auditLogs={auditLogs}
          onReload={handleAdminReload}
          onFlash={flash}
        />
      )}

      {/* مودال حركة مخزون */}
      {moveFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setMoveFor(null)}>
          <form onSubmit={submitMove} onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="text-sm font-extrabold text-slate-900">حركة مخزون: {moveFor.name}</div>
            <div className="text-xs text-slate-500">المتاح الفعلي: <b>{fmtNum(moveFor.on_hand)}</b> • المحجوز: <b>{fmtNum(moveFor.reserved)}</b></div>
            <div className="grid grid-cols-4 gap-1.5">
              {[
                { k: "in", l: "+ دخول" },
                { k: "out", l: "- خروج" },
                { k: "adjust_plus", l: "جرد +" },
                { k: "adjust_minus", l: "جرد -" },
              ].map((d) => (
                <button
                  key={d.k}
                  type="button"
                  onClick={() => setMoveDir(d.k as any)}
                  className={"rounded-xl py-2 text-xs font-bold " + (moveDir === d.k ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-700")}
                >
                  {d.l}
                </button>
              ))}
            </div>
            <input
              type="number"
              min="0.01"
              step="any"
              required
              autoFocus
              value={moveQty}
              onChange={(e) => setMoveQty(e.target.value)}
              placeholder={`الكمية (${moveFor.unit})`}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
            />
            <input
              value={moveReason}
              onChange={(e) => setMoveReason(e.target.value)}
              placeholder="السبب (مثال: شراء من المورد / جرد فعلي / تالف)"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="flex gap-2">
              <button className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white">تسجيل الحركة</button>
              <button type="button" onClick={() => setMoveFor(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">إلغاء</button>
            </div>
          </form>
        </div>
      )}

      {/* مودال إضافة / تعديل صنف مخزون */}
      {newItemOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => { setNewItemOpen(false); setEditStockItem(null); }}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newItem.name.trim()) return;
              const payload = {
                name: newItem.name.trim(),
                unit: newItem.unit,
                min_qty: Number(newItem.min_qty) || 0,
                attributes: {
                  ...(editStockItem?.attributes ?? {}),
                  type: SAC_FAMILIES.includes(newItem.family) ? "sac" : "consommable",
                  family: newItem.family,
                  dimension: newItem.dimension || undefined,
                  color: newItem.color || undefined,
                },
              };
              const { error } = editStockItem
                ? await supabase.from("stock_items").update(payload).eq("id", editStockItem.id)
                : await supabase.from("stock_items").insert(payload);
              if (error) {
                flash("خطأ: " + error.message);
                return;
              }
              setNewItemOpen(false);
              setEditStockItem(null);
              setNewItem({ name: "", unit: "pcs", min_qty: "100", family: "Plastique", dimension: "", color: "" });
              flash(editStockItem ? "تم تحديث الصنف ✓" : "تمت إضافة الصنف ✓");
              loadAll();
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl"
          >
            <div className="text-sm font-extrabold">{editStockItem ? `تعديل صنف المخزون: ${editStockItem.name}` : "إضافة صنف مخزون جديد"}</div>
            <input required value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} placeholder="اسم الصنف (مثال: Plastique blanc 25*35)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold" />
            <div className="grid grid-cols-2 gap-2">
              <select value={newItem.family} onChange={(e) => setNewItem({ ...newItem, family: e.target.value })} className="rounded-xl border border-slate-300 px-2 py-2 text-xs">
                {[...SAC_FAMILIES, "encre", "papier", "media", "support", "consommable", "outil"].map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              <input value={newItem.unit} onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })} placeholder="الوحدة (pcs, ml, m)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <input value={newItem.dimension} onChange={(e) => setNewItem({ ...newItem, dimension: e.target.value })} placeholder="المقاس (مثال: 30*40)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <input value={newItem.color} onChange={(e) => setNewItem({ ...newItem, color: e.target.value })} placeholder="اللون (مثال: blanc)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <input type="number" value={newItem.min_qty} onChange={(e) => setNewItem({ ...newItem, min_qty: e.target.value })} placeholder="الحد الأدنى" className="col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div className="flex gap-2">
              <button className="flex-1 rounded-xl bg-slate-900 py-2.5 text-xs font-extrabold text-white">حفظ الصنف</button>
              <button type="button" onClick={() => { setNewItemOpen(false); setEditStockItem(null); }} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">إلغاء</button>
            </div>
          </form>
        </div>
      )}
        </>
      )}
    </main>
  );
}
