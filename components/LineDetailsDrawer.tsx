"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { BomCatalogCache, computeBomRequirements, syncAllStockForLineEtat } from "@/lib/bomEngine";
import { Etat, ETAT_LABEL, fmtDateTime, fmtNum, PRINT_STATUS_LABEL, PRINT_STATUS_STYLE, PrintStatus, StockRow } from "@/lib/shop";

export default function LineDetailsDrawer({
  target,
  me,
  channels,
  stockItems,
  bomCache,
  onClose,
  onChanged,
  onToast,
}: {
  target: { order: any; line: any; allOrderLines: any[] } | null;
  me: any | null;
  channels: any[];
  stockItems: StockRow[];
  bomCache: BomCatalogCache | null;
  onClose: () => void;
  onChanged: () => void;
  onToast: (msg: string, type?: "ok" | "err") => void;
}) {
  const [date, setDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [channelId, setChannelId] = useState("");
  const [notes, setNotes] = useState("");
  const [assetKind, setAssetKind] = useState<"photo" | "mockup" | "bat" | "video">("photo");
  const [uploading, setUploading] = useState(false);

  // سجلات التدقيق والحالات والمخزون
  const [statusLogs, setStatusLogs] = useState<any[]>([]);
  const [stockMoves, setStockMoves] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [wasteQty, setWasteQty] = useState<Record<string, string>>({});

  // نقل الصنف لطلب/زبون آخر
  const [moveOrderSearch, setMoveOrderSearch] = useState("");
  const [moveTargets, setMoveTargets] = useState<any[]>([]);

  const loadHistory = useCallback(async () => {
    if (!target) return;
    const lineId = target.line.id;
    const orderId = target.order.id;
    const [{ data: sl }, { data: sm }, { data: al }] = await Promise.all([
      supabase
        .from("status_log")
        .select("*, users(name)")
        .eq("order_line_id", lineId)
        .order("at", { ascending: false })
        .limit(20),
      supabase
        .from("stock_moves")
        .select("*, stock_items(name, unit), users(name)")
        .eq("order_line_id", lineId)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("audit_log")
        .select("*")
        .in("record_id", [lineId, orderId])
        .order("at", { ascending: false })
        .limit(30),
    ]);
    setStatusLogs(sl ?? []);
    setStockMoves(sm ?? []);
    setAuditLogs(al ?? []);
  }, [target]);

  useEffect(() => {
    if (!target) return;
    setDate(target.order?.date ?? "");
    setDueDate(target.order?.due_date ?? "");
    setChannelId(target.order?.channel_id ?? "");
    setNotes(target.order?.notes ?? "");
    setWasteQty({});
    setMoveOrderSearch("");
    setMoveTargets([]);
    loadHistory();
  }, [target, loadHistory]);

  if (!target) return null;

  const { order, line } = target;
  const canEditOthers = !me?.permissions || Boolean(me?.is_admin || me.permissions.edit_others_orders);
  const canModify = canEditOthers || !order?.created_by_account_id || order.created_by_account_id === me?.account?.id;
  const canDelete = !me?.permissions ? me?.role === "manager" : Boolean(me.permissions.delete_or_archive);
  const bomReqs = bomCache
    ? computeBomRequirements({
        cache: bomCache,
        stockItems,
        productId: line.product_id,
        articleText: line.article_text,
        quantite: Number(line.quantite ?? 0),
        technique: line.technique,
        sacSpecs: line.attributes?.sac,
        explicitStockItemId: line.attributes?.stock_item_id,
      }).requirements
    : [];

  const saveOrderMeta = async () => {
    const { error } = await supabase
      .from("orders")
      .update({
        date,
        due_date: dueDate || null,
        channel_id: channelId,
        notes: notes.trim() || null,
      })
      .eq("id", order.id);
    if (error) onToast(error.message, "err");
    else {
      onToast("تم تحديث بيانات الطلب ✓");
      onChanged();
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "bin";
      const safeName = file.name.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9._-]/g, "");
      const path = `${line.id}/${Date.now()}-${safeName || "file." + ext}`;
      const { error: upErr } = await supabase.storage.from("assets").upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from("assets").getPublicUrl(path);
      const detectedKind = file.type.startsWith("video/") ? "video" : assetKind;
      await supabase.from("assets").insert({
        order_line_id: line.id,
        kind: detectedKind,
        file_url: pub.publicUrl,
        uploaded_by: me?.id ?? null,
      });
      onToast("تم رفع المرفق بنجاح ✓");
      onChanged();
      loadHistory();
    } catch (err: any) {
      onToast("فشل الرفع: " + err.message, "err");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const recordWaste = async () => {
    const list = bomReqs
      .map((r) => ({ itemId: r.stock_item_id, qty: Number(wasteQty[r.stock_item_id] ?? 0) }))
      .filter((x) => x.qty > 0);
    if (!list.length) return;
    const res = await syncAllStockForLineEtat({
      line,
      newEtat: "finie",
      requirements: bomReqs,
      userId: me?.id ?? null,
      isManager: me?.role === "manager",
      actualWaste: list,
    });
    if (!res.ok) onToast(res.warning ?? "خطأ", "err");
    else {
      setWasteQty({});
      onToast("تم تسجيل الهدر الفعلي في المخزون ✓");
      loadHistory();
      onChanged();
    }
  };

  const duplicateOrder = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const { data: newOrder, error: oe } = await supabase
      .from("orders")
      .insert({
        date: today,
        channel_id: order.channel_id,
        customer_id: order.customer_id,
        commercial_id: me?.id ?? order.commercial_id,
        priority: order.priority,
        etat: "en_attente",
        notes: order.notes,
      })
      .select("id")
      .single();
    if (oe || !newOrder) {
      onToast(oe?.message ?? "تعذر التكرار", "err");
      return;
    }
    await supabase.from("order_lines").insert({
      order_id: newOrder.id,
      product_id: line.product_id,
      article_text: line.article_text,
      quantite: line.quantite,
      qty_detail: line.qty_detail,
      technique: line.technique,
      origin: line.origin,
      etat: "en_attente",
      infographe_id: line.infographe_id,
      remarque: line.remarque,
      attributes: { ...(line.attributes ?? {}), stock_reserved: false, stock_deducted: false },
    });
    onToast("تم تكرار الصنف لطلب جديد بتاريخ اليوم ↻");
    onChanged();
    onClose();
  };

  const deleteSingleLine = async () => {
    if (!confirm(`حذف الصنف "${line.article_text}" نهائياً من طلب الزبون؟`)) return;
    if (bomReqs.length > 0 && (line.attributes?.stock_reserved || line.attributes?.stock_deducted)) {
      await syncAllStockForLineEtat({
        line,
        newEtat: "annule",
        requirements: bomReqs,
        userId: me?.id ?? null,
        isManager: true,
      });
    }
    const { error } = await supabase.from("order_lines").delete().eq("id", line.id);
    if (error) {
      onToast(error.message, "err");
      return;
    }
    if (target.allOrderLines.length <= 1) {
      await supabase.from("orders").update({ archived: true }).eq("id", order.id);
    }
    onToast("تم حذف الصنف وإرجاع محجوزه للمخزون ✓");
    onChanged();
    onClose();
  };

  const searchTargetOrders = async (q: string) => {
    setMoveOrderSearch(q);
    if (q.trim().length < 2) {
      setMoveTargets([]);
      return;
    }
    const { data } = await supabase
      .from("orders")
      .select("id, order_no, date, customers!inner(name), channels(name)")
      .eq("archived", false)
      .ilike("customers.name", `%${q.trim()}%`)
      .order("date", { ascending: false })
      .limit(8);
    setMoveTargets((data ?? []).filter((o: any) => o.id !== order.id));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose}>
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {/* الرأس */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
              ⓘ تفاصيل الطلب والصنف — {order.customers?.name}
            </h2>
            <p className="font-mono text-[11px] text-slate-400">
              {order.order_no} • {line.article_text} × {line.qty_detail ?? fmtNum(line.quantite)}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${PRINT_STATUS_STYLE[(order.print_status ?? "non_imprime") as PrintStatus]}`}>
                🖨 {PRINT_STATUS_LABEL[(order.print_status ?? "non_imprime") as PrintStatus]} ({order.print_count ?? 0}×)
              </span>
              {order.last_printed_at && (
                <span className="font-mono text-[10px] text-slate-500">
                  آخر طباعة: {fmtDateTime(order.last_printed_at)}
                </span>
              )}
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg px-2.5 py-1 text-sm font-bold text-slate-400 hover:bg-slate-100">
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
          {/* 1) تعديل بيانات الطلب */}
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="font-extrabold text-slate-800">بيانات الزبون والطلب</div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">التاريخ</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">موعد التسليم</label>
                <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs" />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">القناة (Page)</label>
                <select value={channelId} onChange={(e) => setChannelId(e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-xs">
                  {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات مفصلة..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              {canModify ? (
                <>
                  <button onClick={saveOrderMeta} className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">
                    حفظ التعديلات
                  </button>
                  <button onClick={duplicateOrder} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
                    ↻ إعادة طلب اليوم
                  </button>
                </>
              ) : (
                <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800">
                  🔒 طلب تابع لحساب آخر — عرض فقط
                </span>
              )}
              {canDelete && canModify && (
                <button onClick={deleteSingleLine} className="mr-auto rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100">
                  🗑 حذف هذا الصنف
                </button>
              )}
            </div>
          </section>

          {/* 2) المرفقات المتعددة (Photo / Mockup / BAT PDF / Video) */}
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-slate-800">📎 المرفقات (صور، فيديو، BAT PDF)</span>
              <div className="flex items-center gap-1.5">
                <select value={assetKind} onChange={(e) => setAssetKind(e.target.value as any)} className="rounded-lg border border-slate-200 px-2 py-1 text-[11px]">
                  <option value="photo">صورة نهائية (Photo)</option>
                  <option value="bat">ملف BAT (PDF/صورة)</option>
                  <option value="mockup">نموذج Mockup</option>
                  <option value="video">فيديو</option>
                </select>
                <label className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-rose-700">
                  {uploading ? "جارٍ الرفع…" : "+ رفع ملف"}
                  <input type="file" accept="image/*,video/*,application/pdf" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                </label>
              </div>
            </div>
            {(line.assets ?? []).length === 0 ? (
              <div className="rounded-xl bg-slate-50 p-3 text-center text-slate-400">لا توجد مرفقات لهذا الصنف بعد</div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {(line.assets ?? []).map((a: any) => {
                  const isPdf = /\.pdf($|\?)/i.test(a.file_url);
                  const isVid = a.kind === "video" || /\.(mp4|mov|webm)($|\?)/i.test(a.file_url);
                  return (
                    <div key={a.id} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                      <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-slate-500">
                        <span>{a.kind.toUpperCase()}</span>
                        <a href={a.file_url} target="_blank" rel="noreferrer" className="text-rose-600 hover:underline">فتح ↗</a>
                      </div>
                      {isVid ? (
                        <video src={a.file_url} controls className="h-36 w-full rounded bg-black" />
                      ) : isPdf ? (
                        <a href={a.file_url} target="_blank" rel="noreferrer" className="flex h-24 items-center justify-center rounded bg-white text-xs font-bold text-indigo-700">
                          📄 فتح ملف PDF
                        </a>
                      ) : (
                        <a href={a.file_url} target="_blank" rel="noreferrer">
                          <img src={a.file_url} alt={a.kind} className="h-36 w-full rounded object-contain" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3) المواد والهدر الفعلي BOM */}
          {bomReqs.length > 0 && (
            <section className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-3">
              <div className="font-extrabold text-indigo-900">🧪 استهلاك المواد (BOM) وتسجيل الهدر الفعلي</div>
              <div className="space-y-1.5">
                {bomReqs.map((r) => (
                  <div key={r.stock_item_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2">
                    <div>
                      <div className="font-bold text-slate-800">{r.stock_item_name}</div>
                      <div className="text-[10px] text-slate-500">
                        المطلوب: <b>{fmtNum(r.need)} {r.unit}</b> • المتاح: <b>{fmtNum(r.available)}</b>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="هدر إضافي"
                        value={wasteQty[r.stock_item_id] ?? ""}
                        onChange={(e) => setWasteQty({ ...wasteQty, [r.stock_item_id]: e.target.value })}
                        className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-[11px]"
                      />
                      <span className="text-[10px] text-slate-400">{r.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
              <button onClick={recordWaste} className="rounded-xl bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white">
                خصم الهدر الفعلي من المخزون
              </button>
            </section>
          )}

          {/* 4) نقل الصنف لزبون/طلب آخر */}
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
            <div className="font-extrabold text-slate-800">⇄ نقل هذا الصنف إلى طلب آخر</div>
            <input
              value={moveOrderSearch}
              onChange={(e) => searchTargetOrders(e.target.value)}
              placeholder="ابحث باسم الزبون المستهدف..."
              className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
            />
            {moveTargets.length > 0 && (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                {moveTargets.map((o) => (
                  <button
                    key={o.id}
                    onClick={async () => {
                      await supabase.from("order_lines").update({ order_id: o.id }).eq("id", line.id);
                      onToast(`تم نقل الصنف إلى ${o.customers?.name} ✓`);
                      onChanged();
                      onClose();
                    }}
                    className="flex w-full items-center justify-between px-3 py-2 text-right hover:bg-rose-50"
                  >
                    <span className="font-bold text-slate-800">{o.customers?.name} ({o.channels?.name})</span>
                    <span className="font-mono text-[10px] text-slate-400">{o.date} • {o.order_no}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* 5) السجل الزمني للحالات وحركات المخزون والتدقيق */}
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
            <div className="font-extrabold text-slate-800">🕒 السجل الزمني الكامل</div>
            <div className="max-h-48 space-y-1 overflow-y-auto">
              {statusLogs.map((s) => (
                <div key={s.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]">
                  <b>تغيير حالة:</b> {ETAT_LABEL[s.old_etat as Etat] ?? s.old_etat} ← <b>{ETAT_LABEL[s.new_etat as Etat] ?? s.new_etat}</b>
                  <span className="mr-2 text-[10px] text-slate-400">{new Date(s.at).toLocaleString("fr-FR")}</span>
                </div>
              ))}
              {stockMoves.map((m) => (
                <div key={m.id} className="rounded-lg bg-indigo-50/50 px-2.5 py-1.5 text-[11px]">
                  <b>مخزون:</b> {m.stock_items?.name} ({m.direction} {fmtNum(m.qty)}) — {m.reason}
                </div>
              ))}
              {auditLogs.map((a) => (
                <div key={a.id} className="rounded-lg bg-slate-50 px-2.5 py-1 text-[10px] text-slate-500">
                  {a.table_name}.{a.field}: {a.old_value ?? "—"} ← <b>{a.new_value ?? "—"}</b> ({new Date(a.at).toLocaleString("fr-FR")})
                </div>
              ))}
              {statusLogs.length === 0 && stockMoves.length === 0 && auditLogs.length === 0 && (
                <div className="text-center text-slate-400">لا توجد سجلات بعد</div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
