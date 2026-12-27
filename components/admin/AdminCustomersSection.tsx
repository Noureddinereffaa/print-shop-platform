"use client";
import { supabase } from "@/lib/supabase";
import { AdminPanelController } from "@/components/admin/useAdminPanel";

export default function AdminCustomersSection({ ap }: { ap: AdminPanelController }) {
  const {
    custQuery, setCustQuery, newCust, setNewCust, onFlash, loadCustomers, customers,
    editCustId, setEditCustId, editCustForm, setEditCustForm,
    archivedOrders, loadSettingsAndExtra,
  } = ap;

  return (
    <>
        <div className="grid gap-4 lg:grid-cols-2">
          {/* العملاء */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm font-extrabold text-slate-800">قاعدة العملاء</div>
            <div className="relative flex gap-2">
              <input value={custQuery} onChange={(e) => setCustQuery(e.target.value)} placeholder="🔍 ابحث باسم العميل..." className="flex-1 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-7 text-xs outline-none focus:border-rose-400 focus:bg-white" />
              {custQuery && (
                <button type="button" onClick={() => setCustQuery("")} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 hover:text-slate-700" title="مسح البحث">
                  ✕
                </button>
              )}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newCust.name.trim()) return;
                await supabase.from("customers").insert({ name: newCust.name.trim(), phone: newCust.phone.trim() || null });
                setNewCust({ name: "", phone: "" });
                onFlash("تمت إضافة العميل ✓");
                loadCustomers(custQuery);
              }}
              className="flex gap-1.5"
            >
              <input value={newCust.name} onChange={(e) => setNewCust({ ...newCust, name: e.target.value })} placeholder="عميل جديد..." className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <input value={newCust.phone} onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })} placeholder="الهاتف..." className="w-28 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs" />
              <button className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white">+ إضافة</button>
            </form>
            <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
              {customers.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-400">لا توجد نتائج مطابقة</div>
              )}
              {customers.map((c) => (
                <div key={c.id} className="py-2 text-xs">
                  {editCustId === c.id ? (
                    <div className="flex flex-wrap gap-1.5">
                      <input value={editCustForm.name} onChange={(e) => setEditCustForm({ ...editCustForm, name: e.target.value })} className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs" />
                      <input value={editCustForm.phone} onChange={(e) => setEditCustForm({ ...editCustForm, phone: e.target.value })} placeholder="هاتف" className="w-28 rounded border border-slate-300 px-2 py-1 text-xs" />
                      <button
                        onClick={async () => {
                          await supabase.from("customers").update({ name: editCustForm.name.trim(), phone: editCustForm.phone.trim() || null, notes: editCustForm.notes.trim() || null }).eq("id", c.id);
                          setEditCustId(null);
                          onFlash("تم تحديث العميل ✓");
                          loadCustomers(custQuery);
                        }}
                        className="rounded bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white"
                      >
                        حفظ
                      </button>
                      <button onClick={() => setEditCustId(null)} className="text-slate-400">إلغاء</button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-800">{c.name}</span>
                        {c.phone && <span className="mr-2 font-mono text-[11px] text-slate-500">{c.phone}</span>}
                      </div>
                      <button
                        onClick={() => {
                          setEditCustId(c.id);
                          setEditCustForm({ name: c.name, phone: c.phone ?? "", notes: c.notes ?? "" });
                        }}
                        className="rounded border border-slate-200 px-2 py-0.5 text-[10px] text-slate-600 hover:border-rose-400"
                      >
                        تعديل
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* الطلبات المؤرشفة */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm font-extrabold text-slate-800">الطلبات المؤرشفة ({archivedOrders.length})</div>
            <div className="max-h-96 space-y-1.5 overflow-y-auto">
              {archivedOrders.length === 0 && <div className="text-xs text-slate-400">لا توجد طلبات مؤرشفة حالياً</div>}
              {archivedOrders.map((o) => (
                <div key={o.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{o.customers?.name} — {o.channels?.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">{o.order_no} • {o.date}</div>
                  </div>
                  <button
                    onClick={async () => {
                      await supabase.from("orders").update({ archived: false }).eq("id", o.id);
                      onFlash("تمت استعادة الطلب ✓");
                      loadSettingsAndExtra();
                    }}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white"
                  >
                    استعادة ↺
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
    </>
  );
}
