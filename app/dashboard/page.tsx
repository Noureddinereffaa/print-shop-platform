"use client";
// app/dashboard/page.tsx — المخزون الحقيقي: الأرصدة من دفتر الحركات + تنبيهات الحدود + حركة سريعة
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Row = {
  item_id: string; name: string; unit: string; min_qty: number;
  on_hand_qty: number | null; reserved_qty: number | null;
};

export default function DashboardPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [moveFor, setMoveFor] = useState<Row | null>(null);
  const [dir, setDir] = useState<"in" | "out" | "adjust">("in");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("stock_items")
      .select("id, name, unit, min_qty, balances:on_hand(on_hand_qty), reserved:stock_reserved(reserved_qty)");
    // fallback بسيط: الأرصدة من العرض stock_balances
    if (error || !data) {
      const [items, bal, res] = await Promise.all([
        supabase.from("stock_items").select("id, name, unit, min_qty"),
        supabase.from("stock_balances").select("item_id, on_hand_qty"),
        supabase.from("stock_reserved").select("item_id, reserved_qty"),
      ]);
      const bMap = new Map((bal.data ?? []).map((b: any) => [b.item_id, b.on_hand_qty]));
      const rMap = new Map((res.data ?? []).map((r: any) => [r.item_id, r.reserved_qty]));
      setRows((items.data ?? []).map((i: any) => ({
        item_id: i.id, name: i.name, unit: i.unit, min_qty: Number(i.min_qty),
        on_hand_qty: bMap.get(i.id) ?? 0, reserved_qty: rMap.get(i.id) ?? 0,
      })));
    } else {
      setRows((data as any).map((x: any) => ({
        item_id: x.id, name: x.name, unit: x.unit, min_qty: Number(x.min_qty),
        on_hand_qty: x.balances?.[0]?.on_hand_qty ?? 0,
        reserved_qty: x.reserved?.[0]?.reserved_qty ?? 0,
      })));
    }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const saveMove = async () => {
    if (!moveFor || !(Number(qty) > 0)) return;
    setSaving(true); setErr("");
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("stock_moves").insert({
      item_id: moveFor.item_id,
      direction: dir,
      qty: Number(qty),
      reason: reason.trim() || (dir === "in" ? "Stock initial" : dir === "out" ? "Sortie" : "Inventaire"),
      user_id: user?.id ?? null,
    });
    setSaving(false);
    if (error) { setErr(error.message); return; }
    setMoveFor(null); setQty(""); setReason("");
    load();
  };

  const low = rows.filter((r) => Number(r.on_hand_qty ?? 0) < r.min_qty);

  return (
    <main className="mx-auto max-w-3xl px-3 pb-24 py-4 sm:px-6">
      <h1 className="mb-1 text-xl font-bold">المخزون</h1>
      <p className="mb-4 text-xs text-slate-500">الرصيد يُحسب من دفتر الحركات دائماً — لا تعديل مباشر</p>

      {low.length > 0 && (
        <div className="mb-4 rounded-2xl bg-rose-50 p-3 text-sm text-rose-700">
          ⚠️ {low.length} صنف تحت الحد الأدنى: {low.map((l) => l.name).join("، ")}
        </div>
      )}
      {err && <div className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</div>}

      {loading && <div className="py-10 text-center text-slate-400">جارٍ التحميل…</div>}

      <div className="space-y-2">
        {rows.map((r) => {
          const onHand = Number(r.on_hand_qty ?? 0);
          const isLow = onHand < r.min_qty;
          return (
            <button key={r.item_id} onClick={() => { setMoveFor(r); setDir("in"); }}
              className={"flex w-full items-center justify-between rounded-2xl border bg-white px-4 py-3 text-right " + (isLow ? "border-rose-300" : "border-slate-200")}>
              <div>
                <div className="text-sm font-bold text-slate-800">{r.name}</div>
                <div className="text-xs text-slate-400">الحد الأدنى {r.min_qty} {r.unit}{r.reserved_qty ? ` • محجوز ${r.reserved_qty}` : ""}</div>
              </div>
              <div className={"text-2xl font-black " + (isLow ? "text-rose-600" : "text-slate-800")}>
                {onHand}<span className="ms-1 text-xs font-normal text-slate-400">{r.unit}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* نافذة الحركة السريعة */}
      {moveFor && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40" onClick={() => setMoveFor(null)}>
          <div className="w-full rounded-t-3xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-3 text-lg font-bold">{moveFor.name}</h3>
            <div className="mb-3 grid grid-cols-3 gap-2">
              {([["in", "دخول"], ["out", "خروج"], ["adjust", "جرد"]] as const).map(([d, lbl]) => (
                <button key={d} onClick={() => setDir(d)}
                  className={"rounded-xl py-2.5 text-sm font-bold " + (dir === d ? "bg-rose-600 text-white" : "bg-slate-100 text-slate-600")}>
                  {lbl}
                </button>
              ))}
            </div>
            <input type="number" min={0} step="any" value={qty} onChange={(e) => setQty(e.target.value)}
              placeholder={"الكمية (" + moveFor.unit + ")"} className="mb-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            <input value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder="السبب (اختياري)" className="mb-3 w-full rounded-xl border border-slate-300 px-3 py-3" />
            <button onClick={saveMove} disabled={saving || !(Number(qty) > 0)}
              className="w-full rounded-2xl bg-rose-600 py-4 text-lg font-bold text-white disabled:opacity-40">
              {saving ? "جارٍ التسجيل…" : "تسجيل الحركة"}
            </button>
            <p className="mt-2 text-center text-xs text-slate-400">كل حركة تُسجل باسمك في الدفتر ولا تُحذف</p>
          </div>
        </div>
      )}
    </main>
  );
}
