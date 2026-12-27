"use client";
import { supabase } from "@/lib/supabase";
import { AdminPanelController } from "@/components/admin/useAdminPanel";
import { CONS_TYPES } from "@/components/admin/adminConstants";

export default function BomModal({ ap }: { ap: AdminPanelController }) {
  const {
    bomProd, setBomProd, bomLines, stock, openBomModal,
    bomVerId, newBom, setNewBom, onFlash,
  } = ap;
  if (!bomProd) return null;

  return (
    <>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setBomProd(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <div className="text-sm font-extrabold">وصفة الاستهلاك (BOM): {bomProd.name}</div>
                <div className="text-[11px] text-slate-400">ربط المنتج بخامات المخزون لحساب الاستهلاك التلقائي</div>
              </div>
              <button onClick={() => setBomProd(null)} className="text-sm text-slate-400">✕</button>
            </div>

            <div className="max-h-52 space-y-1.5 overflow-y-auto">
              {bomLines.length === 0 && <div className="rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-400">لا توجد مواد مضافة في الوصفة بعد</div>}
              {bomLines.map((bl) => {
                const st = stock.find((s) => s.id === bl.stock_item_id);
                return (
                  <div key={bl.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-800">{st?.name ?? bl.stock_item_id}</span>
                      <span className="mr-2 text-[11px] text-slate-500">
                        {bl.consumption_type} • القيمة: {bl.value} • هدر: {bl.waste_pct}%
                      </span>
                    </div>
                    <button
                      onClick={async () => {
                        await supabase.from("bom_lines").delete().eq("id", bl.id);
                        openBomModal(bomProd);
                      }}
                      className="text-rose-600 hover:underline"
                    >
                      حذف
                    </button>
                  </div>
                );
              })}
            </div>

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
                openBomModal(bomProd);
              }}
              className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3"
            >
              <select value={newBom.stock_item_id} onChange={(e) => setNewBom({ ...newBom, stock_item_id: e.target.value })} className="col-span-2 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs">
                {stock.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.unit})</option>)}
              </select>
              <select value={newBom.consumption_type} onChange={(e) => setNewBom({ ...newBom, consumption_type: e.target.value })} className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs">
                {CONS_TYPES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <div className="flex gap-1.5">
                <input type="number" step="any" value={newBom.value} onChange={(e) => setNewBom({ ...newBom, value: e.target.value })} placeholder="القيمة" className="w-1/2 rounded-xl border border-slate-300 px-2 py-2 text-xs" />
                <input type="number" step="any" value={newBom.waste_pct} onChange={(e) => setNewBom({ ...newBom, waste_pct: e.target.value })} placeholder="هدر%" className="w-1/2 rounded-xl border border-slate-300 px-2 py-2 text-xs" />
              </div>
              <button className="col-span-2 rounded-xl bg-slate-900 py-2 text-xs font-extrabold text-white">+ إضافة للوصفة</button>
            </form>
          </div>
        </div>
    </>
  );
}
