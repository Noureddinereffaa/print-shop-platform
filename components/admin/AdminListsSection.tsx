"use client";
import { supabase } from "@/lib/supabase";
import { AdminPanelController } from "@/components/admin/useAdminPanel";

export default function AdminListsSection({ ap }: { ap: AdminPanelController }) {
  const {
    channels, onReload, onFlash,
    newChName, setNewChName, newChColor, setNewChColor,
    techList, saveSetting, newTech, setNewTech,
    envList, newEnv, setNewEnv,
    sacFamilies, sacDims, sacColors,
    newSacFamily, setNewSacFamily, newSacDim, setNewSacDim, newSacColor, setNewSacColor,
  } = ap;

  return (
    <>
        <div className="grid gap-4 lg:grid-cols-3">
          {/* القنوات */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">القنوات ({channels.length})</div>
            <div className="mb-3 max-h-64 space-y-1.5 overflow-y-auto">
              {channels.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-2.5 py-1.5 text-xs">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={c.color || "#64748b"}
                      onChange={async (e) => {
                        await supabase.from("channels").update({ color: e.target.value }).eq("id", c.id);
                        onReload();
                      }}
                      className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent"
                      title="تغيير اللون"
                    />
                    <span className={"font-bold " + (!c.active ? "text-slate-400 line-through" : "text-slate-800")}>{c.name}</span>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from("channels").update({ active: !c.active }).eq("id", c.id);
                      onReload();
                    }}
                    className={"rounded-lg px-2 py-0.5 text-[10px] font-bold " + (c.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-500")}
                  >
                    {c.active ? "نشط" : "معطل"}
                  </button>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newChName.trim()) return;
                const { error } = await supabase.from("channels").insert({ name: newChName.trim(), color: newChColor, active: true });
                if (error) onFlash("خطأ: " + error.message);
                else {
                  setNewChName("");
                  onFlash("تمت إضافة القناة ✓");
                  onReload();
                }
              }}
              className="flex gap-1.5"
            >
              <input value={newChName} onChange={(e) => setNewChName(e.target.value)} placeholder="قناة جديدة..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <input type="color" value={newChColor} onChange={(e) => setNewChColor(e.target.value)} className="h-8 w-9 rounded-lg border border-slate-200" />
              <button className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>

          {/* التقنيات Déstiner à */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">التقنيات — Déstiner à ({techList.length})</div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {techList.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                  {t}
                  <button
                    onClick={() => saveSetting("techniques", { options: techList.filter((x) => x !== t) }, "التقنيات")}
                    className="text-slate-400 hover:text-rose-600"
                    title="حذف"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTech.trim() || techList.includes(newTech.trim())) return;
                saveSetting("techniques", { options: [...techList, newTech.trim()] }, "التقنيات");
                setNewTech("");
              }}
              className="flex gap-1.5"
            >
              <input value={newTech} onChange={(e) => setNewTech(e.target.value)} placeholder="تقنية جديدة..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>

          {/* الأعمال الخارجية Envoyer pour */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">إرسال لـ — Envoyer pour ({envList.length})</div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {envList.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                  {t}
                  <button
                    onClick={() => saveSetting("envoyer_pour", { options: envList.filter((x) => x !== t) }, "قائمة الإرسال")}
                    className="text-amber-500 hover:text-rose-600"
                    title="حذف"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newEnv.trim() || envList.includes(newEnv.trim())) return;
                saveSetting("envoyer_pour", { options: [...envList, newEnv.trim()] }, "قائمة الإرسال");
                setNewEnv("");
              }}
              className="flex gap-1.5"
            >
              <input value={newEnv} onChange={(e) => setNewEnv(e.target.value)} placeholder="مورد / ورشة خارجية..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>
        </div>

        {/* إعدادات خيارات Sérigraphie وربط المخزون (النوع، المقاس، لون المنتج) */}
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {/* الأنواع */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">أنواع الأكياس / المنتجات ({sacFamilies.length})</div>
            <div className="mb-3 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
              {sacFamilies.map((f) => (
                <span key={f} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800">
                  {f}
                  <button
                    onClick={() => saveSetting("sac_families", { options: sacFamilies.filter((x) => x !== f) }, "أنواع المنتجات")}
                    className="text-indigo-400 hover:text-rose-600"
                    title="حذف"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = newSacFamily.trim();
                if (!val || sacFamilies.includes(val)) return;
                saveSetting("sac_families", { options: [...sacFamilies, val] }, "أنواع المنتجات");
                setNewSacFamily("");
              }}
              className="flex gap-1.5"
            >
              <input value={newSacFamily} onChange={(e) => setNewSacFamily(e.target.value)} placeholder="نوع جديد (مثال: Cabas)..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>

          {/* المقاسات */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">المقاسات المتاحة ({sacDims.length})</div>
            <div className="mb-3 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
              {sacDims.map((d) => (
                <span key={d} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-bold text-slate-700">
                  {d}
                  <button
                    onClick={() => saveSetting("sac_dims", { options: sacDims.filter((x) => x !== d) }, "المقاسات")}
                    className="text-slate-400 hover:text-rose-600"
                    title="حذف"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = newSacDim.trim();
                if (!val || sacDims.includes(val)) return;
                saveSetting("sac_dims", { options: [...sacDims, val] }, "المقاسات");
                setNewSacDim("");
              }}
              className="flex gap-1.5"
            >
              <input value={newSacDim} onChange={(e) => setNewSacDim(e.target.value)} placeholder="مقاس جديد (مثال: 60*80)..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>

          {/* ألوان المنتجات */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 text-sm font-extrabold text-slate-800">ألوان المنتجات ({sacColors.length})</div>
            <div className="mb-3 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
              {sacColors.map((c) => (
                <span key={c} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
                  {c}
                  <button
                    onClick={() => saveSetting("sac_colors", { options: sacColors.filter((x) => x !== c) }, "ألوان المنتجات")}
                    className="text-emerald-400 hover:text-rose-600"
                    title="حذف"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const val = newSacColor.trim();
                if (!val || sacColors.includes(val)) return;
                saveSetting("sac_colors", { options: [...sacColors, val] }, "ألوان المنتجات");
                setNewSacColor("");
              }}
              className="flex gap-1.5"
            >
              <input value={newSacColor} onChange={(e) => setNewSacColor(e.target.value)} placeholder="لون جديد (مثال: doré)..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">إضافة</button>
            </form>
          </div>
        </div>
    </>
  );
}
