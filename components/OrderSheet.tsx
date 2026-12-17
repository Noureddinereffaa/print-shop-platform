"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/me";
import QuickOrderDrawer, { AppendOrderTarget } from "@/components/QuickOrderDrawer";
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

export default function OrderSheet({ origin }: { origin: "impression" | "serigraphie" }) {
  const currentYm = useMemo(() => new Date().toISOString().slice(0, 7), []);
  const [month, setMonth] = useState<string>(MONTHS_2026.includes(currentYm) ? currentYm : "2026-12");
  const [me, setMe] = useState<any | null>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [carriedCount, setCarriedCount] = useState(0);
  const [channels, setChannels] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [stockItems, setStockItems] = useState<StockRow[]>([]);
  const [separators, setSeparators] = useState<any[]>([]);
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
  const [limitShow, setLimitShow] = useState(80);

  // النوافذ الجانبية والمعاينة
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [appendTarget, setAppendTarget] = useState<AppendOrderTarget | null>(null);
  const [photoModal, setPhotoModal] = useState<any | null>(null);
  const [editRemId, setEditRemId] = useState<string | null>(null);
  const [editRemVal, setEditRemVal] = useState("");
  const [newSepText, setNewSepText] = useState("");
  const [showSepInput, setShowSepInput] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadLineId = useRef<string | null>(null);

  const notifyToast = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadMeta = useCallback(async () => {
    const [u, ch, us, st] = await Promise.all([
      getMe(),
      supabase.from("channels").select("*").eq("active", true).order("name"),
      supabase.from("users").select("id, name, role").eq("active", true).order("name"),
      loadStockWithBalances(),
    ]);
    setMe(u);
    setChannels(ch.data ?? []);
    setUsers(us.data ?? []);
    setStockItems(st);
  }, []);

  const loadRows = useCallback(async () => {
    setLoading(true);
    const selectStr =
      "id, order_id, article_text, quantite, qty_detail, technique, attributes, etat, design_state, infographe_id, serigraphe_id, photographer_id, remarque, montage_state, parent_line_id, origin, sort_order, created_at, orders!inner(id, order_no, date, due_date, priority, archived, channel_id, customer_id, commercial_id, customers(name), channels(id, name, color)), assets(id, kind, file_url), external_jobs(id, destination, sent_date, return_date)";

    let combined: any[] = [];
    let carried = 0;

    if (month === "active") {
      const { data } = await supabase
        .from("order_lines")
        .select(selectStr)
        .eq("origin", origin)
        .eq("orders.archived", false)
        .in("etat", ["en_attente", "en_cours"])
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(600);
      combined = data ?? [];
    } else if (month === "all") {
      const { data } = await supabase
        .from("order_lines")
        .select(selectStr)
        .eq("origin", origin)
        .eq("orders.archived", false)
        .order("created_at", { ascending: false })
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
          .order("created_at", { ascending: false })
          .limit(800),
        supabase
          .from("order_lines")
          .select(selectStr)
          .eq("origin", origin)
          .eq("orders.archived", false)
          .lt("orders.date", start)
          .in("etat", ["en_attente", "en_cours"])
          .order("created_at", { ascending: false })
          .limit(300),
      ]);
      const earlierMarked = (openEarlier ?? []).map((r: any) => ({ ...r, _carried: true }));
      carried = earlierMarked.length;
      combined = [...earlierMarked, ...(monthRows ?? [])];
    }

    // Sort: urgent/open first in active/current month, or preserve sort_order for serigraphie
    combined.sort((a, b) => {
      if (origin === "serigraphie" && (a.sort_order || b.sort_order)) {
        const sa = a.sort_order || 999999;
        const sb = b.sort_order || 999999;
        if (sa !== sb) return sa - sb;
      }
      const da = a.orders?.date ?? "";
      const db = b.orders?.date ?? "";
      if (da !== db) return db.localeCompare(da);
      return (b.created_at ?? "").localeCompare(a.created_at ?? "");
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
    setLoading(false);
  }, [month, origin]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  useEffect(() => {
    const onMeChanged = () => getMe().then(setMe);
    window.addEventListener("me-changed", onMeChanged);
    return () => window.removeEventListener("me-changed", onMeChanged);
  }, []);

  useEffect(() => {
    const ch = supabase
      .channel(`sheet-${origin}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "order_lines" }, () => loadRows())
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => loadRows())
      .on("postgres_changes", { event: "*", schema: "public", table: "assets" }, () => loadRows())
      .on("postgres_changes", { event: "*", schema: "public", table: "workshop_separators" }, () => loadRows())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [origin, loadRows]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const infographes = useMemo(() => users.filter((u) => u.role === "infographe" || u.role === "manager"), [users]);
  const serigraphes = useMemo(() => users.filter((u) => u.role === "serigraphe"), [users]);
  const photographers = useMemo(() => users.filter((u) => u.role === "photographer"), [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const todayStr = new Date().toISOString().slice(0, 10);
    return rows.filter((r) => {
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
        const hay = `${r.orders?.order_no ?? ""} ${r.orders?.customers?.name ?? ""} ${r.article_text ?? ""} ${r.remarque ?? ""} ${r.orders?.channels?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, fChannel, fTech, fEtat, fWorker, onlyMine, onlyUrgent, search, me?.id]);

  const stats = useMemo(() => {
    return {
      total: filtered.length,
      attente: filtered.filter((r) => r.etat === "en_attente").length,
      cours: filtered.filter((r) => r.etat === "en_cours").length,
      finie: filtered.filter((r) => r.etat === "finie").length,
      annule: filtered.filter((r) => r.etat === "annule").length,
    };
  }, [filtered]);

  const updateLineEtat = async (line: any, newEtat: Etat) => {
    if (line.etat === newEtat) return;
    if (origin === "serigraphie" || line.technique === "Sérigraphie") {
      const matchedBag =
        stockItems.find((s) => s.id === line.attributes?.stock_item_id) ??
        matchStockBag(stockItems, line.article_text, line.attributes?.sac);
      if (matchedBag) {
        const res = await syncStockForLine({
          line,
          newEtat,
          stockItem: matchedBag,
          userId: me?.id ?? null,
          isManager: me?.role === "manager",
        });
        if (!res.ok) {
          notifyToast(res.warning ?? "رصيد المخزون غير كافٍ", "err");
          return;
        }
        if (res.warning) notifyToast(res.warning, "err");
        loadMeta();
      }
    }
    const { error } = await supabase.from("order_lines").update({ etat: newEtat }).eq("id", line.id);
    if (error) notifyToast(error.message, "err");
    else {
      setRows((prev) => prev.map((x) => (x.id === line.id ? { ...x, etat: newEtat } : x)));
      notifyToast(`تم تحديث الحالة → ${ETAT_LABEL[newEtat]}`);
    }
  };

  const patchLine = async (lineId: string, patch: any) => {
    const { error } = await supabase.from("order_lines").update(patch).eq("id", lineId);
    if (error) notifyToast(error.message, "err");
    else setRows((prev) => prev.map((x) => (x.id === lineId ? { ...x, ...patch } : x)));
  };

  const toggleUrgent = async (line: any) => {
    const next = line.orders?.priority === "urgent" ? "normal" : "urgent";
    const { error } = await supabase.from("orders").update({ priority: next }).eq("id", line.order_id);
    if (!error) {
      setRows((prev) =>
        prev.map((x) => (x.order_id === line.order_id ? { ...x, orders: { ...x.orders, priority: next } } : x))
      );
    }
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
    loadRows();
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
    loadRows();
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
      notifyToast("فشل رفع الصورة: " + upErr.message, "err");
      return;
    }
    const { data: pub } = supabase.storage.from("assets").getPublicUrl(path);
    await supabase.from("assets").insert({
      order_line_id: lineId,
      kind: "photo",
      file_url: pub.publicUrl,
      uploaded_by: me?.id ?? null,
    });
    e.target.value = "";
    notifyToast("تم رفع الصورة بنجاح ✓");
    loadRows();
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
      r.remarque ?? "",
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

  const groupedOrders = useMemo(() => {
    const groups: { orderId: string; order: any; carried: boolean; lines: any[] }[] = [];
    const byId = new Map<string, { orderId: string; order: any; carried: boolean; lines: any[] }>();
    for (const r of filtered) {
      let g = byId.get(r.order_id);
      if (!g) {
        g = { orderId: r.order_id, order: r.orders, carried: Boolean(r._carried), lines: [] };
        byId.set(r.order_id, g);
        groups.push(g);
      }
      g.lines.push(r);
    }
    return groups;
  }, [filtered]);

  const visibleGroups = groupedOrders.slice(0, limitShow);
  const visibleSeps = separators.filter((s) => !s.month || month === "all" || month === "active" || s.month === month);

  return (
    <main className="w-full px-2 py-3 sm:px-4">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoFile} />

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

      {/* الشريط العلوي: عنوان الصفحة + زر طلب جديد + تصدير */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
            {origin === "impression" ? "صفحة 1 — Impression Numérique" : "صفحة 2 — Sérigraphie & الأكياس"}
          </h1>
          <p className="text-xs text-slate-500">
            {origin === "impression"
              ? "جدول الطلبات الموحد مع ربط تلقائي بصفحة Sérigraphie والأعمال الخارجية"
              : "طابور الأكياس المتزامن مع الصفحة 1 + فحص وحجز المخزون تلقائياً"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {origin === "serigraphie" && me?.role === "manager" && (
            <button
              onClick={() => setShowSepInput((s) => !s)}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              + سطر فاصل
            </button>
          )}
          <button
            onClick={exportCsv}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            ⬇ تصدير Excel/CSV
          </button>
          <button
            onClick={() => { setAppendTarget(null); setDrawerOpen(true); }}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700 sm:text-sm"
          >
            + طلب جديد
          </button>
        </div>
      </div>

      {/* إدخال فاصل جديد */}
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
          onClick={() => { setMonth("active"); setLimitShow(80); }}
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
            onClick={() => { setMonth(m); setLimitShow(80); }}
            className={
              "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
              (month === m ? "bg-rose-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
            }
          >
            {monthLabel(m)}
          </button>
        ))}
        <button
          onClick={() => { setMonth("all"); setLimitShow(100); }}
          className={
            "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
            (month === "all" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
          }
        >
          الأرشيف
        </button>
      </div>

      {/* شريط المؤشرات والفلاتر السريعة */}
      <div className="mb-3 space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 بحث سريع: اسم العميل، الصنف، الملاحظة..."
            className="min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-rose-400 focus:bg-white"
          />
          <select value={fChannel} onChange={(e) => setFChannel(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">كل القنوات (Page)</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {origin === "impression" && (
            <select value={fTech} onChange={(e) => setFTech(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
              <option value="">كل التقنيات</option>
              {TECHNIQUES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <select value={fWorker} onChange={(e) => setFWorker(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">كل الفريق</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select value={fEtat} onChange={(e) => setFEtat(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">كل الحالات</option>
            <option value="en_attente">En attente</option>
            <option value="en_cours">En cours</option>
            <option value="finie">Finie</option>
            <option value="annule">Annulé</option>
          </select>
          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            className={"rounded-xl border px-3 py-1.5 text-xs font-bold " + (onlyMine ? "border-rose-600 bg-rose-600 text-white" : "border-slate-200 bg-slate-50 text-slate-700")}
          >
            مهامي ({me?.name ?? "…"})
          </button>
          <button
            type="button"
            onClick={() => setOnlyUrgent((v) => !v)}
            className={"rounded-xl border px-3 py-1.5 text-xs font-bold " + (onlyUrgent ? "border-red-600 bg-red-600 text-white" : "border-slate-200 bg-slate-50 text-red-700")}
          >
            🔥 عاجل / منطاج
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-slate-900 px-2 py-0.5 font-bold text-white">الزبائن: {fmtNum(groupedOrders.length)}</span>
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-bold text-slate-700">الأصناف: {fmtNum(stats.total)}</span>
            <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">En attente: {stats.attente}</span>
            <span className="rounded-lg bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">En cours: {stats.cours}</span>
            <span className="rounded-lg bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">Finie: {stats.finie}</span>
            <span className="rounded-lg bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">Annulé: {stats.annule}</span>
            {carriedCount > 0 && (
              <span className="rounded-lg bg-amber-50 px-2 py-0.5 font-bold text-amber-700">
                مُرحَّل من أشهر سابقة: {carriedCount}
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
                  onClick={async () => { await supabase.from("workshop_separators").delete().eq("id", s.id); loadRows(); }}
                  className="text-amber-500 hover:text-rose-600"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* جدول البيانات الشبيه بـ Google Sheets (سطح المكتب) */}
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
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:block">
            <table className="w-full table-fixed border-collapse text-right text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-900 text-[11px] text-white">
                  {origin === "serigraphie" && <th className="w-[34px] px-1 py-2 text-center">#</th>}
                  <th className="w-[82px] px-1.5 py-2">Date</th>
                  <th className="w-[96px] px-1.5 py-2">Page</th>
                  <th className="w-[132px] px-1.5 py-2">Client</th>
                  <th className="w-[80px] px-1 py-2">Infographe</th>
                  {origin === "impression" ? (
                    <th className="w-[92px] px-1.5 py-2">Déstiner à</th>
                  ) : null}
                  <th className="px-2 py-2">Article</th>
                  <th className="w-[64px] px-1.5 py-2 text-center">Qté</th>
                  {origin === "impression" ? (
                    <th className="w-[88px] px-1 py-2">Envoyer</th>
                  ) : (
                    <th className="w-[84px] px-1 py-2">Sérigraphe</th>
                  )}
                  <th className="w-[92px] px-1 py-2">Etat</th>
                  <th className="w-[132px] px-1.5 py-2">Remarque</th>
                  <th className="w-[112px] px-1.5 py-2">Photo</th>
                </tr>
              </thead>
              <tbody>
                {visibleGroups.map((g) => {
                  const ch = g.order?.channels;
                  const isUrgent = g.order?.priority === "urgent";
                  const firstLine = g.lines[0];
                  const span = g.lines.length;

                  return g.lines.map((r, lineIdx) => {
                    const isFirst = lineIdx === 0;
                    const photos = (r.assets ?? []).filter((a: any) => a.kind === "photo" || a.kind === "mockup" || a.kind === "bat");
                    const envDest = r.external_jobs?.[0]?.destination ?? r.attributes?.envoyer_pour ?? "";
                    const matchedBag =
                      origin === "serigraphie"
                        ? stockItems.find((s) => s.id === r.attributes?.stock_item_id) ??
                          matchStockBag(stockItems, r.article_text, r.attributes?.sac)
                        : null;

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

                        {/* Date (مدمج مرة واحدة للزبون) */}
                        {isFirst && (
                          <td rowSpan={span} className="border-l border-slate-200 bg-white px-1.5 py-1.5 align-top">
                            <div className="font-mono text-[10px] font-bold text-slate-700">{g.order?.date?.slice(2)}</div>
                            <div className="mt-0.5 flex flex-wrap gap-0.5">
                              {g.carried && <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">مُرحَّل</span>}
                              {g.order?.due_date && (
                                <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold text-slate-600">
                                  {g.order.due_date.slice(5)}
                                </span>
                              )}
                              <button
                                onClick={() => toggleUrgent(firstLine)}
                                className={"rounded px-1 py-0.5 text-[9px] font-bold " + (isUrgent ? "bg-red-600 text-white" : "bg-slate-100 text-slate-400 hover:text-red-600")}
                                title="تبديل عاجل"
                              >
                                {isUrgent ? "Urgent" : "عادي"}
                              </button>
                            </div>
                          </td>
                        )}

                        {/* Page / Channel (مدمج مرة واحدة للزبون) */}
                        {isFirst && (
                          <td rowSpan={span} className="border-l border-slate-200 bg-white px-1.5 py-1.5 align-top">
                            <span
                              className="inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                              style={{ background: ch?.color ?? "#64748b" }}
                              title={ch?.name ?? ""}
                            >
                              {ch?.name ?? "—"}
                            </span>
                          </td>
                        )}

                        {/* Client (مدمج مرة واحدة للزبون + زر إضافة صنف له) */}
                        {isFirst && (
                          <td rowSpan={span} className="border-l border-slate-200 bg-white px-1.5 py-1.5 align-top">
                            <div className="break-words text-[11px] font-extrabold leading-snug text-slate-900">{g.order?.customers?.name}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              {span > 1 && (
                                <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold text-slate-700">
                                  {span} أصناف
                                </span>
                              )}
                              <button
                                onClick={() => {
                                  setAppendTarget({
                                    orderId: g.orderId,
                                    customerName: g.order?.customers?.name ?? "",
                                    channelName: ch?.name ?? "",
                                    date: g.order?.date ?? "",
                                  });
                                  setDrawerOpen(true);
                                }}
                                className="rounded border border-dashed border-slate-300 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 hover:border-rose-400 hover:text-rose-600"
                              >
                                + صنف
                              </button>
                            </div>
                          </td>
                        )}

                        {/* Infographe */}
                        <td className="px-1 py-1.5 align-top">
                          <select
                            value={r.infographe_id ?? ""}
                            onChange={(e) => patchLine(r.id, { infographe_id: e.target.value || null })}
                            className="w-full rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px] font-semibold text-slate-700"
                          >
                            <option value="">—</option>
                            {infographes.map((u) => (
                              <option key={u.id} value={u.id}>{u.name}</option>
                            ))}
                          </select>
                        </td>

                        {/* Déstiner à (Impression only) */}
                        {origin === "impression" && (
                          <td className="px-1 py-1.5 align-top">
                            <span className={"inline-block max-w-full truncate rounded-md px-1.5 py-0.5 text-[10px] font-bold " + (r.technique === "Sérigraphie" ? "bg-pink-100 text-pink-800" : "bg-slate-100 text-slate-700")} title={r.technique}>
                              {r.technique}
                            </span>
                          </td>
                        )}

                        {/* Article */}
                        <td className="px-2 py-1.5 align-top">
                          <div className={"break-words text-[11px] font-semibold leading-snug text-slate-900 " + (r.etat === "annule" ? "line-through" : "")}>
                            {r.article_text}
                          </div>
                          {origin === "serigraphie" && matchedBag && r.etat !== "finie" && r.etat !== "annule" && (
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
                          )}
                        </td>

                        {/* Quantité */}
                        <td className="px-1 py-1.5 text-center align-top">
                          <span className="inline-block max-w-full truncate rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white" title={String(r.qty_detail ?? r.quantite)}>
                            {r.qty_detail === "غير محدد" ? "—" : (r.qty_detail ?? fmtNum(r.quantite))}
                          </span>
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
                              {ENVOYER_POUR_DEFAULT.map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          </td>
                        ) : (
                          <td className="px-1 py-1.5 align-top">
                            <select
                              value={r.serigraphe_id ?? ""}
                              onChange={(e) => patchLine(r.id, { serigraphe_id: e.target.value || null })}
                              className="w-full rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px] font-bold text-slate-800"
                            >
                              <option value="">—</option>
                              {serigraphes.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                          </td>
                        )}

                        {/* Etat */}
                        <td className="px-1 py-1.5 align-top">
                          <select
                            value={r.etat}
                            onChange={(e) => updateLineEtat(r, e.target.value as Etat)}
                            className={"w-full rounded-full border px-1.5 py-0.5 text-[10px] font-bold outline-none " + ETAT_STYLE[r.etat as Etat]}
                          >
                            <option value="en_attente">En attente</option>
                            <option value="en_cours">En cours</option>
                            <option value="finie">Finie</option>
                            <option value="annule">Annulé</option>
                          </select>
                        </td>

                        {/* Remarque + Montage */}
                        <td className="px-1.5 py-1.5 align-top">
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => patchLine(r.id, { montage_state: r.montage_state === "montage" ? null : "montage" })}
                              className={"shrink-0 rounded px-1 py-0.5 text-[9px] font-bold " + (r.montage_state === "montage" ? "bg-red-600 text-white" : "bg-slate-100 text-slate-400 hover:text-red-600")}
                              title="تبديل حالة منطاج"
                            >
                              منطاج
                            </button>
                            {editRemId === r.id ? (
                              <input
                                autoFocus
                                value={editRemVal}
                                onChange={(e) => setEditRemVal(e.target.value)}
                                onBlur={async () => {
                                  await patchLine(r.id, { remarque: editRemVal.trim() || null });
                                  setEditRemId(null);
                                }}
                                onKeyDown={async (e) => {
                                  if (e.key === "Enter") {
                                    await patchLine(r.id, { remarque: editRemVal.trim() || null });
                                    setEditRemId(null);
                                  }
                                }}
                                className="w-full rounded border border-rose-400 px-1 py-0.5 text-[10px]"
                              />
                            ) : (
                              <button
                                onClick={() => { setEditRemId(r.id); setEditRemVal(r.remarque ?? ""); }}
                                className="min-w-0 truncate text-right text-[10px] text-slate-600 hover:text-rose-600"
                                title={r.remarque || "اضغط للتعديل"}
                              >
                                {r.remarque || <span className="text-slate-300">+ ملاحظة</span>}
                              </button>
                            )}
                          </div>
                        </td>

                        {/* Video / Photo */}
                        <td className="px-1 py-1.5 align-top">
                          <div className="flex items-center gap-0.5">
                            <select
                              value={r.photographer_id ?? ""}
                              onChange={(e) => patchLine(r.id, { photographer_id: e.target.value || null })}
                              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px]"
                            >
                              <option value="">—</option>
                              {photographers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                            {photos.length > 0 && (
                              <button
                                onClick={() => setPhotoModal(r)}
                                className="shrink-0 rounded bg-indigo-50 px-1 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                                title="معاينة الصور"
                              >
                                📷{photos.length}
                              </button>
                            )}
                            <button
                              onClick={() => triggerPhotoUpload(r.id)}
                              className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:border-rose-400 hover:text-rose-600"
                              title="رفع صورة"
                            >
                              +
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
              return (
                <div key={g.orderId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: ch?.color ?? "#64748b" }}>
                        {ch?.name}
                      </span>
                      <span className="text-xs font-extrabold text-slate-900">{g.order?.customers?.name}</span>
                      {g.lines.length > 1 && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">{g.lines.length} أصناف</span>}
                      {isUrgent && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white">Urgent</span>}
                      {g.carried && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">مُرحَّل</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] text-slate-400">{g.order?.date}</span>
                      <button
                        onClick={() => {
                          setAppendTarget({
                            orderId: g.orderId,
                            customerName: g.order?.customers?.name ?? "",
                            channelName: ch?.name ?? "",
                            date: g.order?.date ?? "",
                          });
                          setDrawerOpen(true);
                        }}
                        className="rounded-lg bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700"
                      >
                        + صنف
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {g.lines.map((r) => {
                      const photos = (r.assets ?? []).filter((a: any) => a.kind === "photo" || a.kind === "mockup" || a.kind === "bat");
                      return (
                        <div key={r.id} className={"p-3 " + (ETAT_ROW_BG[r.etat as Etat] ?? "")}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-sm font-bold text-slate-800">{r.article_text}</div>
                            <span className="shrink-0 rounded-lg bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">× {r.qty_detail ?? fmtNum(r.quantite)}</span>
                          </div>
                          {r.remarque && <div className="mt-1 text-xs text-slate-500">📝 {r.remarque}</div>}
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            {origin === "serigraphie" && (
                              <div className="flex gap-1">
                                <button onClick={() => moveQueue(r.id, -1)} className="rounded border border-slate-200 bg-white px-2 py-1 text-xs">▲</button>
                                <button onClick={() => moveQueue(r.id, 1)} className="rounded border border-slate-200 bg-white px-2 py-1 text-xs">▼</button>
                              </div>
                            )}
                            <select
                              value={r.etat}
                              onChange={(e) => updateLineEtat(r, e.target.value as Etat)}
                              className={"rounded-full border px-2.5 py-1 text-xs font-bold " + ETAT_STYLE[r.etat as Etat]}
                            >
                              <option value="en_attente">En attente</option>
                              <option value="en_cours">En cours</option>
                              <option value="finie">Finie</option>
                              <option value="annule">Annulé</option>
                            </select>
                            <select
                              value={origin === "serigraphie" ? r.serigraphe_id ?? "" : r.infographe_id ?? ""}
                              onChange={(e) =>
                                patchLine(
                                  r.id,
                                  origin === "serigraphie"
                                    ? { serigraphe_id: e.target.value || null }
                                    : { infographe_id: e.target.value || null }
                                )
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                            >
                              <option value="">{origin === "serigraphie" ? "Sérigraphe" : "Infographe"}</option>
                              {(origin === "serigraphie" ? serigraphes : infographes).map((u) => (
                                <option key={u.id} value={u.id}>{u.name}</option>
                              ))}
                            </select>
                            {photos.length > 0 && (
                              <button onClick={() => setPhotoModal(r)} className="rounded-lg bg-indigo-50 px-2 py-1 text-xs font-bold text-indigo-700">
                                📷 {photos.length}
                              </button>
                            )}
                            <button onClick={() => triggerPhotoUpload(r.id)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600">
                              + صورة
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
              {(photoModal.assets ?? []).map((a: any) => (
                <a key={a.id} href={a.file_url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <img src={a.file_url} alt="مرفق الطلب" className="h-56 w-full object-contain" />
                </a>
              ))}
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
          loadRows();
          loadMeta();
          notifyToast("تم حفظ الطلب بنجاح ✓");
        }}
      />
    </main>
  );
}
