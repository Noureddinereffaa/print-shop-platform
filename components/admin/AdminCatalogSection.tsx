"use client";
import { fmtNum, getDestinationStyle } from "@/lib/shop";
import { AdminPanelController } from "@/components/admin/useAdminPanel";

export default function AdminCatalogSection({ ap }: { ap: AdminPanelController }) {
  const {
    products, filteredProds, isManager,
    prodSearch, setProdSearch,
    prodTechFilter, setProdTechFilter,
    prodCatFilter, setProdCatFilter,
    prodBomFilter, setProdBomFilter,
    bomCountMap, prodCategories, bomStats,
    techList, setEditProd, setProdForm, setProdFormOpen, openBomModal,
  } = ap;

  const hasFilter = Boolean(prodSearch || prodTechFilter !== "all" || prodCatFilter !== "all" || prodBomFilter !== "all");

  return (
    <div className="space-y-4">
      {/* بطاقات ملخص الكتالوج وBOM */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="text-2xl font-black tabular-nums text-slate-900">{fmtNum(bomStats.total)}</div>
          <div className="mt-0.5 text-xs font-bold text-slate-500">إجمالي المنتجات</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 shadow-sm">
          <div className="text-2xl font-black tabular-nums text-emerald-800">{fmtNum(bomStats.withBom)}</div>
          <div className="mt-0.5 text-xs font-bold text-emerald-700">مربوطة بوصفة BOM</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 shadow-sm">
          <div className="text-2xl font-black tabular-nums text-amber-800">{fmtNum(bomStats.withoutBom)}</div>
          <div className="mt-0.5 text-xs font-bold text-amber-700">بدون وصفة BOM</div>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3.5 shadow-sm">
          <div className="text-2xl font-black tabular-nums text-indigo-800">{fmtNum(bomStats.categories)}</div>
          <div className="mt-0.5 text-xs font-bold text-indigo-700">الفئات النشطة</div>
        </div>
      </div>

      {/* شريط الفلاتر والبحث والإضافة */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-extrabold text-slate-800">
              كتالوج المنتجات ووصفات الاستهلاك BOM ({filteredProds.length} من {products.length})
            </div>
            {!isManager && (
              <div className="text-[11px] text-slate-400">أسعار التكلفة مخفية — سجّل الدخول بحساب المدير لتعديل الأسعار</div>
            )}
          </div>
          <button
            onClick={() => {
              setEditProd(null);
              setProdForm({
                name: "",
                category: "Impression",
                default_technique: techList[0] ?? "Impression",
                unit: "pcs",
                min_qty: "",
                sous_traitant_cost: "",
              });
              setProdFormOpen(true);
            }}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700"
          >
            + منتج جديد
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <input
              value={prodSearch}
              onChange={(e) => setProdSearch(e.target.value)}
              placeholder={`🔍 بحث في ${products.length} منتج (الاسم، الفئة، التقنية)...`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-7 text-xs outline-none focus:border-rose-400 focus:bg-white"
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

          <select
            value={prodTechFilter}
            onChange={(e) => setProdTechFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="all">كل التقنيات</option>
            {(techList.length ? techList : ["Impression", "Sérigraphie", "UV", "Offset"]).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>

          <select
            value={prodCatFilter}
            onChange={(e) => setProdCatFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="all">كل الفئات</option>
            {prodCategories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={prodBomFilter}
            onChange={(e) => setProdBomFilter(e.target.value as any)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
          >
            <option value="all">كل حالات BOM</option>
            <option value="with_bom">🧪 لها وصفة BOM ({bomStats.withBom})</option>
            <option value="without_bom">⚪ بدون BOM ({bomStats.withoutBom})</option>
          </select>

          {hasFilter && (
            <button
              type="button"
              onClick={() => {
                setProdSearch("");
                setProdTechFilter("all");
                setProdCatFilter("all");
                setProdBomFilter("all");
              }}
              className="rounded-xl bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100"
            >
              مسح ✕
            </button>
          )}
        </div>

        {/* جدول الكتالوج الاحترافي */}
        <div className="max-h-[540px] overflow-auto rounded-xl border border-slate-200">
          <table className="w-full text-right text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-slate-200 bg-slate-900 text-[11px] font-bold text-white">
                <th className="px-3 py-2.5">المنتج</th>
                <th className="px-3 py-2.5">الفئة</th>
                <th className="px-3 py-2.5">التقنية الافتراضية</th>
                <th className="px-3 py-2.5">الوحدة / الحد الأدنى</th>
                <th className="px-3 py-2.5">حالة وصفة BOM</th>
                {isManager && <th className="px-3 py-2.5">التكلفة</th>}
                <th className="px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProds.length === 0 && (
                <tr>
                  <td colSpan={isManager ? 7 : 6} className="py-10 text-center text-xs font-semibold text-slate-400">
                    لا توجد منتجات مطابقة للفلاتر الحالية
                  </td>
                </tr>
              )}
              {filteredProds.map((p) => {
                const a = p.attributes_json ?? {};
                const bCount = bomCountMap[p.id] ?? 0;
                return (
                  <tr key={p.id} className="transition hover:bg-slate-50/80">
                    <td className="px-3 py-2 font-bold text-slate-900">{p.name}</td>
                    <td className="px-3 py-2 text-slate-600">{p.category ?? "عام"}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${getDestinationStyle(p.default_technique)}`}>
                        {p.default_technique ?? "Impression"}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                      {p.unit ?? "pcs"}
                      {a.min_qty ? <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold">min {a.min_qty}</span> : null}
                    </td>
                    <td className="px-3 py-2">
                      {bCount > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                          ✓ {bCount} خامات
                        </span>
                      ) : (
                        <span className="inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                          بدون وصفة
                        </span>
                      )}
                    </td>
                    {isManager && (
                      <td className="px-3 py-2 font-mono text-[11px] font-bold text-slate-700">
                        {a.sous_traitant_cost ? `${fmtNum(a.sous_traitant_cost)} دج` : "—"}
                      </td>
                    )}
                    <td className="px-3 py-2 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openBomModal(p)}
                          className={
                            "rounded-lg px-2.5 py-1 text-[11px] font-bold transition " +
                            (bCount > 0
                              ? "bg-indigo-600 text-white hover:bg-indigo-700"
                              : "bg-indigo-50 text-indigo-700 hover:bg-indigo-100")
                          }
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
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:border-rose-400 hover:text-rose-700"
                        >
                          ✏️ تعديل
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
