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
  onClose,
  onSave,
}: {
  line: any | null;
  onClose: () => void;
  onSave: (line: any, qty: number, reason: string) => Promise<boolean>;
}) {
  const [qty, setQty] = useState("0");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!line) return;
    setQty(String(Number(line.defective_qty ?? 0) || ""));
    setReason(line.defective_reason ?? "");
  }, [line]);

  if (!line) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const ok = await onSave(line, Number(qty || 0), reason);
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
            <h3 className="text-sm font-extrabold text-slate-900">⚠ تسجيل المنتجات الفاسدة / التالف</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {line.article_text} • الكمية المطلوبة: <b>{line.qty_detail ?? fmtNum(line.quantite)}</b>
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-slate-100">
            ✕
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3 p-5 text-xs">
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

          <div className="flex items-center gap-2 pt-2">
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
                  const ok = await onSave(line, 0, "");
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
