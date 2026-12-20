"use client";
import { useEffect, useState } from "react";
import { AccountGroup, GROUP_BADGE, GROUP_LABEL } from "@/lib/permissions";
import { clearSessionCache } from "@/lib/me";

interface PublicAccount {
  id: string;
  username: string;
  label: string;
  group_type: AccountGroup;
  pin_length: number;
  locked_until: string | null;
}

const GROUP_ORDER: AccountGroup[] = ["admin", "commercial", "serigraphe", "other"];

export default function LoginPage() {
  const [accounts, setAccounts] = useState<PublicAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<PublicAccount | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/auth/accounts", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setAccounts(d.accounts ?? []))
      .catch(() => setError("تعذّر تحميل قائمة الحسابات"))
      .finally(() => setLoading(false));
  }, []);

  const submitPin = async (overridePin?: string) => {
    if (!selected) return;
    const code = (overridePin ?? pin).trim();
    if (code.length !== 4 && code.length !== 6) {
      setError("أدخل رمز PIN مكوّناً من 4 أو 6 أرقام");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: selected.id, pin: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "رمز PIN غير صحيح");
        setPin("");
        return;
      }
      clearSessionCache();
      window.location.href = data.homeRoute || "/impression";
    } catch {
      setError("خطأ في الاتصال بالخادم");
    } finally {
      setSubmitting(false);
    }
  };

  const pressDigit = (d: string) => {
    if (!selected || submitting) return;
    const targetLen = selected.pin_length === 6 ? 6 : 4;
    if (pin.length >= 6) return;
    const next = pin + d;
    setPin(next);
    setError("");
    if (next.length === targetLen) {
      submitPin(next);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selected) return;
      if (/^[0-9]$/.test(e.key)) {
        pressDigit(e.key);
      } else if (e.key === "Backspace") {
        setPin((p) => p.slice(0, -1));
      } else if (e.key === "Enter") {
        submitPin();
      } else if (e.key === "Escape") {
        setSelected(null);
        setPin("");
        setError("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const grouped = GROUP_ORDER.map((grp) => ({
    grp,
    items: accounts.filter((a) => a.group_type === grp),
  })).filter((g) => g.items.length > 0);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-rose-50 via-white to-slate-100 p-4">
      <div className="w-full max-w-3xl">
        {/* شعار المنصة */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-600 text-2xl font-black text-white shadow-lg shadow-rose-200">
            م
          </div>
          <h1 className="text-xl font-black text-slate-900 sm:text-2xl">منصة إدارة طلبات المطبعة</h1>
          <p className="mt-1 text-xs font-medium text-slate-500">اختر حسابك وأدخل رمز الدخول (PIN) للمتابعة</p>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400 shadow-sm">
            جارٍ تحميل الحسابات…
          </div>
        ) : !selected ? (
          <div className="space-y-4">
            {grouped.map(({ grp, items }) => (
              <section key={grp} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-3 flex items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${GROUP_BADGE[grp]}`}>
                    {GROUP_LABEL[grp]}
                  </span>
                  <span className="text-[11px] text-slate-400">({items.length})</span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-4">
                  {items.map((acc) => {
                    const locked = acc.locked_until && new Date(acc.locked_until).getTime() > Date.now();
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          setSelected(acc);
                          setPin("");
                          setError("");
                        }}
                        className="group flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 px-3 py-4 text-center transition hover:border-rose-400 hover:bg-rose-50/40 hover:shadow-sm"
                      >
                        <div className={`flex h-10 w-10 items-center justify-center rounded-xl text-sm font-black shadow-sm ${GROUP_BADGE[grp]}`}>
                          {grp === "admin" ? "👑" : grp === "commercial" ? "💼" : grp === "serigraphe" ? "🎨" : "👥"}
                        </div>
                        <div className="text-xs font-extrabold text-slate-800 group-hover:text-rose-700">
                          {acc.label}
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400">
                          {locked ? "🔒 مقفل مؤقتاً" : `PIN من ${acc.pin_length} أرقام`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="mx-auto max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setPin("");
                  setError("");
                }}
                className="rounded-xl border border-slate-200 px-3 py-1 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                → تغيير الحساب
              </button>
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${GROUP_BADGE[selected.group_type]}`}>
                {selected.label}
              </span>
            </div>

            <div className="mb-2 text-center text-sm font-extrabold text-slate-800">
              أدخل رمز PIN ({selected.pin_length} أرقام)
            </div>

            {/* مؤشر الأرقام */}
            <div className="mb-4 flex items-center justify-center gap-3 py-2" dir="ltr">
              {Array.from({ length: selected.pin_length === 6 ? 6 : 4 }).map((_, i) => (
                <span
                  key={i}
                  className={
                    "h-4 w-4 rounded-full border-2 transition " +
                    (i < pin.length
                      ? "scale-110 border-rose-600 bg-rose-600"
                      : "border-slate-300 bg-slate-50")
                  }
                />
              ))}
            </div>

            {error && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-center text-xs font-bold text-rose-700">
                {error}
              </div>
            )}

            {/* لوحة الأرقام */}
            <div className="grid grid-cols-3 gap-2.5" dir="ltr">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={submitting}
                  onClick={() => pressDigit(d)}
                  className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-xl font-black text-slate-900 shadow-sm transition active:scale-95 hover:bg-slate-100 disabled:opacity-50"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPin("")}
                className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-white text-xs font-bold text-slate-500 hover:bg-slate-50"
              >
                مسح
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => pressDigit("0")}
                className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-xl font-black text-slate-900 shadow-sm transition active:scale-95 hover:bg-slate-100 disabled:opacity-50"
              >
                0
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setPin((p) => p.slice(0, -1))}
                className="flex h-14 items-center justify-center rounded-2xl border border-slate-200 bg-white text-base font-bold text-slate-700 hover:bg-slate-50"
              >
                ⌫
              </button>
            </div>

            <button
              type="button"
              disabled={submitting || (pin.length !== 4 && pin.length !== 6)}
              onClick={() => submitPin()}
              className="mt-4 w-full rounded-2xl bg-rose-600 py-3 text-sm font-extrabold text-white shadow-md hover:bg-rose-700 disabled:opacity-40"
            >
              {submitting ? "جارٍ التحقق…" : "دخول 🔓"}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
