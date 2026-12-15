"use client";
// components/OrderBoard.tsx — لوحة الطلبات اليومية الحية (تُستخدم لـ Impression وSérigraphie)
// Etat بضغطة واحدة + سجل الحالة والإشعارات تحدث تلقائياً من Triggers قاعدة البيانات
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const ETAT_FLOW: Record<string, string> = {
  en_attente: "en_cours",
  en_cours: "finie",
  finie: "finie",
  annule: "annule",
};
const ETAT_STYLE: Record<string, string> = {
  en_attente: "bg-slate-100 text-slate-600",
  en_cours: "bg-amber-100 text-amber-800",
  finie: "bg-emerald-100 text-emerald-700",
  annule: "bg-rose-50 text-rose-400 line-through",
};
const ETAT_LABEL: Record<string, string> = {
  en_attente: "في الانتظار",
  en_cours: "قيد العمل",
  finie: "منتهي ✓",
  annule: "ملغى",
};

export default function OrderBoard({ origin }: { origin: "impression" | "serigraphie" }) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setErr("");
    let q = supabase
      .from("orders")
      .select("id, order_no, date, priority, etat, customers(name), channels(name, color), order_lines(*)")
      .eq("date", date)
      .eq("archived", false)
      .order("order_no");
    const { data, error } = await q;
    if (error) setErr(error.message);
    let list = data ?? [];
    if (origin === "serigraphie")
      list = list
        .map((o: any) => ({ ...o, order_lines: (o.order_lines ?? []).filter((l: any) => l.technique === "Sérigraphie" || l.origin === "serigraphie") }))
        .filter((o: any) => o.order_lines.length > 0);
    setOrders(list);
    setLoading(false);
  }, [date, origin]);

  useEffect(() => { load(); }, [load]);

  // تحديث حي: أي تغيير من آخر يظهر فوراً
  useEffect(() => {
    const ch = supabase.channel("orders-live")
      .on("postgres_changes",
        { event: "*", schema: "public", table: "order_lines" },
        () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const cycleEtat = async (line: any) => {
    const next = ETAT_FLOW[line.etat];
    if (!next || next === line.etat) return;
    await supabase.from("order_lines").update({ etat: next }).eq("id", line.id);
  };
  const cancelLine = async (line: any) => {
    await supabase.from("order_lines").update({ etat: line.etat === "annule" ? "en_attente" : "annule" }).eq("id", line.id);
  };

  const shiftDate = (d: number) => {
    const dt = new Date(date + "T12:00:00");
    dt.setDate(dt.getDate() + d);
    setDate(dt.toISOString().slice(0, 10));
  };

  return (
    <main className="mx-auto max-w-3xl px-3 pb-24 py-4 sm:px-6">
      {/* التاريخ + التنقل */}
      <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-2">
        <button onClick={() => shiftDate(-1)} className="rounded-xl px-4 py-2 text-lg text-slate-500 hover:bg-slate-100">›</button>
        <div className="text-center">
          <div className="text-sm font-bold">{date === new Date().toISOString().slice(0, 10) ? "اليوم" : date}</div>
          <div className="text-xs text-slate-400">{orders.length} طلب</div>
        </div>
        <button onClick={() => shiftDate(1)} className="rounded-xl px-4 py-2 text-lg text-slate-500 hover:bg-slate-100">‹</button>
      </div>

      {err && <div className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</div>}
      {loading && <div className="py-10 text-center text-slate-400">جارٍ التحميل…</div>}
      {!loading && orders.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">
          لا طلبات في هذا اليوم
        </div>
      )}

      {orders.map((o: any) => (
        <section key={o.id} className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between px-3 py-2" style={{ background: (o.channels?.color ?? "#94a3b8") + "22" }}>
            <div>
              <span className="text-sm font-bold">{o.order_no}</span>
              <span className="mx-2 text-sm text-slate-600">{o.customers?.name}</span>
              {o.priority === "urgent" && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">Urgent</span>}
            </div>
            <span className="text-xs" style={{ color: o.channels?.color }}>{o.channels?.name}</span>
          </div>
          {o.order_lines.map((l: any) => (
            <div key={l.id} className="flex items-center gap-2 border-t border-slate-100 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className={"truncate text-sm font-semibold " + (l.etat === "finie" ? "text-slate-400 line-through" : "text-slate-800")}>
                  {l.article_text}
                </div>
                <div className="text-xs text-slate-400">
                  × {l.quantite} • {l.technique}
                  {l.attributes?.envoyer_pour ? ` • → ${l.attributes.envoyer_pour}` : ""}
                  {l.remarque ? ` • 📝 ${l.remarque}` : ""}
                </div>
              </div>
              <button onClick={() => cycleEtat(l)}
                className={"shrink-0 rounded-full px-3 py-1.5 text-xs font-bold " + ETAT_STYLE[l.etat]}>
                {l.etat === "annule" ? "استعادة" : ETAT_LABEL[l.etat] + " →"}
              </button>
              <button onClick={() => cancelLine(l)}
                className="shrink-0 text-xs text-slate-300 hover:text-rose-500">✕</button>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
