"use client";
import { supabase } from "@/lib/supabase";
import { AdminPanelController } from "@/components/admin/useAdminPanel";

export default function ProductFormModal({ ap }: { ap: AdminPanelController }) {
  const {
    prodFormOpen, setProdFormOpen, prodForm, setProdForm, editProd, isManager,
    techList, onFlash, onReload,
  } = ap;
  if (!prodFormOpen) return null;

  return (
    <>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setProdFormOpen(false)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!prodForm.name.trim()) return;
              const attrs: any = { ...(editProd?.attributes_json ?? {}) };
              if (prodForm.min_qty) attrs.min_qty = Number(prodForm.min_qty);
              else delete attrs.min_qty;
              if (isManager) {
                if (prodForm.sous_traitant_cost) attrs.sous_traitant_cost = Number(prodForm.sous_traitant_cost);
                else delete attrs.sous_traitant_cost;
              }
              const payload = {
                name: prodForm.name.trim(),
                category: prodForm.category.trim() || null,
                default_technique: prodForm.default_technique,
                unit: prodForm.unit.trim() || "pcs",
                attributes_json: attrs,
              };
              const { error } = editProd
                ? await supabase.from("products").update(payload).eq("id", editProd.id)
                : await supabase.from("products").insert(payload);
              if (error) onFlash("خطأ: " + error.message);
              else {
                setProdFormOpen(false);
                onFlash(editProd ? "تم تعديل المنتج ✓" : "تمت إضافة المنتج ✓");
                onReload();
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-4 shadow-xl"
          >
            <div className="text-sm font-extrabold">{editProd ? "تعديل منتج" : "+ إضافة منتج جديد للكتالوج"}</div>
            <input required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} placeholder="اسم المنتج" className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold" />
            <div className="grid grid-cols-2 gap-2">
              <input value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })} placeholder="الفئة (Category)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <select value={prodForm.default_technique} onChange={(e) => setProdForm({ ...prodForm, default_technique: e.target.value })} className="rounded-xl border border-slate-300 bg-white px-2 py-2 text-xs">
                {(techList.length ? techList : ["Impression", "Sérigraphie", "UV", "Offset"]).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <input value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })} placeholder="الوحدة (pcs)" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              <input type="number" value={prodForm.min_qty} onChange={(e) => setProdForm({ ...prodForm, min_qty: e.target.value })} placeholder="الحد الأدنى للكمية" className="rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              {isManager && (
                <input type="number" step="any" value={prodForm.sous_traitant_cost} onChange={(e) => setProdForm({ ...prodForm, sous_traitant_cost: e.target.value })} placeholder="سعر التكلفة (دج) — للمدير فقط" className="col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-xs" />
              )}
            </div>
            <div className="flex gap-2">
              <button className="flex-1 rounded-xl bg-rose-600 py-2 text-xs font-extrabold text-white">حفظ</button>
              <button type="button" onClick={() => setProdFormOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold">إلغاء</button>
            </div>
          </form>
        </div>
    </>
  );
}
