"use client";
// app/settings/page.tsx — الإعدادات الحقيقية: من يتحدث الآن؟ + القنوات + حالة النظام
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getMe, listUsers, setActingUser } from "@/lib/me";

export default function SettingsPage() {
  const [me, setMeS] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [channels, setChannels] = useState<any[]>([]);
  const [counts, setCounts] = useState({ products: 0, stock: 0, orders: 0 });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    (async () => {
      setUsers(await listUsers());
      setMeS(await getMe());
      const [ch, p, s, o] = await Promise.all([
        supabase.from("channels").select("id, name, color, active"),
        supabase.from("products").select("id", { count: "exact", head: true }),
        supabase.from("stock_items").select("id", { count: "exact", head: true }),
        supabase.from("orders").select("id", { count: "exact", head: true }),
      ]);
      setChannels(ch.data ?? []);
      setCounts({ products: p.count ?? 0, stock: s.count ?? 0, orders: o.count ?? 0 });
    })();
  }, []);

  const switchTo = (id: string) => {
    setActingUser(id);
    setMeS(users.find((u) => u.id === id));
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const ROLE_LABEL: Record<string, string> = {
    manager: "مدير", commercial: "Commercial", infographe: "Infographe",
    serigraphe: "Sérigraphe", photographer: "Photographe", storekeeper: "أمين المخزن",
  };

  return (
    <main className="mx-auto max-w-3xl px-3 pb-24 py-4 sm:px-6">
      <h1 className="mb-4 text-xl font-bold">الإعدادات</h1>

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-3">
        <h2 className="mb-1 text-sm font-bold">من يتحدث الآن؟</h2>
        <p className="mb-3 text-xs text-slate-400">كل حركة طلب أو مخزون ستُنسب لهذا الاسم على هذا الجهاز</p>
        {users.length === 0 && (
          <div className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
            لا مستخدمين بعد — نفّذ الأجزاء 23 و24 من supabase/parts
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          {users.map((u) => (
            <button key={u.id} onClick={() => switchTo(u.id)}
              className={"rounded-xl border px-3 py-2.5 text-right " + (me?.id === u.id ? "border-rose-500 bg-rose-50" : "border-slate-200")}>
              <div className="text-sm font-bold text-slate-800">{u.name}</div>
              <div className="text-xs text-slate-400">{ROLE_LABEL[u.role] ?? u.role}</div>
            </button>
          ))}
        </div>
        {saved && <div className="mt-2 text-xs font-bold text-emerald-600">تم التبديل ✓</div>}
      </section>

      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-3">
        <h2 className="mb-2 text-sm font-bold">القنوات</h2>
        <div className="flex flex-wrap gap-2">
          {channels.map((c) => (
            <span key={c.id} className="rounded-full px-3 py-1 text-xs font-bold" style={{ background: c.color + "22", color: c.color }}>
              {c.name}
            </span>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-3">
        <h2 className="mb-2 text-sm font-bold">حالة النظام</h2>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 py-3"><div className="text-xl font-black">{counts.products}</div><div className="text-xs text-slate-400">صنف كتالوج</div></div>
          <div className="rounded-xl bg-slate-50 py-3"><div className="text-xl font-black">{counts.stock}</div><div className="text-xs text-slate-400">عنصر مخزون</div></div>
          <div className="rounded-xl bg-slate-50 py-3"><div className="text-xl font-black">{counts.orders}</div><div className="text-xs text-slate-400">طلب</div></div>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          🔓 وضع مفتوح مؤقت: بلا تسجيل دخول، الكل يرى الكل. يُفعَّل الدخول يوم الربط (أجزاء 21 + إلغاء 23).
        </p>
      </section>
    </main>
  );
}