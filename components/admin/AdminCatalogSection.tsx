"use client";
import { fmtNum } from "@/lib/shop";
import { AdminPanelController } from "@/components/admin/useAdminPanel";

export default function AdminCatalogSection({ ap }: { ap: AdminPanelController }) {
  const {
    filteredProds, isManager, prodSearch, setProdSearch, techList,
    setEditProd, setProdForm, setProdFormOpen, openBomModal,
  } = ap;

  return (
    <>
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-extrabold text-slate-800">كتالوج المنتجات ووصفات الاستهلاك BOM ({filteredProds.length})</div>
              {!isManager && <div className="text-[11px] text-slate-400">أسعار التكلفة مخفية — سجّل الدخول بحساب المدير لتعديل الأسعار</div>}
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <input
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="🔍 بحث في الـ 202+ منتج..."
                  className="w-60 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-7 text-xs outline-none focus:border-rose-400 focus:bg-white"
                />
                {prodSearch && (
                  <button
                    type="button"
                    onClick={() => setProdSearch("")}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 hover:text-slate-700"
                    title="مسح البحث"
                  >
                    ✕
                  </button>
                )}
              </div>
              <button
                onClick={() => {
                  setEditProd(null);
                  setProdForm({ name: "", category: "Impression", default_technique: techList[0] ?? "Impression", unit: "pcs", min_qty: "", sous_traitant_cost: "" });
                  setProdFormOpen(true);
                }}
                className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700"
              >
                + منتج جديد
              </button>
            </div>
          </div>

          <div className="max-h-[480px] overflow-y-auto divide-y divide-slate-100">
            {filteredProds.length === 0 && (
              <div className="py-10 text-center text-xs font-semibold text-slate-400">
                لا توجد منتجات مطابقة لبحثك «{prodSearch}»
              </div>
            )}
            {filteredProds.map((p) => {
              const a = p.attributes_json ?? {};
              return (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{p.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {p.category ?? "عام"} • {p.default_technique} • {a.min_qty ? `min ${a.min_qty}` : p.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isManager && a.sous_traitant_cost && (
                      <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-[11px] font-bold text-slate-700">
                        {fmtNum(a.sous_traitant_cost)} دج
                      </span>
                    )}
                    <button
                      onClick={() => openBomModal(p)}
                      className="rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      🧪 وصفة BOM
                    </button>
                    <button
                      onClick={() => {
                        setEditProd(p);
                        setProdForm({
                          name: p.name,
                          category: p.category ?? "Impression",
                          default_technique: p.default_technique ?? "Impression",
                          unit: p.unit ?? "pcs",
                          min_qty: a.min_qty ? String(a.min_qty) : "",
                          sous_traitant_cost: a.sous_traitant_cost ? String(a.sous_traitant_cost) : "",
                        });
                        setProdFormOpen(true);
                      }}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:border-rose-400"
                    >
                      تعديل
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
    </>
  );
}
