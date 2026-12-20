"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase, SUPABASE_ENV_MISSING } from "@/lib/supabase";
import { getMe, listUsers, logoutSession, setActingUser } from "@/lib/me";
import { GROUP_BADGE, AccountGroup } from "@/lib/permissions";

const PAGES = [
  { href: "/impression", label: "Impression", sub: "الطلبات والطباعة", perm: "view_impression" as const },
  { href: "/serigraphie", label: "Sérigraphie", sub: "الأكياس والطابور", perm: "view_serigraphie" as const },
  { href: "/dashboard", label: "الملخص والمخزون", sub: "القيادة و Stock", perm: "any_dashboard" as const },
];

const ROLE_AR: Record<string, string> = {
  manager: "مدير",
  commercial: "تجاري",
  infographe: "مصمم",
  serigraphe: "سيريغرافي",
  photographer: "تصوير",
  storekeeper: "مخزن",
};

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

export default function NavBar() {
  const path = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<any | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [notifs, setNotifs] = useState<any[]>([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [pushStatus, setPushStatus] = useState<"checking" | "insecure" | "unsupported" | "ready" | "subscribed" | "denied">("checking");
  const [pushBusy, setPushBusy] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const loadUserAndNotifs = useCallback(async () => {
    const [u, all] = await Promise.all([getMe(), listUsers()]);
    setMe(u);
    setUsers(all);
    if (u) {
      const { data } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", u.id)
        .order("created_at", { ascending: false })
        .limit(20);
      setNotifs(data ?? []);
    }
  }, []);

  useEffect(() => {
    loadUserAndNotifs();
  }, [loadUserAndNotifs]);

  useEffect(() => {
    if (!me?.id) return;
    const ch = supabase
      .channel(`notifs-${me.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${me.id}` },
        () => loadUserAndNotifs()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me?.id, loadUserAndNotifs]);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setShowNotifs(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.isSecureContext) {
      setPushStatus("insecure");
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setPushStatus("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setPushStatus("denied");
      return;
    }
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        setPushStatus(sub ? "subscribed" : "ready");
      })
      .catch(() => setPushStatus("unsupported"));
  }, [me?.id]);

  const enablePushNotifications = async () => {
    if (!me?.id || !VAPID_PUBLIC) return;
    setPushBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus("denied");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC),
        });
      }
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: me.id, subscription: sub.toJSON() }),
      });
      setPushStatus("subscribed");
    } finally {
      setPushBusy(false);
    }
  };

  const sendTestPush = async () => {
    if (!me?.id) return;
    setPushBusy(true);
    try {
      await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: me.id,
          title: "اختبار تنبيهات المطبعة",
          body: `مرحباً ${me.name}، إشعارات الموبايل تعمل بنجاح ✓`,
          link: path || "/impression",
        }),
      });
      loadUserAndNotifs();
    } finally {
      setPushBusy(false);
    }
  };

  const unreadCount = notifs.filter((n) => !n.read_at).length;
  const acc = me?.account;
  const perms = me?.permissions;
  const visiblePages = PAGES.filter((p) => {
    if (!perms) return true;
    if (p.perm === "any_dashboard") {
      return Boolean(perms.view_dashboard_summary || perms.view_dashboard_stock || perms.view_admin);
    }
    return Boolean(perms[p.perm]);
  });

  if (path === "/login") return null;

  const switchUser = (id: string) => {
    setActingUser(id);
    window.dispatchEvent(new CustomEvent("me-changed", { detail: id }));
    loadUserAndNotifs();
    router.refresh();
  };

  const markAllRead = async () => {
    if (!me?.id || unreadCount === 0) return;
    await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", me.id)
      .is("read_at", null);
    loadUserAndNotifs();
  };

  return (
    <>
      {SUPABASE_ENV_MISSING && (
        <div className="border-b-2 border-rose-500 bg-rose-50 px-4 py-2 text-center text-xs text-rose-800">
          <b>تنبيه إعدادات:</b> متغيرا <code>NEXT_PUBLIC_SUPABASE_URL</code> و<code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> غير مضبوطين في Coolify.
        </div>
      )}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full items-center gap-2 px-3 py-2 sm:px-4">
          <Link href="/impression" className="hidden items-center gap-2 pl-2 sm:flex">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-600 text-sm font-black text-white">م</span>
            <div className="leading-tight">
              <div className="text-sm font-extrabold text-slate-900">منصة المطبعة</div>
              <div className="text-[10px] text-slate-400">2026 Live</div>
            </div>
          </Link>

          <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
            {visiblePages.map((p) => {
              const active = path === p.href || (path === "/" && p.href === "/impression");
              return (
                <Link
                  key={p.href}
                  href={p.href}
                  className={
                    "shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition sm:px-4 sm:text-sm " +
                    (active
                      ? "bg-rose-600 text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-100")
                  }
                >
                  {p.label}
                </Link>
              );
            })}
          </nav>

          {/* جرس الإشعارات */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setShowNotifs((s) => !s)}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              title="الإشعارات"
            >
              <span className="text-base">🔔</span>
              {unreadCount > 0 && (
                <span className="absolute -top-1 -left-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
            {showNotifs && (
              <div className="absolute left-0 z-50 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                  <span className="text-xs font-bold text-slate-700">الإشعارات ({notifs.length})</span>
                  {unreadCount > 0 && (
                    <button onClick={markAllRead} className="text-[11px] font-semibold text-rose-600 hover:underline">
                      تعليم الكل كمقروء
                    </button>
                  )}
                </div>
                <div className="border-b border-slate-100 bg-slate-50/80 px-3 py-2 text-[11px]">
                  {pushStatus === "subscribed" ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-700">✓ تنبيهات الموبايل مفعّلة</span>
                      <button
                        type="button"
                        disabled={pushBusy}
                        onClick={sendTestPush}
                        className="rounded-lg bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-white disabled:opacity-50"
                      >
                        تجربة 🔔
                      </button>
                    </div>
                  ) : pushStatus === "ready" ? (
                    <button
                      type="button"
                      disabled={pushBusy || !VAPID_PUBLIC}
                      onClick={enablePushNotifications}
                      className="w-full rounded-xl bg-rose-600 px-3 py-1.5 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {pushBusy ? "جاري التفعيل..." : "تفعيل تنبيهات الموبايل 🔔"}
                    </button>
                  ) : pushStatus === "insecure" ? (
                    <div className="text-amber-700">تنبيهات Web Push تتطلب رابط HTTPS آمن (أو localhost).</div>
                  ) : pushStatus === "denied" ? (
                    <div className="text-rose-700">تم حظر الإشعارات في المتصفح — فعّلها من إعدادات الموقع.</div>
                  ) : (
                    <div className="text-slate-500">حالة التنبيهات: {pushStatus === "checking" ? "جاري الفحص..." : "غير مدعومة على هذا المتصفح"}</div>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {notifs.length === 0 && (
                    <div className="p-4 text-center text-xs text-slate-400">لا توجد إشعارات حالياً</div>
                  )}
                  {notifs.map((n) => (
                    <button
                      key={n.id}
                      onClick={async () => {
                        if (!n.read_at) {
                          await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
                          loadUserAndNotifs();
                        }
                        setShowNotifs(false);
                        if (n.link) router.push(n.link.split("?")[0]);
                      }}
                      className={"block w-full px-3 py-2.5 text-right hover:bg-slate-50 " + (!n.read_at ? "bg-rose-50/40" : "")}
                    >
                      <div className="text-xs font-bold text-slate-800">{n.title}</div>
                      {n.body && <div className="mt-0.5 text-[11px] text-slate-500">{n.body}</div>}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* الحساب الحالي + الاختيار التنفيذي للحساب المشترك + زر الخروج */}
          <div className="flex items-center gap-1.5">
            {acc && (
              <span
                className={`hidden rounded-xl px-2.5 py-1 text-[11px] font-extrabold md:inline-flex ${GROUP_BADGE[acc.group_type as AccountGroup]}`}
                title="حساب الدخول الحالي"
              >
                {acc.label}
              </span>
            )}
            {(!acc || acc.group_type === "other" || acc.group_type === "admin") && (
              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1">
                <span className="hidden text-[11px] text-slate-400 lg:inline">الاسم:</span>
                <select
                  value={me?.id ?? ""}
                  onChange={(e) => switchUser(e.target.value)}
                  className="max-w-[130px] bg-transparent text-xs font-bold text-slate-800 outline-none"
                  aria-label="تحديد الاسم التنفيذي"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({ROLE_AR[u.role] ?? u.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              type="button"
              onClick={() => logoutSession()}
              className="flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-extrabold text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
              title="تسجيل الخروج"
            >
              <span>🔒</span>
              <span className="hidden sm:inline">خروج</span>
            </button>
          </div>
        </div>
      </header>

      {/* شريط التنقل السفلي للهاتف */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white/95 backdrop-blur sm:hidden">
        {visiblePages.map((p) => {
          const active = path === p.href || (path === "/" && p.href === "/impression");
          return (
            <Link
              key={p.href}
              href={p.href}
              className={
                "flex-1 py-2.5 text-center text-xs font-bold " +
                (active ? "border-t-2 border-rose-600 text-rose-600" : "text-slate-500")
              }
            >
              {p.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
