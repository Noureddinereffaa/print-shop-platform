"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { getMe } from "@/lib/me";
import { fmtDateTime, PRINT_STATUS_DOT, PRINT_STATUS_LABEL, PRINT_STATUS_STYLE, PrintStatus } from "@/lib/shop";
import {
  TASK_STATUS_LABEL,
  TASK_STATUS_STYLE,
  TASK_TYPE_LABEL,
  TASK_TYPE_STYLE,
  TaskStatus,
  TaskType,
} from "@/lib/taskEngine";

export default function MyTasksPage() {
  const [me, setMe] = useState<any | null>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [summary, setSummary] = useState({ total: 0, open: 0, started: 0, unassigned: 0, mineOpen: 0, doneToday: 0 });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: "ok" | "err" } | null>(null);

  const [scope, setScope] = useState<"all" | "mine" | "unassigned">("all");
  const [fType, setFType] = useState<string>("");
  const [fStatus, setFStatus] = useState<string>("active");
  const [search, setSearch] = useState("");

  const notify = (msg: string, type: "ok" | "err" = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [u, usersRes, tasksRes] = await Promise.all([
        getMe(),
        supabase.from("users").select("id, name, role").eq("active", true).order("name"),
        fetch("/api/tasks").then((r) => r.json()),
      ]);
      setMe(u);
      setUsers(usersRes.data ?? []);
      if (tasksRes.tasks) {
        setTasks(tasksRes.tasks);
        setSummary(tasksRes.summary ?? { total: 0, open: 0, started: 0, unassigned: 0, mineOpen: 0, doneToday: 0 });
      }
    } catch {
      notify("تعذّر تحميل المهام", "err");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const ch = supabase
      .channel("tasks-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, () => loadAll())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadAll]);

  const syncActiveOrders = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "فشلت المزامنة");
      notify(`تمت مزامنة ${d.syncedOrders ?? 0} طلب نشط مع المهام ✓`);
      await loadAll();
    } catch (e: any) {
      notify(e.message ?? "تعذّر مزامنة المهام", "err");
    } finally {
      setSyncing(false);
    }
  };

  const updateTask = async (id: string, patch: { status?: TaskStatus; assignee_id?: string | null }) => {
    setBusyId(id);
    try {
      const res = await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "تعذّر التحديث");
      notify("تم تحديث المهمة ✓");
      await loadAll();
    } catch (e: any) {
      notify(e.message ?? "تعذّر التحديث", "err");
    } finally {
      setBusyId(null);
    }
  };

  const canAssign = Boolean(
    me?.is_admin || me?.group_type === "admin" || me?.group_type === "commercial" || me?.permissions?.edit_orders
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (scope === "mine" && (!me?.id || t.assignee_id !== me.id)) return false;
      if (scope === "unassigned" && (t.assignee_id || t.status === "done" || t.status === "cancelled")) return false;
      if (fType && t.type !== fType) return false;
      if (fStatus === "active" && (t.status === "done" || t.status === "cancelled")) return false;
      if (fStatus && fStatus !== "active" && t.status !== fStatus) return false;
      if (q) {
        const hay = `${t.title ?? ""} ${t.order?.customers?.name ?? ""} ${t.order?.order_no ?? ""} ${t.order_line?.article_text ?? ""} ${t.assignee?.name ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, scope, fType, fStatus, search, me?.id]);

  return (
    <main className="mx-auto max-w-7xl px-3 py-4 sm:px-5">
      {toast && (
        <div
          className={
            "fixed bottom-20 left-4 z-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg sm:bottom-5 " +
            (toast.type === "err" ? "bg-rose-600" : "bg-slate-900")
          }
        >
          {toast.msg}
        </div>
      )}

      {/* الرأس */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">مركز المهام وسير العمل (Tasks)</h1>
          <p className="text-xs text-slate-500">
            متابعة المهام التلقائية للتصميم والطباعة والتصوير وإسناد المهام غير المعيّنة
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={syncActiveOrders}
            disabled={syncing}
            className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
          >
            {syncing ? "جارٍ المزامنة…" : "⟳ مزامنة الطلبات النشطة"}
          </button>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            ↻ تحديث
          </button>
        </div>
      </div>

      {/* بطاقات الملخص */}
      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">مفتوحة</div>
          <div className="mt-1 text-xl font-black text-slate-900">{summary.open}</div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 shadow-sm">
          <div className="text-[11px] font-semibold text-amber-800">قيد التنفيذ</div>
          <div className="mt-1 text-xl font-black text-amber-900">{summary.started}</div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3 shadow-sm">
          <div className="text-[11px] font-semibold text-rose-800">غير مسندة (Unassigned)</div>
          <div className="mt-1 text-xl font-black text-rose-900">{summary.unassigned}</div>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3 shadow-sm">
          <div className="text-[11px] font-semibold text-indigo-800">مهامي المفتوحة</div>
          <div className="mt-1 text-xl font-black text-indigo-900">{summary.mineOpen}</div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3 shadow-sm">
          <div className="text-[11px] font-semibold text-emerald-800">منجزة اليوم</div>
          <div className="mt-1 text-xl font-black text-emerald-900">{summary.doneToday}</div>
        </div>
      </div>

      {/* شريط الفلاتر */}
      <div className="mb-3 space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            {[
              { id: "all", label: `الكل (${summary.total})` },
              { id: "mine", label: `مهامي (${summary.mineOpen})` },
              { id: "unassigned", label: `غير مسندة (${summary.unassigned})` },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id as any)}
                className={
                  "rounded-lg px-3 py-1 transition " +
                  (scope === s.id ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:text-slate-900")
                }
              >
                {s.label}
              </button>
            ))}
          </div>

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 بحث: الزبون، الصنف، المسؤول، رقم الطلب..."
            className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-rose-400 focus:bg-white"
          />

          <select
            value={fType}
            onChange={(e) => setFType(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="">كل المراحل</option>
            <option value="design">تصميم (Infographe)</option>
            <option value="print">طباعة / إنتاج</option>
            <option value="photo">تصوير (Vidéographe)</option>
          </select>

          <select
            value={fStatus}
            onChange={(e) => setFStatus(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="active">النشطة (مفتوحة + قيد التنفيذ)</option>
            <option value="">كل الحالات</option>
            <option value="open">مفتوحة</option>
            <option value="started">قيد التنفيذ</option>
            <option value="done">مكتملة</option>
            <option value="cancelled">ملغاة</option>
          </select>
        </div>
      </div>

      {/* جدول المهام */}
      {loading ? (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white py-14 text-center">
          <div className="text-sm font-bold text-slate-600">لا توجد مهام مطابقة حالياً</div>
          <p className="mt-1 text-xs text-slate-400">يمكنك الضغط على «مزامنة الطلبات النشطة» لتوليد مهام الطلبات المفتوحة تلقائياً</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[880px] border-collapse text-right text-xs">
            <thead>
              <tr className="border-b border-slate-700 bg-slate-900 text-[11px] font-bold text-white">
                <th className="px-3 py-2.5">المرحلة</th>
                <th className="px-3 py-2.5">المهمة / الصنف</th>
                <th className="px-3 py-2.5">الزبون والقناة</th>
                <th className="px-3 py-2.5">المسؤول (الإسناد)</th>
                <th className="px-3 py-2.5">الحالة والطباعة</th>
                <th className="px-3 py-2.5">التوقيت</th>
                <th className="px-3 py-2.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((t) => {
                const tType = (t.type ?? "print") as TaskType;
                const tStatus = (t.status ?? "open") as TaskStatus;
                const pStatus = (t.order?.print_status ?? "non_imprime") as PrintStatus;
                const pCount = Number(t.order?.print_count ?? 0);
                const ch = t.order?.channels;
                const pageHref = t.order_line?.origin === "serigraphie" ? "/serigraphie" : "/impression";
                const isUrgent = t.priority === "urgent" || t.order?.priority === "urgent";

                return (
                  <tr key={t.id} className="transition hover:bg-slate-50/80">
                    <td className="px-3 py-2.5 align-top">
                      <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${TASK_TYPE_STYLE[tType]}`}>
                        {TASK_TYPE_LABEL[tType]}
                      </span>
                      {isUrgent && (
                        <div className="mt-1 inline-block rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                          Urgent 🔥
                        </div>
                      )}
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <div className="font-bold text-slate-900">{t.title || t.order_line?.article_text || "مهمة"}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                        {t.order?.order_no ?? ""} • Etat: {t.order_line?.etat ?? "—"}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <div className="font-extrabold text-slate-800">{t.order?.customers?.name ?? "—"}</div>
                      {ch && (
                        <span
                          className="mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                          style={{ background: ch.color ?? "#64748b" }}
                        >
                          {ch.name}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      {canAssign ? (
                        <select
                          disabled={busyId === t.id}
                          value={t.assignee_id ?? ""}
                          onChange={(e) => updateTask(t.id, { assignee_id: e.target.value || null })}
                          className="w-40 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700"
                        >
                          <option value="">— غير مسندة —</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name} ({u.role})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-bold text-slate-800">{t.assignee?.name ?? "غير مسندة"}</span>
                      )}
                      {!t.assignee_id && t.unassigned_reason && (
                        <div className="mt-1 text-[10px] font-semibold text-rose-600">⚠ {t.unassigned_reason}</div>
                      )}
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <div className="flex flex-col items-start gap-1">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${TASK_STATUS_STYLE[tStatus]}`}>
                          {TASK_STATUS_LABEL[tStatus]}
                        </span>
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${PRINT_STATUS_STYLE[pStatus]}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${PRINT_STATUS_DOT[pStatus]}`} />
                          🖨 {PRINT_STATUS_LABEL[pStatus]}{pCount > 0 ? ` (${pCount})` : ""}
                        </span>
                      </div>
                    </td>

                    <td className="px-3 py-2.5 align-top font-mono text-[10px] text-slate-500">
                      <div>إنشاء: {fmtDateTime(t.created_at)}</div>
                      {t.started_at && <div>بدء: {fmtDateTime(t.started_at)}</div>}
                      {t.finished_at && <div className="text-emerald-700">إنهاء: {fmtDateTime(t.finished_at)}</div>}
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <div className="flex flex-wrap items-center justify-center gap-1">
                        {tStatus === "open" && (
                          <button
                            disabled={busyId === t.id}
                            onClick={() => updateTask(t.id, { status: "started" })}
                            className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-amber-600 disabled:opacity-50"
                          >
                            ▶ ابدأ
                          </button>
                        )}
                        {(tStatus === "open" || tStatus === "started") && (
                          <button
                            disabled={busyId === t.id}
                            onClick={() => updateTask(t.id, { status: "done" })}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            ✓ إتمام
                          </button>
                        )}
                        {tStatus === "done" && (
                          <button
                            disabled={busyId === t.id}
                            onClick={() => updateTask(t.id, { status: "open" })}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                          >
                            ↺ إعادة فتح
                          </button>
                        )}
                        <Link
                          href={pageHref}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                        >
                          الطلب ↗
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
