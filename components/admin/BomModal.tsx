"use client";
import { useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { fmtNum } from "@/lib/shop";
import { AdminPanelController } from "@/components/admin/useAdminPanel";
import { CONS_TYPES } from "@/components/admin/adminConstants";

export default function BomModal({ ap }: { ap: AdminPanelController }) {
  const {
    bomProd, setBomProd, bomLines, stock, openBomModal,
    bomVerId, newBom, setNewBom, onFlash, loadSettingsAndExtra,
  } = ap;
  const [stockFilter, setStockFilter] = useState("");
  const [previewQty, setPreviewQty] = useState("100");

  const filteredStock = useMemo(() => {
    const q = stockFilter.trim().toLowerCase();
    return stock.filter((s) => !q || `${s.name} ${s.attributes?.family ?? ""} ${s.attributes?.dimension ?? ""}`.toLowerCase().includes(q));
  }, [stock, stockFilter]);

  if (!bomProd) return null;

  const pQty = Math.max(1, Number(previewQty) || 100);
  const calcNeed = (bl: any) => {
    const v = Number(bl.value ?? 1);
    const w = 1 + Number(bl.waste_pct ?? 0) / 100;
    if (bl.consumption_type === "fixed") return v * w;
    if (bl.consumption_type === "per_sheet") return Math.ceil(pQty / Math.max(1, v)) * w;
    return v * pQty * w;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[1px]" onClick={() => setBomProd(null)}>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <div className="text-sm font-extrabold text-slate-900">🧪 وصفة الاستهلاك التلقائي (BOM): {bomProd.name}</div>
            <div className="text-[11px] text-slate-500">ربط المنتج بخامات المخزون لحساب الاستهلاك والخصم التلقائي عند التشغيل</div>
          </div>
          <button onClick={() => setBomProd(null)} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-slate-100">✕</button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* معاينة الاستهلاك لطلب افتراضي */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5">
            <span className="font-extrabold text-indigo-900">🧮 حاسبة المعاينة الفورية:</span>
            <label className="flex items-center gap-2 font-bold text-indigo-800">
              <span>إذا طلب الزبون</span>
              <input
                type="number"
                min="1"
                value={previewQty}
                onChange={(e) => setPreviewQty(e.target.value)}
                className="w-20 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-center font-mono font-extrabold text-slate-900"
              />
              <span>{bomProd.unit ?? "قطعة"}</span>
            </label>
          </div>

          {/* الخامات المضافة حالياً */}
          <div className="space-y-2">
            <div className="font-extrabold text-slate-700">الخامات المرتبطة بالمنتج ({bomLines.length})</div>
            {bomLines.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-400">
                لا توجد مواد مضافة في الوصفة بعد — أضف خامات من النموذج بالأسفل
              </div>
            )}
            {bomLines.map((bl) => {
              const st = stock.find((s) => s.id === bl.stock_item_id);
              const need = calcNeed(bl);
              const low = st ? st.available < need : false;
              const consLabel = CONS_TYPES.find((c) => c.id === bl.consumption_type)?.label ?? bl.consumption_type;
              return (
                <div key={bl.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                  <div>
                    <div className="font-extrabold text-slate-900">{st?.name ?? bl.stock_item_id}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {consLabel} • المعامل: <b>{bl.value}</b> • الهدر: <b>{bl.waste_pct}%</b>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={"rounded-lg px-2 py-1 font-mono text-[11px] font-extrabold " + (low ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-800")}>
                      يُخصم: {fmtNum(Number(need.toFixed(2)))} {st?.unit ?? ""}
                    </span>
                    {st && (
                      <span className="font-mono text-[10px] text-slate-400">
                        (متاح: {fmtNum(st.available)})
                      </span>
                    )}
                    <button
                      onClick={async () => {
                        await supabase.from("bom_lines").delete().eq("id", bl.id);
                        onFlash("تمت إزالة الخامة من الوصفة ✓");
                        await Promise.all([openBomModal(bomProd), loadSettingsAndExtra()]);
                      }}
                      className="rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-100"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* إضافة خامة جديدة */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!bomVerId || !newBom.stock_item_id) return;
              await supabase.from("bom_lines").insert({
                bom_version_id: bomVerId,
                stock_item_id: newBom.stock_item_id,
                consumption_type: newBom.consumption_type,
                value: Number(newBom.value) || 1,
                waste_pct: Number(newBom.waste_pct) || 0,
              });
              onFlash("تمت إضافة المادة للوصفة ✓");
              await Promise.all([openBomModal(bomProd), loadSettingsAndExtra()]);
            }}
            className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5"
          >
            <div className="font-extrabold text-slate-800">+ إضافة خامة مخزون للوصفة</div>
            <input
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
              placeholder="🔍 ابحث في خامات المخزون (حبر، ورق، كيس 30*40...)"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-400"
            />
            <div className="grid gap-2 sm:grid-cols-12">
              <select
                value={newBom.stock_item_id}
                onChange={(e) => setNewBom({ ...newBom, stock_item_id: e.target.value })}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold sm:col-span-6"
              >
                {filteredStock.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — متاح: {fmtNum(s.available)} {s.unit}
                  </option>
                ))}
              </select>
              <select
                value={newBom.consumption_type}
                onChange={(e) => setNewBom({ ...newBom, consumption_type: e.target.value })}
                className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs sm:col-span-3"
              >
                {CONS_TYPES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <div className="flex gap-1.5 sm:col-span-3">
                <input
                  type="number"
                  step="any"
                  value={newBom.value}
                  onChange={(e) => setNewBom({ ...newBom, value: e.target.value })}
                  placeholder="القيمة"
                  title="معامل الاستهلاك"
                  className="w-1/2 rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-bold"
                />
                <input
                  type="number"
                  step="any"
                  value={newBom.waste_pct}
                  onChange={(e) => setNewBom({ ...newBom, waste_pct: e.target.value })}
                  placeholder="هدر%"
                  title="نسبة الهدر %"
                  className="w-1/2 rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs font-bold"
                />
              </div>
            </div>
            <button className="w-full rounded-xl bg-slate-900 py-2 text-xs font-extrabold text-white hover:bg-slate-800">
              + إضافة الخامة للوصفة
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
