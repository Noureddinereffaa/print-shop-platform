"use client";
import { AdminPanelController } from "@/components/admin/useAdminPanel";

export default function AdminSystemSection({ ap }: { ap: AdminPanelController }) {
  const {
    shopCfg, setShopCfg, orderCfg, setOrderCfg, stockCfg, setStockCfg, saveSetting,
    notifyCfg, setNotifyCfg, newPhone, setNewPhone, onFlash,
    filteredAudit, auditFilter, setAuditFilter,
  } = ap;

  return (
    <>
        <div className="grid gap-4 lg:grid-cols-2">
          {/* إعدادات المطبعة والترقيم والمخزون */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm font-extrabold text-slate-800">إعدادات المطبعة والترقيم والمخزون</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">اسم المطبعة</label>
                <input value={shopCfg.name ?? ""} onChange={(e) => setShopCfg({ ...shopCfg, name: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">بادئة رقم الطلب (Prefix)</label>
                <input value={orderCfg.prefix ?? "CMD"} onChange={(e) => setOrderCfg({ ...orderCfg, prefix: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-mono" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-500">الحد الأدنى الافتراضي للمخزون</label>
                <input type="number" value={stockCfg.default_min ?? 0} onChange={(e) => setStockCfg({ ...stockCfg, default_min: Number(e.target.value) })} className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs" />
              </div>
              <label className="flex items-center gap-2 pt-5 text-xs font-bold text-slate-700">
                <input type="checkbox" checked={Boolean(stockCfg.adjust_requires_reason)} onChange={(e) => setStockCfg({ ...stockCfg, adjust_requires_reason: e.target.checked })} className="accent-rose-600" />
                إلزام ذكر السبب عند الجرد
              </label>
            </div>
            <button
              onClick={async () => {
                await Promise.all([
                  saveSetting("shop", shopCfg, "إعدادات المحل"),
                  saveSetting("order_no", orderCfg, "الترقيم"),
                  saveSetting("stock_alerts", stockCfg, "تنبيهات المخزون"),
                ]);
              }}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white"
            >
              حفظ إعدادات النظام
            </button>
          </div>

          {/* إعدادات الإشعارات والواتساب */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-sm font-extrabold text-slate-800">الإشعارات وجسر الواتساب</div>
            <div className="flex flex-wrap gap-2 text-xs">
              {[
                { k: "order_created", l: "عند إنشاء طلب" },
                { k: "line_finished", l: "عند انتهاء صنف (Finie)" },
                { k: "stock_low", l: "عند نقص المخزون" },
              ].map((ev) => {
                const active = (notifyCfg.notify_on ?? []).includes(ev.k);
                return (
                  <button
                    key={ev.k}
                    type="button"
                    onClick={() => {
                      const cur = new Set(notifyCfg.notify_on ?? []);
                      if (cur.has(ev.k)) cur.delete(ev.k);
                      else cur.add(ev.k);
                      setNotifyCfg({ ...notifyCfg, notify_on: Array.from(cur) });
                    }}
                    className={"rounded-full border px-3 py-1 font-bold " + (active ? "border-emerald-600 bg-emerald-50 text-emerald-800" : "border-slate-200 text-slate-500")}
                  >
                    {active ? "✓ " : ""}{ev.l}
                  </button>
                );
              })}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-500">أرقام واتساب المستلمة للإشعارات</label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {(notifyCfg.whatsapp_phones ?? []).map((p: string) => (
                  <span key={p} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs">
                    {p}
                    <button onClick={() => setNotifyCfg({ ...notifyCfg, whatsapp_phones: notifyCfg.whatsapp_phones.filter((x: string) => x !== p) })} className="text-rose-500">✕</button>
                  </span>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} placeholder="213555..." className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-xs" />
                <button
                  type="button"
                  onClick={() => {
                    if (!newPhone.trim()) return;
                    setNotifyCfg({ ...notifyCfg, whatsapp_phones: [...(notifyCfg.whatsapp_phones ?? []), newPhone.trim()] });
                    setNewPhone("");
                  }}
                  className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold"
                >
                  + رقم
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button onClick={() => saveSetting("notify", notifyCfg, "الإشعارات")} className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white">
                حفظ الإشعارات
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/notify", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ to: "all", body: "اختبار إشعار منصة المطبعة ✓" }),
                  });
                  const data = await res.json();
                  onFlash(data.error ? `تنبيه: ${data.error}` : `تم الاختبار (${data.sent ?? 0} مرسل)`);
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"
              >
                اختبار إرسال واتساب
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await fetch("/api/cron/reminders", { method: "POST" });
                  const data = await res.json();
                  onFlash(
                    data.error
                      ? `خطأ التذكيرات: ${data.error}`
                      : `تذكير الصور (>24س): ${data.photoRemindersSent} • أصناف ناقصة: ${data.lowStockCount}`
                  );
                }}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
              >
                تشغيل فحص التذكيرات (24 ساعة + المخزون)
              </button>
            </div>
          </div>

          {/* سجل التدقيق الكامل */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-800">سجل التدقيق الكامل (Audit Log — {filteredAudit.length})</div>
              <input value={auditFilter} onChange={(e) => setAuditFilter(e.target.value)} placeholder="فلترة السجل (table, field, value)..." className="w-64 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs" />
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto">
              {filteredAudit.length === 0 && <div className="text-xs text-slate-400">لا توجد قيود مطابقة</div>}
              {filteredAudit.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  <div>
                    <b className="text-slate-900">{a.table_name}</b> • {a.field}: <span className="text-slate-400">{a.old_value ?? "—"}</span> ← <b className="text-slate-900">{a.new_value ?? "—"}</b>
                  </div>
                  <div className="text-[10px] text-slate-400">{new Date(a.at).toLocaleString("fr-FR")}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
    </>
  );
}
