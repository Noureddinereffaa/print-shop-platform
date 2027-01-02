"use client";
import { Etat, ETAT_LABEL, ETAT_ROW_BG, ETAT_STYLE, fmtDateTime, fmtNum, getDestinationSolidColor } from "@/lib/shop";
import { OrderSheetController } from "@/components/orders/useOrderSheet";

export default function OrdersCardsView({ sheet, visibleGroups }: { sheet: OrderSheetController; visibleGroups: any[] }) {
  const {
    origin,
    accountLabels,
    infographes, serigraphes,
    canCreate, canChangeEtat, canComplete, canUpload, canRecordDefective, canModifyOrder, canChangeOrderEtat, canCompleteThisOrder, canDeleteThisOrder, canPickSerigraphe,
    updateOrderInfographe, toggleOrderMontage, completeWholeOrder, archiveOrder,
    requestEtatChange, patchLine, moveQueue,
    setAppendTarget, setEditOrderTarget, setDefectiveTarget, setDrawerOpen, setPhotoModal, triggerPhotoUpload,
  } = sheet;

  return (
    <>
          {/* عرض البطاقات للهاتف والأجهزة اللوحية (بطاقة واحدة لكل زبون) */}
          <div className="space-y-2.5 lg:hidden">
            {visibleGroups.map((g) => {
              const ch = g.order?.channels;
              const isUrgent = g.order?.priority === "urgent";
              const groupEtat = g.etatSummary.etat;
              const orderClosed = g.order?.etat === "finie" || g.order?.etat === "annule";
              const activeLines = g.lines.filter((l: any) => l.etat !== "annule");
              const allLinesFinie = activeLines.length > 0 && activeLines.every((l: any) => l.etat === "finie");
              const editableOrder = canModifyOrder(g.order);
              const ownerLabel = g.order?.created_by_account_id ? accountLabels.get(g.order.created_by_account_id) : null;
              return (
                <div key={g.orderId} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="space-y-1.5 border-b border-slate-100 bg-slate-50/80 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: ch?.color ?? "#64748b" }}>
                          {ch?.name}
                        </span>
                        <span className="text-xs font-extrabold text-slate-900">{g.order?.customers?.name}</span>
                        {g.remarqueText && (
                          <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                            📝 {g.remarqueText}
                          </span>
                        )}
                        {!editableOrder && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500">🔒 {ownerLabel ?? "للقراءة فقط"}</span>
                        )}
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">{g.etatSummary.doneCount}/{g.etatSummary.totalCount} منتهي</span>
                        {isUrgent && <span className="rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white">Urgent</span>}
                        {g.carried && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">مُرحَّل</span>}
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">{g.order?.date}</span>
                    </div>

                    {/* Infographe + Montage + إتمام الطلب مرة واحدة للزبون على الهاتف */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        disabled={!editableOrder}
                        value={g.infographeId}
                        onChange={(e) => updateOrderInfographe(g, e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold disabled:opacity-60"
                      >
                        <option value="">Infographe: —</option>
                        {infographes.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                      <button
                        disabled={!editableOrder}
                        onClick={() => toggleOrderMontage(g)}
                        className={"rounded-lg px-2 py-1 text-[10px] font-bold disabled:opacity-60 " + (g.hasMontage ? "bg-red-600 text-white" : "border border-slate-200 bg-white text-slate-500")}
                      >
                        Montage
                      </button>
                      {!orderClosed ? (
                        canCompleteThisOrder(g.order) && (
                          <button
                            onClick={() => completeWholeOrder(g)}
                            className={
                              "rounded-lg px-2.5 py-1 text-[10px] font-extrabold " +
                              (allLinesFinie ? "bg-emerald-600 text-white" : "border border-emerald-300 bg-emerald-50 text-emerald-800")
                            }
                          >
                            {allLinesFinie ? "✓ إتمام الطلب كاملاً" : "✓ إتمام الكل"}
                          </button>
                        )
                      ) : (
                        <span className="rounded-lg bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800">مكتمل ✓</span>
                      )}
                      {canCreate && editableOrder && (
                        <button
                          onClick={() => {
                            setEditOrderTarget(null);
                            setAppendTarget({
                              orderId: g.orderId,
                              customerName: g.order?.customers?.name ?? "",
                              channelName: ch?.name ?? "",
                              date: g.order?.date ?? "",
                              infographeId: g.infographeId,
                              photographerId: g.photographerId,
                              etat: groupEtat,
                              remarque: g.remarqueText,
                              montage: g.hasMontage,
                            });
                            setDrawerOpen(true);
                          }}
                          className="mr-auto rounded-lg bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700"
                        >
                          + صنف
                        </button>
                      )}
                      {editableOrder && (
                        <button
                          onClick={() => {
                            setAppendTarget(null);
                            setEditOrderTarget({
                              orderId: g.orderId,
                              createdByAccountId: g.order?.created_by_account_id ?? null,
                              channelId: g.order?.channel_id ?? "",
                              customerId: g.order?.customer_id ?? null,
                              customerName: g.order?.customers?.name ?? "",
                              date: g.order?.date ?? "",
                              dueDate: g.order?.due_date ?? "",
                              infographeId: g.infographeId,
                              photographerId: g.photographerId,
                              remarque: g.order?.notes ?? "",
                              montage: g.hasMontage,
                              urgent: isUrgent,
                              lines: g.lines,
                            });
                            setDrawerOpen(true);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-700"
                        >
                          ✏️ تعديل
                        </button>
                      )}
                      {canDeleteThisOrder(g.order) && (
                        <button
                          onClick={() => archiveOrder(g)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700"
                          title="حذف الطلب نهائياً"
                        >
                          🗑 حذف
                        </button>
                      )}
                    </div>
                    {g.remarqueText && <div className="text-[11px] text-slate-600">📝 {g.remarqueText}</div>}
                  </div>

                  <div className="divide-y divide-slate-100">
                    {g.lines.map((r: any) => {
                      const photos = (r.assets ?? []).filter((a: any) => ["photo", "mockup", "bat", "video"].includes(a.kind));
                      return (
                        <div key={r.id} className={"px-3 py-2 " + (ETAT_ROW_BG[r.etat as Etat] ?? "")}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {origin === "impression" && (
                                <span
                                  className="rounded-lg px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm"
                                  style={{ backgroundColor: getDestinationSolidColor(r.technique) }}
                                >
                                  {r.technique}
                                </span>
                              )}
                              <div className="text-xs font-bold text-slate-800">
                                <span>{r.article_text}</span>
                                {r.details && (
                                  <span className="mr-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                    {r.details}
                                  </span>
                                )}
                                {Array.isArray(r.attributes?.sac?.print_colors) && r.attributes.sac.print_colors.length > 0 && (
                                  <span className="mr-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                    🎨 {r.attributes.sac.print_colors.join(" + ")}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">× {r.qty_detail === "غير محدد" ? "—" : (r.qty_detail ?? fmtNum(r.quantite))}</span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <select
                              disabled={!canChangeOrderEtat(g.order)}
                              value={r.etat}
                              onChange={(e) => requestEtatChange(r, e.target.value as Etat)}
                              className={"rounded-full border px-2.5 py-0.5 text-[11px] font-bold disabled:opacity-70 " + ETAT_STYLE[r.etat as Etat]}
                            >
                              <option value="en_attente">En attente</option>
                              <option value="imprime">Imprimé</option>
                              <option value="en_cours">En cours</option>
                              <option value="finie">Finie</option>
                              <option value="annule">Annulé</option>
                            </select>
                            {Array.isArray(r.etat_history) && r.etat_history.length > 0 ? (
                              r.etat_history.map((h: any, idx: number) => (
                                <span
                                  key={idx}
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${ETAT_STYLE[h.etat as Etat] ?? "bg-slate-100 text-slate-600 border-slate-200"}`}
                                  title={fmtDateTime(h.at)}
                                >
                                  {ETAT_LABEL[h.etat as Etat] ?? h.etat}: {h.worker}
                                </span>
                              ))
                            ) : r.etat_worker_name ? (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                👤 {r.etat_worker_name}
                              </span>
                            ) : null}
                            {origin === "serigraphie" && (
                              <>
                                <button onClick={() => moveQueue(r.id, -1)} className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs">▲</button>
                                <button onClick={() => moveQueue(r.id, 1)} className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs">▼</button>
                                <select
                                  disabled={!canPickSerigraphe(g.order)}
                                  value={r.serigraphe_id ?? ""}
                                  onChange={(e) => patchLine(r.id, { serigraphe_id: e.target.value || null })}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] disabled:opacity-60"
                                >
                                  <option value="">Sérigraphe</option>
                                  {serigraphes.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                                </select>
                              </>
                            )}
                            {photos.length > 0 && (
                              <button onClick={() => setPhotoModal(r)} className="rounded-lg bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                                📷 {photos.length}
                              </button>
                            )}
                            {canUpload && editableOrder && (
                              <button onClick={() => triggerPhotoUpload(r.id)} className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600">
                                + مرفق
                              </button>
                            )}
                            {(Number(r.defective_qty ?? 0) > 0 || canRecordDefective) && (
                              <button
                                type="button"
                                disabled={!canRecordDefective}
                                onClick={() => setDefectiveTarget(r)}
                                className={
                                  "rounded-lg border px-2 py-0.5 text-[11px] font-bold " +
                                  (Number(r.defective_qty ?? 0) > 0
                                    ? "border-rose-200 bg-rose-100 text-rose-700"
                                    : "border-slate-200 bg-white text-slate-500")
                                }
                              >
                                {Number(r.defective_qty ?? 0) > 0
                                  ? `⚠ فاسد: ${fmtNum(r.defective_qty)}${r.defective_worker_name ? ` (${r.defective_worker_name})` : ""}`
                                  : "+ فاسد"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
    </>
  );
}
