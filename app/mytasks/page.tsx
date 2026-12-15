"use client";
// app/mytasks/page.tsx — مهامي في الوضع المفتوح: مهام "المستخدم الفاعل"
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/me";

export default function MyTasksPage() {
  const [me, setMeS] = useState<any>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const u = await getMe();
    setMeS(u);
    if (!u) { setErr("لا مستخدمين بعد — نفّذ الجزء 24"); setLoading(false); return; }
    const { data, error } = await supabase
      .from("tasks")
      .select("*, order_lines(article_text, quantite, technique, remarque, orders(order_no, customers(name)))")
      .eq("assignee_id", u.id)
      .neq("status", "done")
      .order("id");
    if (error) setErr(error.message);
    setTasks(data ?? []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const start = async (t: any) => {
    await supabase.from("tasks").update({ status: "started", started_at: new Date().toISOString() }).eq("id", t.id);
    await supabase.from("order_lines").update({ etat: "en_cours" }).eq("id", t.order_line_id);
    load();
  };
  const done = async (t: any) => {
    await supabase.from("tasks").update({ status: "done", finished_at: new Date().toISOString() }).eq("id", t.id);
    load();
  };

  return (
    <main className="mx-auto max-w-3xl px-3 pb-24 py-4 sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">مهامي</h1>
        {me && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500">{me.name}</span>}
      </div>
      {err && <div className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</div>}
      {loading && <div className="py-10 text-center text-slate-400">جارٍ التحميل…</div>}
      {!loading && tasks.length === 0 && (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-12 text-center text-slate-400">
          لا مهام مفتوحة — كل شيء منجز 🎉
        </div>
      )}
      {tasks.map((t) => (
        <div key={t.id} className="mb-2 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-600">{t.order_lines?.orders?.order_no} — {t.order_lines?.orders?.customers?.name}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">{t.type}</span>
          </div>
          <div className="mt-1 text-sm font-bold text-slate-800">
            {t.order_lines?.article_text} × {t.order_lines?.quantite}
          </div>
          {t.order_lines?.remarque && <div className="text-xs text-slate-400">📝 {t.order_lines.remarque}</div>}
          <div className="mt-2 flex gap-2">
            {t.status === "open" && (
              <button onClick={() => start(t)} className="rounded-full bg-amber-100 px-4 py-1.5 text-xs font-bold text-amber-800">بدء العمل</button>
            )}
            <button onClick={() => done(t)} className="rounded-full bg-emerald-100 px-4 py-1.5 text-xs font-bold text-emerald-700">إنجاز ✓</button>
          </div>
        </div>
      ))}
    </main>
  );
}
