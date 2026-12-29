"use client";
import { useEffect, useState } from "react";
import { AccountGroup, GROUP_LABELS } from "@/lib/permissions";
import { clearAccountCache } from "@/lib/me";

interface PublicAccount {
  id: string;
  username: string;
  label: string;
  group_type: AccountGroup;
  pin_length: number;
  sort_order: number;
}

const GROUP_BADGE: Record<AccountGroup, string> = {
  admin: "bg-rose-100 text-rose-800 border-rose-200",
  commercial: "bg-indigo-100 text-indigo-800 border-indigo-200",
  serigraphe: "bg-amber-100 text-amber-800 border-amber-200",
  other: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

export default function LoginPage() {
  const [accounts, setAccounts] = useState<PublicAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<PublicAccount | null>(null);
  const [pin, setPin] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/auth/accounts")
      .then((r) => r.json())
      .then((d) => {
        setAccounts(d.accounts ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const submitLogin = async (pinValue: string) => {
    if (!selected || submitting) return;
    setSubmitting(true);
    setErr("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: selected.id, pin: pinValue }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErr(data.error ?? "تعذّر تسجيل الدخول");
        setPin("");
        return;
      }
      const nextParam = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") : null;
      const target = nextParam && nextParam.startsWith("/") && nextParam !== "/login" ? nextParam : data.redirectTo || "/impression";
      clearAccountCache();
      if (typeof window !== "undefined") {
        localStorage.removeItem("me_id");
        window.location.replace(target);
      }
    } catch {
      setErr("خطأ في الاتصال بالخادم");
    } finally {
      setSubmitting(false);
    }
  };

  const pressDigit = (d: string) => {
    if (!selected || submitting) return;
    setErr("");
    const maxLen = selected.pin_length || 4;
    if (pin.length >= maxLen) return;
    const next = pin + d;
    setPin(next);
    if (next.length === maxLen) {
      submitLogin(next);
    }
  };

  const grouped: { group: AccountGroup; items: PublicAccount[] }[] = (["admin", "commercial", "serigraphe", "other"] as AccountGroup[])
    .map((g) => ({ group: g, items: accounts.filter((a) => a.group_type === g) }))
    .filter((g) => g.items.length > 0);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-rose-50 via-white to-slate-100 p-4">
      <div className="w-full max-w-4xl rounded-3xl border border-slate-200 bg-white p-5 shadow-xl sm:p-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-600 text-lg font-black text-white shadow">
              م
            </span>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">منصة إدارة طلبات المطبعة</h1>
              <p className="text-xs text-slate-500">اختر حسابك وأدخل رمز الدخول السري (PIN)</p>
            </div>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600">
            🔐 دخول آمن بالصلاحيات
          </span>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-400">جارٍ تحميل الحسابات…</div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* قائمة الحسابات */}
            <div className="space-y-4 lg:col-span-7">
              {grouped.map((g) => (
                <div key={g.group}>
                  <div className="mb-2 text-xs font-extrabold text-slate-500">{GROUP_LABELS[g.group]}</div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {g.items.map((acc) => {
                      const active = selected?.id === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => {
                            setSelected(acc);
                            setPin("");
                            setErr("");
                          }}
                          className={
                            "flex items-center justify-between rounded-2xl border p-3 text-right transition " +
                            (active
                              ? "border-rose-600 bg-rose-50/70 ring-2 ring-rose-200"
                              : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white")
                          }
                        >
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">{acc.label}</div>
                            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                              {acc.pin_length} أرقام
                            </div>
                          </div>
                          <span className={"rounded-full border px-2 py-0.5 text-[10px] font-bold " + GROUP_BADGE[acc.group_type]}>
                            {GROUP_LABELS[acc.group_type].split(" ")[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* لوحة إدخال رمز PIN */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-5 lg:col-span-5">
              {selected ? (
                <>
                  <div className="text-center">
                    <div className="text-xs font-bold text-slate-400">تسجيل الدخول إلى</div>
                    <div className="mt-0.5 text-base font-extrabold text-slate-900">{selected.label}</div>
                    <div className="mt-4 flex justify-center gap-2.5" dir="ltr">
                      {Array.from({ length: selected.pin_length || 4 }).map((_, idx) => (
                        <span
                          key={idx}
                          className={
                            "flex h-11 w-10 items-center justify-center rounded-xl border text-xl font-black transition " +
                            (idx < pin.length
                              ? "border-rose-600 bg-rose-600 text-white"
                              : "border-slate-300 bg-white text-slate-300")
                          }
                        >
                          {idx < pin.length ? "•" : ""}
                        </span>
                      ))}
                    </div>
                    {err && (
                      <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                        {err}
                      </div>
                    )}
                  </div>

                  <div className="mt-5 grid grid-cols-3 gap-2" dir="ltr">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={submitting}
                        onClick={() => pressDigit(d)}
                        className="h-12 rounded-xl border border-slate-200 bg-white text-lg font-extrabold text-slate-900 shadow-sm hover:border-rose-400 active:scale-95 disabled:opacity-50"
                      >
                        {d}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => { setPin(""); setErr(""); }}
                      className="h-12 rounded-xl border border-slate-200 bg-slate-100 text-xs font-bold text-slate-600 hover:bg-slate-200"
                    >
                      مسح
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => pressDigit("0")}
                      className="h-12 rounded-xl border border-slate-200 bg-white text-lg font-extrabold text-slate-900 shadow-sm hover:border-rose-400 active:scale-95"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setPin((p) => p.slice(0, -1))}
                      className="h-12 rounded-xl border border-slate-200 bg-slate-100 text-base font-bold text-slate-700 hover:bg-slate-200"
                    >
                      ⌫
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitLogin(pin);
                    }}
                    className="mt-3"
                  >
                    <button
                      type="submit"
                      disabled={submitting || (pin.length !== 4 && pin.length !== 6)}
                      className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-extrabold text-white hover:bg-slate-800 disabled:opacity-40"
                    >
                      {submitting ? "جارٍ التحقق…" : "دخول"}
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center py-12 text-center text-slate-400">
                  <div className="mb-2 text-3xl">🔐</div>
                  <div className="text-xs font-bold">اختر أحد الحسابات من القائمة لإدخال رمز PIN</div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
