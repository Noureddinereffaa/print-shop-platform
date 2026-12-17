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
import {
  fmtNum,
  loadStockWithBalances,
  monthLabel,
  SAC_FAMILIES,
  StockRow,
} from "@/lib/shop";

const MONTHS_DASH = [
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
  "all",
];

function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${ym}-01`, end: `${ym}-${String(last).padStart(2, "0")}` };
}

export default function DashboardPage() {
  const [tab, setTab] = useState<"summary" | "stock" | "admin">("summary");
  const [month, setMonth] = useState<string>(() => {
    const ym = new Date().toISOString().slice(0, 7);
    return MONTHS_DASH.includes(ym) ? ym : "2026-11";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (t === "stock" || t === "admin" || t === "summary") setTab(t);
    }
  }, []);
  const [me, setMe] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string>("");

  // بيانات الملخص
  const [lines, setLines] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [channels, setChannels] = useState<any[]>([]);
  const [externalJobs, setExternalJobs] = useState<any[]>([]);
  const [photoQueue, setPhotoQueue] = useState<any[]>([]);

  // بيانات المخزون
  const [stock, setStock] = useState<StockRow[]>([]);
  const [moves, setMoves] = useState<any[]>([]);
  const [stockSearch, setStockSearch] = useState("");
  const [stockFamily, setStockFamily] = useState("all");
  const [moveFor, setMoveFor] = useState<StockRow | null>(null);
  const [moveDir, setMoveDir] = useState<"in" | "out" | "adjust_plus" | "adjust_minus">("in");
  const [moveQty, setMoveQty] = useState("");
  const [moveReason, setMoveReason] = useState("");
  const [newItemOpen, setNewItemOpen] = useState(false);
  const [newItem, setNewItem] = useState({ name: "", unit: "pcs", min_qty: "100", family: "Plastique", dimension: "", color: "" });

  // بيانات الإدارة والكتالوج
  const [products, setProducts] = useState<any[]>([]);
  const [prodSearch, setProdSearch] = useState("");
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelColor, setNewChannelColor] = useState("#e11d48");

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 3200);
  };

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    const [u, us, ch, st, mv, ej, pq, pr, al] = await Promise.all([
      getMe(),
      supabase.from("users").select("*").order("name"),
      supabase.from("channels").select("*").order("name"),
      loadStockWithBalances(),
      supabase.from("stock_moves").select("*, stock_items(name, unit), users(name)").order("created_at", { ascending: false }).limit(40),
      supabase.from("external_jobs").select("*, order_lines(id, article_text, quantite, etat, orders(order_no, date, customers(name)))").is("return_date", null).order("sent_date", { ascending: false }).limit(30),
      supabase.from("order_lines").select("id, article_text, quantite, etat, origin, photographer_id, orders(date, customers(name)), assets(id)").eq("etat", "finie").not("photographer_id", "is", null).order("created_at", { ascending: false }).limit(60),
      supabase.from("products").select("id, name, category, default_technique, unit, attributes_json").order("name").limit(300),
      supabase.from("audit_log").select("*, users(name)").order("at", { ascending: false }).limit(30),
    ]);

    setMe(u);
    setUsers(us.data ?? []);
    setChannels(ch.data ?? []);
    setStock(st);
    setMoves(mv.data ?? []);
    setExternalJobs(ej.data ?? []);
    setPhotoQueue((pq.data ?? []).filter((x: any) => !x.assets || x.assets.length === 0));
    setProducts(pr.data ?? []);
    setAuditLogs(al.data ?? []);

    // تحميل أسطر الشهر المحدد
    let q = supabase
      .from("order_lines")
      .select("id, quantite, technique, etat, origin, infographe_id, serigraphe_id, photographer_id, orders!inner(date, priority, archived, channel_id, channels(name, color))")
      .eq("orders.archived", false)
      .limit(1000);
    if (month !== "all") {
      const { start, end } = monthRange(month);
      q = q.gte("orders.date", start).lte("orders.date", end);
    }
    const { data: ls } = await q;
    setLines(ls ?? []);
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
      .on("postgres_changes", { event: "*", schema: "public", table: "order_lines" }, schedule)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [loadAll]);

  const stats = useMemo(() => {
    return {
      attente: lines.filter((l) => l.etat === "en_attente").length,
      cours: lines.filter((l) => l.etat === "en_cours").length,
      urgent: lines.filter((l) => l.orders?.priority === "urgent" && !["finie", "annule"].includes(l.etat)).length,
      finie: lines.filter((l) => l.etat === "finie").length,
      annule: lines.filter((l) => l.etat === "annule").length,
    };
  }, [lines]);

  const channelChart = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) {
      if (l.etat === "annule") continue;
      const n = l.orders?.channels?.name ?? "أخرى";
      m.set(n, (m.get(n) ?? 0) + Number(l.quantite ?? 0));
    }
    return Array.from(m.entries())
      .map(([name, الكمية]) => ({ name, الكمية }))
      .sort((a, b) => b.الكمية - a.الكمية)
      .slice(0, 8);
  }, [lines]);

  const techChart = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) {
      if (l.etat === "annule") continue;
      const t = l.technique || "Impression";
      m.set(t, (m.get(t) ?? 0) + 1);
    }
    return Array.from(m.entries())
      .map(([name, الطلبات]) => ({ name, الطلبات }))
      .sort((a, b) => b.الطلبات - a.الطلبات)
      .slice(0, 8);
  }, [lines]);

  const workerLoad = useMemo(() => {
    const open = lines.filter((l) => l.etat === "en_attente" || l.etat === "en_cours");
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
  }, [lines, users]);

  const lowStock = useMemo(() => stock.filter((s) => s.available <= s.min_qty), [stock]);

  const filteredStock = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return stock.filter((s) => {
      const fam = s.attributes?.family ?? "أخرى";
      if (stockFamily !== "all" && fam !== stockFamily) return false;
      if (q && !`${s.name} ${fam} ${s.attributes?.dimension ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stock, stockSearch, stockFamily]);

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

  const isManager = me?.role === "manager";
  const filteredProds = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => !q || `${p.name} ${p.category ?? ""} ${p.default_technique}`.toLowerCase().includes(q));
  }, [products, prodSearch]);

  return (
    <main className="mx-auto max-w-[1440px] px-3 py-4 sm:px-5">
      {toast && (
        <div className="fixed bottom-20 left-4 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white shadow-lg sm:bottom-5">
          {toast}
        </div>
      )}

      {/* رأس الصفحة والتبويبات الثلاثة */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">صفحة 3 — الملخص والمخزون والإدارة</h1>
          <p className="text-xs text-slate-500">مراقبة الأداء والإنتاج، أرصدة الأكياس والمواد الـ 64، وإعدادات المنصة</p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          {[
            { id: "summary", label: "📊 الملخص والتشغيل" },
            { id: "stock", label: `📦 المخزون (${stock.length})` },
            { id: "admin", label: "⚙ الإدارة والكتالوج" },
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

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {[
              { l: "En attente", v: stats.attente, c: "bg-white border-slate-200 text-slate-800" },
              { l: "En cours", v: stats.cours, c: "bg-amber-50 border-amber-200 text-amber-800" },
              { l: "عاجل / متأخر", v: stats.urgent, c: "bg-red-50 border-red-200 text-red-700" },
              { l: "Finie", v: stats.finie, c: "bg-emerald-50 border-emerald-200 text-emerald-800" },
              { l: "Annulé", v: stats.annule, c: "bg-rose-50 border-rose-200 text-rose-700" },
            ].map((k) => (
              <div key={k.l} className={`rounded-2xl border p-3.5 shadow-sm ${k.c}`}>
                <div className="text-2xl font-black">{loading ? "…" : fmtNum(k.v)}</div>
                <div className="mt-0.5 text-xs font-bold opacity-80">{k.l}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 text-sm font-extrabold text-slate-800">الكميات حسب القناة ({monthLabel(month)})</div>
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={channelChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="الكمية" fill="#e11d48" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 text-sm font-extrabold text-slate-800">عدد الطلبات حسب التقنية ({monthLabel(month)})</div>
              <ResponsiveContainer width="100%" height={230}>
                <BarChart data={techChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="الطلبات" fill="#0f172a" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* ضغط العمل على الفريق */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 text-sm font-extrabold text-slate-800">ضغط العمل الحالي للفريق</div>
              <div className="space-y-1.5">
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

            {/* طلبات منتهية بانتظار التصوير */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2.5 text-sm font-extrabold text-slate-800">📷 منتهية بانتظار Video/Photo ({photoQueue.length})</div>
              <div className="max-h-64 space-y-1.5 overflow-y-auto">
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
          </div>
        </div>
      )}

      {/* ================= TAB 2: STOCK ================= */}
      {tab === "stock" && (
        <div className="space-y-4">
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
              <input
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="🔍 بحث في المخزون (مقاس 30*40، Kraft، حبر...)"
                className="min-w-[240px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-rose-400 focus:bg-white"
              />
              <div className="flex flex-wrap gap-1">
                {["all", ...SAC_FAMILIES, "encre", "papier", "media"].map((fam) => (
                  <button
                    key={fam}
                    onClick={() => setStockFamily(fam)}
                    className={
                      "rounded-lg px-2.5 py-1 text-[11px] font-bold " +
                      (stockFamily === fam ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200")
                    }
                  >
                    {fam === "all" ? "الكل" : fam}
                  </button>
                ))}
              </div>
            </div>
            <button
              onClick={() => setNewItemOpen(true)}
              className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white"
            >
              + صنف مخزون جديد
            </button>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
              <table className="w-full text-right text-xs">
                <thead>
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
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* سجل حركات المخزون */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 text-sm font-extrabold text-slate-800">آخر حركات المخزون (Ledger)</div>
              <div className="max-h-[540px] space-y-1.5 overflow-y-auto">
                {moves.map((m) => (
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
        <div className="grid gap-4 lg:grid-cols-2">
          {/* القنوات الـ 11 */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">القنوات ({channels.length})</div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {channels.map((c) => (
                <button
                  key={c.id}
                  onClick={async () => {
                    await supabase.from("channels").update({ active: !c.active }).eq("id", c.id);
                    loadAll();
                  }}
                  className={"rounded-full px-3 py-1 text-xs font-bold text-white transition " + (!c.active ? "opacity-40 line-through" : "")}
                  style={{ background: c.color }}
                  title="اضغط للتفعيل/التعطيل"
                >
                  {c.name}
                </button>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newChannelName.trim()) return;
                await supabase.from("channels").insert({ name: newChannelName.trim(), color: newChannelColor, active: true });
                setNewChannelName("");
                loadAll();
              }}
              className="flex gap-2"
            >
              <input value={newChannelName} onChange={(e) => setNewChannelName(e.target.value)} placeholder="اسم قناة جديدة..." className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs" />
              <input type="color" value={newChannelColor} onChange={(e) => setNewChannelColor(e.target.value)} className="h-8 w-10 rounded-lg border border-slate-200" />
              <button className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>

          {/* الفريق */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">الطاقم ({users.length})</div>
            <div className="max-h-56 space-y-1.5 overflow-y-auto">
              {users.map((u) => (
                <div key={u.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <span className="font-bold text-slate-800">{u.name}</span>
                    <span className="mr-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">{u.role}</span>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from("users").update({ active: !u.active }).eq("id", u.id);
                      loadAll();
                    }}
                    className={"rounded-lg px-2 py-0.5 text-[10px] font-bold " + (u.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-500")}
                  >
                    {u.active ? "نشط" : "معطل"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* كتالوج المنتجات (202 منتج) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-extrabold text-slate-800">كتالوج المنتجات ({filteredProds.length})</div>
              {!isManager && <span className="text-[10px] text-slate-400">أسعار التكلفة مخفية (للمدير فقط)</span>}
            </div>
            <input
              value={prodSearch}
              onChange={(e) => setProdSearch(e.target.value)}
              placeholder="بحث في الـ 202 صنف..."
              className="mb-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
            />
            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {filteredProds.map((p) => {
                const a = p.attributes_json ?? {};
                return (
                  <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <div className="font-bold text-slate-800">{p.name}</div>
                      <div className="text-[10px] text-slate-400">{p.category ?? p.default_technique} • {a.min_qty ? `min ${a.min_qty}` : p.unit}</div>
                    </div>
                    {isManager && a.sous_traitant_cost && (
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                        {a.sous_traitant_cost} دج
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* سجل التدقيق */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 text-sm font-extrabold text-slate-800">سجل التدقيق (Audit Log)</div>
            <div className="max-h-80 space-y-1.5 overflow-y-auto">
              {auditLogs.length === 0 && <div className="text-xs text-slate-400">لا توجد تغييرات مسجلة بعد</div>}
              {auditLogs.map((a) => (
                <div key={a.id} className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  <b>{a.table_name}</b> • {a.field}: <span className="text-slate-400">{a.old_value ?? "—"}</span> ← <b>{a.new_value ?? "—"}</b>
                  <div className="text-[10px] text-slate-400">{new Date(a.at).toLocaleString("fr-FR")}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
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

      {/* مودال إضافة صنف مخزون جديد */}
      {newItemOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setNewItemOpen(false)}>
          <form onSubmit={createStockItem} onClick={(e) => e.stopPropagation()} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="text-sm font-extrabold">إضافة صنف مخزون جديد</div>
            <input required value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} placeholder="اسم الصنف (مثال: Plastique blanc 25*35)" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <select value={newItem.family} onChange={(e) => setNewItem({ ...newItem, family: e.target.value })} className="rounded-xl border border-slate-300 px-2 py-2 text-xs">
                {[...SAC_FAMILIES, "encre", "papier", "media", "consommable"].map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
              <input value={newItem.dimension} onChange={(e) => setNewItem({ ...newItem, dimension: e.target.value })} placeholder="المقاس (مثال: 30*40)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <input value={newItem.color} onChange={(e) => setNewItem({ ...newItem, color: e.target.value })} placeholder="اللون (مثال: blanc)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <input type="number" value={newItem.min_qty} onChange={(e) => setNewItem({ ...newItem, min_qty: e.target.value })} placeholder="الحد الأدنى" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div className="flex gap-2">
              <button className="flex-1 rounded-xl bg-slate-900 py-2.5 text-xs font-extrabold text-white">حفظ الصنف</button>
              <button type="button" onClick={() => setNewItemOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">إلغاء</button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
