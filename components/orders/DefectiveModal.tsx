"use client";
import { useEffect, useState } from "react";
import { fmtNum } from "@/lib/shop";

const DEFECTIVE_REASONS = [
  "خطأ طباعة",
  "خطأ ألوان",
  "تلف في الورق / الكيس",
  "خطأ مقاس / قص",
  "تجعد أو تمزق",
  "أخرى",
];

export default function DefectiveModal({
  line,
  users,
  onClose,
  onSave,
}: {
  line: any | null;
  users: any[];
  onClose: () => void;
  onSave: (line: any, qty: number, reason: string, workerName: string) => Promise<boolean>;
}) {
  const [qty, setQty] = useState("0");
  const [reason, setReason] = useState("");
  const [selectedWorkers, setSelectedWorkers] = useState<string[]>([]);
  const [workerInput, setWorkerInput] = useState("");
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!line) return;
    setQty(String(Number(line.defective_qty ?? 0) || ""));
    setReason(line.defective_reason ?? "");
    const existing = String(line.defective_worker_name ?? "")
      .split(/\s*\+\s*|\s*[,،]\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    setSelectedWorkers(existing);
    setWorkerInput("");
    setErr("");
  }, [line]);

  if (!line) return null;

  const toggleWorker = (name: string) => {
    setErr("");
    setSelectedWorkers((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const addTypedWorker = () => {
    const parts = workerInput
      .split(/[,،+]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    setSelectedWorkers((prev) => {
      const next = [...prev];
      for (const p of parts) {
        if (!next.includes(p)) next.push(p);
      }
      return next;
    });
    setWorkerInput("");
    setErr("");
  };

  const resolvedWorkers = (() => {
    const typed = workerInput
      .split(/[,،+]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const out = [...selectedWorkers];
    for (const p of typed) {
      if (!out.includes(p)) out.push(p);
    }
    return out;
  })();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numQty = Number(qty || 0);
    if (numQty > 0 && resolvedWorkers.length === 0) {
      setErr("إلزامي: اختر أو اكتب اسم العامل المسؤول (أو أكثر) عند تسجيل كمية فاسدة");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const ok = await onSave(line, numQty, reason, resolvedWorkers.join(" + "));
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[1px]" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">⚠ تسجيل المنتجات الفاسدة / التالف</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {line.article_text} • الكمية المطلوبة: <b>{line.qty_detail ?? fmtNum(line.quantite)}</b>
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-slate-100">
            ✕
          </button>
        </div>

        <form onSubmit={submit} className="flex-1 space-y-3 overflow-y-auto p-5 text-xs">
          <div>
            <label className="mb-1 block font-bold text-slate-700">كمية المنتجات الفاسدة</label>
            <input
              type="number"
              min="0"
              step="any"
              autoFocus
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              placeholder="مثال: 15"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-extrabold text-rose-700 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-bold text-slate-700">سبب التلف / الخطأ</label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {DEFECTIVE_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={
                    "rounded-full border px-2.5 py-1 text-[11px] font-bold transition " +
                    (reason === r
                      ? "border-rose-600 bg-rose-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100")
                  }
                >
                  {r}
                </button>
              ))}
            </div>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="أو اكتب سبباً آخر..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-rose-500"
            />
          </div>

          {/* اسم العامل المسؤول (أو أكثر) */}
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <label className="flex items-center gap-1 font-bold text-slate-700">
              <span>👥 اسم العامل الذي أفسدها (يمكن اختيار أكثر من اسم)</span>
              {Number(qty || 0) > 0 && <span className="text-rose-500">*</span>}
            </label>

            {selectedWorkers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-rose-200 bg-white p-2">
                {selectedWorkers.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => toggleWorker(w)}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-rose-600"
                    title="إزالة"
                  >
                    <span>{w}</span>
                    <span>✕</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex gap-1.5">
              <input
                value={workerInput}
                onChange={(e) => {
                  setWorkerInput(e.target.value);
                  if (err) setErr("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && workerInput.trim() && selectedWorkers.length > 0) {
                    e.preventDefault();
                    addTypedWorker();
                  }
                }}
                placeholder="اكتب اسم عامل (أو افصل بـ +)..."
                className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold outline-none focus:border-rose-500"
              />
              {workerInput.trim() && (
                <button
                  type="button"
                  onClick={addTypedWorker}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-slate-700 hover:bg-slate-100"
                >
                  + إضافة
                </button>
              )}
            </div>

            {users.length > 0 && (
              <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto pt-1">
                {users.map((u) => {
                  const active = selectedWorkers.includes(u.name);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleWorker(u.name)}
                      className={
                        "rounded-full border px-2 py-0.5 text-[10px] font-bold transition " +
                        (active
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100")
                      }
                    >
                      {active ? "✓ " : ""}{u.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">
              {err}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
            >
              {saving ? "جارٍ الحفظ…" : "حفظ الكمية الفاسدة ✓"}
            </button>
            {Number(line.defective_qty ?? 0) > 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  const ok = await onSave(line, 0, "", "");
                  setSaving(false);
                  if (ok) onClose();
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                تصفير
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-600"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
