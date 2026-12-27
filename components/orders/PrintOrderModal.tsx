"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  fmtDateTime,
  PRINT_STATUS_DOT,
  PRINT_STATUS_LABEL,
  PRINT_STATUS_STYLE,
  PrintStatus,
  REPRINT_REASONS,
} from "@/lib/shop";
import { buildOrderPrintHtml, openPrintDialogWithHtml } from "@/lib/printSlip";

export default function PrintOrderModal({
  target,
  me,
  userMap,
  onClose,
  onPrinted,
  onToast,
}: {
  target: {
    order: any;
    lines: any[];
    infographeId: string;
    photographerId: string;
  } | null;
  me: any | null;
  userMap: Map<string, any>;
  onClose: () => void;
  onPrinted: (orderId: string, patch: { print_status: PrintStatus; print_count: number; last_printed_at: string }) => void;
  onToast: (msg: string, type?: "ok" | "err") => void;
}) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [orderInfo, setOrderInfo] = useState<any | null>(null);
  const [reason, setReason] = useState("");
  const [confirmReprint, setConfirmReprint] = useState(false);
  const [awaitingPrintConfirm, setAwaitingPrintConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const pendingKeyRef = useRef<string | null>(null);

  const loadHistory = useCallback(async () => {
    if (!target?.order?.id) return;
    setLoadingLogs(true);
    try {
      const res = await fetch(`/api/orders/${target.order.id}/print`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setOrderInfo(data.order ?? null);
        setLogs(data.logs ?? []);
      }
    } finally {
      setLoadingLogs(false);
    }
  }, [target?.order?.id]);

  useEffect(() => {
    if (!target) return;
    setOrderInfo(null);
    setLogs([]);
    setReason("");
    setConfirmReprint(false);
    setAwaitingPrintConfirm(false);
    setErrMsg("");
    pendingKeyRef.current = null;
    loadHistory();
  }, [target, loadHistory]);

  if (!target) return null;

  const { order, lines, infographeId, photographerId } = target;
  const printStatus: PrintStatus = (orderInfo?.print_status ?? order.print_status ?? "non_imprime") as PrintStatus;
  const printCount: number = Number(orderInfo?.print_count ?? order.print_count ?? 0);
  const lastPrintedAt: string | null = orderInfo?.last_printed_at ?? order.last_printed_at ?? null;
  const isReprint = printCount > 0;

  const recordPrint = async (result: "success" | "failed", errorMessage?: string) => {
    if (busy) return;
    setBusy(true);
    setErrMsg("");
    try {
      const key =
        pendingKeyRef.current ??
        `${order.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      pendingKeyRef.current = key;

      const res = await fetch(`/api/orders/${order.id}/print`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          result,
          reason: isReprint ? reason.trim() : "",
          errorMessage,
          idempotencyKey: key,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error ?? "تعذّر تسجيل عملية الطباعة");
        return;
      }

      setAwaitingPrintConfirm(false);
      setConfirmReprint(false);
      setReason("");
      pendingKeyRef.current = null;

      if (result === "success") {
        onPrinted(order.id, {
          print_status: data.print_status,
          print_count: data.print_count,
          last_printed_at: data.last_printed_at,
        });
        onToast(
          data.print_status === "reimprime"
            ? `تم تسجيل إعادة الطباعة (#${data.print_count}) ✓`
            : "تم تسجيل الطباعة (Imprimé) ✓"
        );
      } else {
        onToast("تم تسجيل فشل تجهيز الطباعة دون تغيير الحالة", "err");
      }
      loadHistory();
    } finally {
      setBusy(false);
    }
  };

  const startPrintProcess = async () => {
    if (busy) return;
    setErrMsg("");

    if (isReprint) {
      if (!confirmReprint) {
        setErrMsg("يرجى تأكيد أنك تريد إعادة طباعة هذا الطلب");
        return;
      }
      if (!reason.trim()) {
        setErrMsg("يرجى اختيار أو كتابة سبب إعادة الطباعة");
        return;
      }
    }

    pendingKeyRef.current = `${order.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    try {
      const html = buildOrderPrintHtml({
        order,
        lines,
        infographeName: infographeId ? userMap.get(infographeId)?.name : undefined,
        videographeName: photographerId ? userMap.get(photographerId)?.name : undefined,
        printedBy: me?.account?.label ?? me?.name,
        isReprint,
        reprintCount: printCount,
        reprintReason: reason.trim(),
      });
      await openPrintDialogWithHtml(html);
      // نطلب تأكيد نجاح الطباعة بعد إغلاق نافذة المتصفح حتى لا تُسجل إذا ضغط المستخدم إلغاء
      setAwaitingPrintConfirm(true);
    } catch (e: any) {
      const msg = e?.message ?? "فشل تجهيز مستند الطباعة";
      setErrMsg(msg);
      await recordPrint("failed", msg);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
      >
        {/* الرأس */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-slate-900">
                🖨 تتبع الطباعة — {order.customers?.name}
              </span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${PRINT_STATUS_STYLE[printStatus]}`}>
                <span className={`h-2 w-2 rounded-full ${PRINT_STATUS_DOT[printStatus]}`} />
                {PRINT_STATUS_LABEL[printStatus]}
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-slate-400">
              {order.order_no ?? order.id} • {lines.length} أصناف
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-slate-100">✕</button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* ملخص حالة الطباعة */}
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div>
              <div className="text-[10px] text-slate-400">Print Status</div>
              <div className="mt-0.5 font-extrabold text-slate-800">{PRINT_STATUS_LABEL[printStatus]}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Print Count</div>
              <div className="mt-0.5 font-mono text-base font-black text-slate-900">{printCount}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Last Printed</div>
              <div className="mt-0.5 font-mono text-[11px] font-bold text-slate-700">{fmtDateTime(lastPrintedAt)}</div>
            </div>
          </div>

          {/* حماية من الطباعة المكررة */}
          {isReprint && !awaitingPrintConfirm && (
            <div className="space-y-2.5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-3.5">
              <div className="font-extrabold text-amber-900">
                ⚠ تنبيه: هذا الطلب تمت طباعته سابقاً ({printCount} {printCount === 1 ? "مرة" : "مرات"})
              </div>
              <div className="text-[11px] text-amber-800">
                آخر طباعة: <b className="font-mono">{fmtDateTime(lastPrintedAt)}</b> — لتجنب الطباعة المكررة غير المقصودة، حدد السبب وأكّد إعادة الطباعة:
              </div>
              <div className="flex flex-wrap gap-1">
                {REPRINT_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={
                      "rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition " +
                      (reason === r ? "border-amber-700 bg-amber-600 text-white" : "border-amber-200 bg-white text-amber-900 hover:bg-amber-100")
                    }
                  >
                    {r}
                  </button>
                ))}
              </div>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="سبب إعادة الطباعة (إلزامي)..."
                className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-semibold"
              />
              <label className="flex cursor-pointer items-center gap-2 font-bold text-amber-950">
                <input
                  type="checkbox"
                  checked={confirmReprint}
                  onChange={(e) => setConfirmReprint(e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
                أؤكد أنني أريد إعادة طباعة هذا الطلب (Réimpression)
              </label>
            </div>
          )}

          {/* خطوة تأكيد نتيجة الطباعة الفعلية بعد إغلاق نافذة المتصفح */}
          {awaitingPrintConfirm && (
            <div className="space-y-3 rounded-2xl border-2 border-indigo-300 bg-indigo-50 p-4">
              <div className="text-sm font-extrabold text-indigo-950">
                هل تمت عملية الطباعة بنجاح؟
              </div>
              <div className="text-[11px] text-indigo-800">
                إذا أتممت الطباعة اضغط «✓ تأكيد نجاح الطباعة» لتسجيلها في السجل وتحديث الحالة. وإذا ألغيت الطباعة اضغط «✕ تم الإلغاء» ولن يُحتسب شيء.
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => recordPrint("success")}
                  className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy ? "جارٍ التسجيل…" : "✓ تأكيد نجاح الطباعة"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAwaitingPrintConfirm(false);
                    pendingKeyRef.current = null;
                    onToast("تم إلغاء الطباعة دون تسجيلها");
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  ✕ تم الإلغاء
                </button>
              </div>
            </div>
          )}

          {errMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
              {errMsg}
            </div>
          )}

          {!awaitingPrintConfirm && (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={startPrintProcess}
                className={
                  "flex-1 rounded-xl py-2.5 text-xs font-extrabold text-white shadow-sm disabled:opacity-50 " +
                  (isReprint ? "bg-amber-600 hover:bg-amber-700" : "bg-slate-900 hover:bg-slate-800")
                }
              >
                {isReprint ? "🖨 تأكيد وبدء إعادة الطباعة" : "🖨 طباعة الطلب الآن (Imprimer)"}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600"
              >
                إغلاق
              </button>
            </div>
          )}

          {/* سجل الطباعة Print History */}
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <div className="font-extrabold text-slate-800">📜 سجل عمليات الطباعة (Print History — {logs.length})</div>
            {loadingLogs ? (
              <div className="text-center text-slate-400">جارٍ تحميل السجل…</div>
            ) : logs.length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-3 text-center text-slate-400">
                لم تتم طباعة هذا الطلب بعد (Non imprimé)
              </div>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto">
                {logs.map((lg) => (
                  <div key={lg.id} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={
                            "rounded px-1.5 py-0.5 text-[10px] font-bold " +
                            (lg.result === "failed"
                              ? "bg-rose-100 text-rose-700"
                              : lg.print_type === "reprint"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800")
                          }
                        >
                          {lg.result === "failed"
                            ? "Failed"
                            : lg.print_type === "reprint"
                            ? "Reprint"
                            : "First Print"}
                        </span>
                        <span className="font-bold text-slate-800">
                          {lg.account_label ?? lg.users?.name ?? "—"}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">{fmtDateTime(lg.printed_at)}</span>
                    </div>
                    {lg.reason && <div className="mt-1 text-amber-800"><b>السبب:</b> {lg.reason}</div>}
                    {lg.error_message && <div className="mt-1 text-rose-700"><b>الخطأ:</b> {lg.error_message}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
