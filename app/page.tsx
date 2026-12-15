"use client";
// app/page.tsx — الرئيسية: نبض اليوم الحقيقي من قاعدة البيانات
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase, SUPABASE_ENV_MISSING } from "@/lib/supabase";

export default function HomePage() {
  const [stats, setStats] = useState({ ordersToday: 0, openLines: 0, finished: 0, urgent: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const today = new Date().toISOString().slice(0, 10);
      const [o, l] = await Promise.all([
        supabase.from("orders").select("id, priority").eq("date", today),
        supabase.from("order_lines").select("id, etat, order_id!inner(date)"),
      ]);
      const lines = (l.data ?? []) as any[];
      setStats({
        ordersToday: (o.data ?? []).length,
        urgent: (o.data ?? []).filter((x: any) => x.priority === "urgent").length,
        openLines: lines.filter((x) => x.etat === "en_attente" || x.etat === "en_cours").length,
        finished: lines.filter((x) => x.etat === "finie").length,
      });
      setLoading(false);
    })();
  }, []);

  const cards = [
    { label: "طلبات اليوم", value: stats.ordersToday, color: "bg-rose-600", href: "/impression" },
    { label: "أسطر قيد العمل", value: stats.openLines, color: "bg-amber-500", href: "/impression" },
    { label: "منتهية اليوم", value: stats.finished, color: "bg-emerald-600", href: "/impression" },
    { label: "عاجلة", value: stats.urgent, color: "bg-slate-900", href: "/impression" },
  ];

  return (
    <main className="mx-auto max-w-3xl px-3 py-5 sm:px-6">
      {SUPABASE_ENV_MISSING && (
        <div className="mb-4 rounded-2xl border-2 border-rose-500 bg-rose-50 p-4 text-sm text-rose-800">
          <b>مشكلة إعدادات:</b> متغيرا البيئة <code>NEXT_PUBLIC_SUPABASE_URL</code> و
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> غير موجودين في Vercel.
          أضيفهما في Settings → Environment Variables (Production + Preview) ثم Redeploy.
        </div>
      )}
      <h1 className="mb-1 text-2xl font-bold">منصة المطبعة</h1>
      <p className="mb-5 text-sm text-slate-500">Impression Numérique • Sérigraphie • Stock</p>
      <div className="grid grid-cols-2 gap-3">
        {cards.map((c) => (
          <Link key={c.label} href={c.href}
            className={c.color + " rounded-2xl p-4 text-white shadow-sm transition hover:opacity-90"}>
            <div className="text-3xl font-black">{loading ? "…" : c.value}</div>
            <div className="mt-1 text-xs opacity-80">{c.label}</div>
          </Link>
        ))}
      </div>
      <Link href="/new"
        className="mt-5 block rounded-2xl bg-rose-600 py-4 text-center text-lg font-bold text-white shadow">
        + طلب جديد
      </Link>
    </main>
  );
}