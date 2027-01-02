"use client";
import { useEffect, useState } from "react";
import { Etat, ETAT_LABEL, ETAT_STYLE } from "@/lib/shop";

export default function EtatWorkerModal({
  target,
  users,
  onClose,
  onConfirm,
}: {
  target: { line: any; newEtat: Etat } | null;
  users: any[];
  onClose: () => void;
  onConfirm: (line: any, newEtat: Etat, workerName: string) => Promise<boolean>;
}) {
  const [workerName, setWorkerName] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setWorkerName("");
    setErr("");
  }, [target]);

  if (!target) return null;

  const { line, newEtat } = target;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = workerName.trim();
    if (!clean) {
      setErr("إلزامي: اكتب اسم العامل قبل تغيير الحالة");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const ok = await onConfirm(line, newEtat, clean);
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[1px]" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">👤 تأكيد تغيير الحالة (اسم العامل إلزامي)</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">{line.article_text}</p>
          </div>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-slate-100">
            ✕
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3 p-5 text-xs">
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 py-2.5">
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${ETAT_STYLE[line.etat as Etat]}`}>
              {ETAT_LABEL[line.etat as Etat]}
            </span>
            <span className="font-bold text-slate-400">←</span>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${ETAT_STYLE[newEtat]}`}>
              {ETAT_LABEL[newEtat]}
            </span>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 font-bold text-slate-700">
              <span>اسم العامل المنفّذ للتغيير</span>
              <span className="text-rose-500">*</span>
            </label>
            <input
              autoFocus
              required
              value={workerName}
              onChange={(e) => {
                setWorkerName(e.target.value);
                if (err) setErr("");
              }}
              placeholder="اكتب اسم العامل..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          {users.length > 0 && (
            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-slate-400">اختيار سريع من الطاقم:</div>
              <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                {users.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      setWorkerName(u.name);
                      if (err) setErr("");
                    }}
                    className={
                      "rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition " +
                      (workerName === u.name
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100")
                    }
                  >
                    {u.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">
              {err}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving || !workerName.trim()}
              className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
            >
              {saving ? "جارٍ الحفظ…" : "تأكيد تغيير الحالة ✓"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
