"use client";
import { supabase } from "@/lib/supabase";
import { computeBomRequirements } from "@/lib/bomEngine";
import { Etat, ETAT_LABEL, ETAT_ROW_BG, ETAT_STYLE, fmtDateTime, fmtNum, getDestinationOptionColors, getDestinationSolidColor, matchStockBag, parseQtyInput } from "@/lib/shop";
import { OrderSheetController } from "@/components/orders/useOrderSheet";

export default function OrdersTableView({ sheet, visibleGroups }: { sheet: OrderSheetController; visibleGroups: any[] }) {
  const {
    origin,
    accountLabels, stockItems, bomCache, envOptions, unifiedDestinations,
    infographes, serigraphes, photographers,
    canCreate, canChangeEtat, canComplete, canDeleteOrArchive, canUpload, canRecordDefective, canModifyOrder, canChangeOrderEtat, canCompleteThisOrder, canDeleteThisOrder, canPickSerigraphe,
    requestEtatChange, completeWholeOrder, reopenOrder, updateOrderInfographe, toggleOrderDesignApproved,
    updateOrderPhotographer, updateOrderRemarque, toggleOrderMontage, patchLine, toggleUrgent,
    archiveOrder, moveQueue, pushToUsers, triggerPhotoUpload, notifyToast,
    editArtId, setEditArtId, editArtVal, setEditArtVal,
    editQtyId, setEditQtyId, editQtyVal, setEditQtyVal,
    editRemOrderId, setEditRemOrderId, editRemVal, setEditRemVal,
    setPhotoModal, setAppendTarget, setEditOrderTarget, setDefectiveTarget, setDrawerOpen,
  } = sheet;

  return (
    <>
          {/* جدول سطح المكتب: كل زبون صف واحد موحد في Date/Page/Client/Infographe/Etat/Remarque */}
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm lg:block">
            <table className="w-full min-w-[980px] table-fixed border-collapse text-right text-[11px]">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-slate-700 bg-slate-900 text-[11px] font-bold tracking-wide text-slate-100">
                  {origin === "serigraphie" && <th className="w-[32px] px-1 py-2 text-center">#</th>}
                  <th className="w-[78px] px-1.5 py-2">Date</th>
                  <th className="w-[92px] px-1.5 py-2">Page</th>
                  <th className="w-[132px] px-1.5 py-2">Client</th>
                  {origin === "impression" && <th className="w-[106px] px-1 py-2">Déstiner à</th>}
                  <th className="w-[86px] px-1 py-2">Infographe</th>
                  <th className="px-2 py-2">Article</th>
                  <th className="w-[58px] px-1 py-2 text-center">Qté</th>
                  {origin === "serigraphie" && <th className="w-[82px] px-1 py-2">Sérigraphe</th>}
                  <th className="w-[96px] px-1 py-2">Etat</th>
                  <th className="w-[112px] px-1.5 py-2">Photo</th>
                </tr>
              </thead>
              <tbody>
                {visibleGroups.map((g, groupIdx) => {
                  const ch = g.order?.channels;
                  const isUrgent = g.order?.priority === "urgent";
                  const span = g.lines.length;
                  const zebra = groupIdx % 2 === 1 ? "bg-slate-50/40" : "bg-white";
                  const groupEtat = g.etatSummary.etat;
                  const orderClosed = g.order?.etat === "finie" || g.order?.etat === "annule";
                  const activeLines = g.lines.filter((l: any) => l.etat !== "annule");
                  const allLinesFinie = activeLines.length > 0 && activeLines.every((l: any) => l.etat === "finie");
                  const editableOrder = canModifyOrder(g.order);
                  const ownerLabel = g.order?.created_by_account_id ? accountLabels.get(g.order.created_by_account_id) : null;

                  return g.lines.map((r: any, lineIdx: number) => {
                    const isFirst = lineIdx === 0;
                    const photos = (r.assets ?? []).filter((a: any) => ["photo", "mockup", "bat", "video"].includes(a.kind));
                    const destValue = r.technique || r.external_jobs?.[0]?.destination || r.attributes?.envoyer_pour || "";
                    const matchedBag =
                      origin === "serigraphie"
                        ? stockItems.find((s) => s.id === r.attributes?.stock_item_id) ??
                          matchStockBag(stockItems, r.article_text, r.attributes?.sac)
                        : null;
                    const bomReqs =
                      bomCache && r.etat !== "finie" && r.etat !== "annule"
                        ? computeBomRequirements({
                            cache: bomCache,
                            stockItems,
                            productId: r.product_id,
                            articleText: r.article_text,
                            quantite: Number(r.quantite ?? 0),
                            technique: r.technique ?? (origin === "serigraphie" ? "Sérigraphie" : "Impression"),
                            sacSpecs: r.attributes?.sac,
                            explicitStockItemId: r.attributes?.stock_item_id,
                          }).requirements
                        : [];

                    return (
                      <tr
                        key={r.id}
                        className={
                          (isFirst ? "border-t-2 border-slate-300 " : "border-t border-slate-100 ") +
                          "transition hover:bg-slate-50/90 " +
                          (ETAT_ROW_BG[r.etat as Etat] ?? "")
                        }
                      >
                        {origin === "serigraphie" && (
                          <td className="px-1 py-1.5 text-center align-top">
                            <div className="flex flex-col items-center">
                              <button onClick={() => moveQueue(r.id, -1)} className="text-[10px] leading-none text-slate-400 hover:text-rose-600" title="أعلى">▲</button>
                              <button onClick={() => moveQueue(r.id, 1)} className="text-[10px] leading-none text-slate-400 hover:text-rose-600" title="أسفل">▼</button>
                            </div>
                          </td>
                        )}

                        {/* Date (مرة واحدة للزبون) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1.5 py-2 align-top ${zebra}`}>
                            <div className="font-mono text-[10px] font-bold tabular-nums text-slate-700">{g.order?.date?.slice(2)}</div>
                            {g.order?.order_no && (
                              <div className="font-mono text-[9px] text-slate-400">{g.order.order_no}</div>
                            )}
                            <div className="mt-0.5 flex flex-wrap gap-0.5">
                              {g.carried && <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">مُرحَّل</span>}
                              {g.order?.due_date && (
                                <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold text-slate-600">
                                  {g.order.due_date.slice(5)}
                                </span>
                              )}
                              <button
                                disabled={!editableOrder}
                                onClick={() => toggleUrgent(g.orderId, g.order?.priority)}
                                className={"rounded px-1 py-0.5 text-[9px] font-bold disabled:opacity-60 " + (isUrgent ? "bg-red-600 text-white" : "bg-slate-100 text-slate-400 hover:text-red-600")}
                                title="تبديل عاجل"
                              >
                                {isUrgent ? "Urgent" : "عادي"}
                              </button>
                            </div>
                          </td>
                        )}

                        {/* Page (مرة واحدة للزبون) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1.5 py-1.5 align-top ${zebra}`}>
                            <span
                              className="inline-block max-w-full truncate rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                              style={{ background: ch?.color ?? "#64748b" }}
                              title={ch?.name ?? ""}
                            >
                              {ch?.name ?? "—"}
                            </span>
                          </td>
                        )}

                        {/* Client (مرة واحدة للزبون + إتمام الطلب كاملاً) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1.5 py-1.5 align-top ${zebra}`}>
                            <div className="break-words text-[11px] font-extrabold leading-snug text-slate-900">{g.order?.customers?.name}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              <button
                                disabled={!editableOrder}
                                onClick={() => toggleOrderMontage(g)}
                                className={"shrink-0 rounded px-1 py-0.5 text-[9px] font-bold disabled:opacity-60 " + (g.hasMontage ? "bg-red-600 text-white" : "bg-slate-100 text-slate-400 hover:text-red-600")}
                                title="تبديل حالة Montage للطلب"
                              >
                                Montage
                              </button>
                              {editRemOrderId === g.orderId && editableOrder ? (
                                <input
                                  autoFocus
                                  value={editRemVal}
                                  onChange={(e) => setEditRemVal(e.target.value)}
                                  onBlur={async () => {
                                    await updateOrderRemarque(g, editRemVal);
                                    setEditRemOrderId(null);
                                  }}
                                  onKeyDown={async (e) => {
                                    if (e.key === "Enter") {
                                      await updateOrderRemarque(g, editRemVal);
                                      setEditRemOrderId(null);
                                    }
                                  }}
                                  placeholder="ملاحظة عامة..."
                                  className="min-w-0 flex-1 rounded border border-rose-400 px-1 py-0.5 text-[10px]"
                                />
                              ) : (
                                <button
                                  type="button"
                                  disabled={!editableOrder}
                                  onClick={() => { setEditRemOrderId(g.orderId); setEditRemVal(g.remarqueText); }}
                                  className={
                                    "min-w-0 break-words text-right text-[10px] leading-snug " +
                                    (g.remarqueText
                                      ? "rounded-md border border-amber-200 bg-amber-50/80 px-1.5 py-0.5 font-semibold text-amber-900 hover:border-amber-400"
                                      : "text-slate-300 hover:text-rose-600")
                                  }
                                  title={editableOrder ? "اضغط لتعديل Remarque العامة للزبون" : "Remarque عامة للزبون"}
                                >
                                  {g.remarqueText ? `📝 ${g.remarqueText}` : "+ ملاحظة"}
                                </button>
                              )}
                            </div>
                            {!editableOrder && (
                              <div className="mt-0.5 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold text-slate-500">
                                🔒 {ownerLabel ?? "للقراءة فقط"}
                              </div>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[9px] font-bold text-slate-700">
                                {g.etatSummary.doneCount}/{g.etatSummary.totalCount} منتهي
                              </span>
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
                                  className="rounded border border-dashed border-slate-300 px-1.5 py-0.5 text-[9px] font-bold text-slate-600 hover:border-rose-400 hover:text-rose-600"
                                >
                                  + صنف
                                </button>
                              )}
                              {canDeleteThisOrder(g.order) && (
                                <button
                                  onClick={() => archiveOrder(g)}
                                  className="rounded px-1.5 py-0.5 text-[10px] font-bold text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                                  title="حذف الطلب نهائياً"
                                >
                                  🗑
                                </button>
                              )}
                            </div>
                            <div className="mt-1">
                              {!orderClosed ? (
                                canCompleteThisOrder(g.order) && (
                                  <button
                                    onClick={() => completeWholeOrder(g)}
                                    className={
                                      "w-full rounded-lg px-1.5 py-1 text-[9px] font-extrabold transition " +
                                      (allLinesFinie
                                        ? "bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
                                        : "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100")
                                    }
                                    title="إنهاء طلب الزبون كاملاً وإغلاقه"
                                  >
                                    {allLinesFinie ? "✓ إتمام الطلب كاملاً" : "✓ إتمام الكل"}
                                  </button>
                                )
                              ) : (
                                <div className="flex items-center justify-between gap-1 rounded-lg bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700">
                                  <span>مكتمل ✓</span>
                                  {canCompleteThisOrder(g.order) && (
                                    <button onClick={() => reopenOrder(g)} className="text-slate-400 hover:text-rose-600" title="إعادة فتح">
                                      ↺
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        {/* Déstiner à الموحد بألوان واضحة أمام اسم الزبون (صفحة Impression فقط) */}
                        {origin === "impression" && (
                        <td className="px-1 py-1.5 align-top">
                          <select
                            disabled={!editableOrder}
                            value={destValue}
                            onChange={async (e) => {
                              const t = e.target.value;
                              const isExternal = envOptions.includes(t);
                              const nextAttrs = { ...(r.attributes ?? {}), envoyer_pour: isExternal ? t : undefined };
                              await patchLine(r.id, { technique: t, attributes: nextAttrs });
                              if (isExternal) {
                                await supabase.from("external_jobs").insert({
                                  order_line_id: r.id,
                                  destination: t,
                                  sent_date: new Date().toISOString().slice(0, 10),
                                });
                              }
                              if (t === "Sérigraphie" && origin === "impression") {
                                const { data: existingChild } = await supabase
                                  .from("order_lines")
                                  .select("id")
                                  .eq("parent_line_id", r.id)
                                  .maybeSingle();
                                if (!existingChild) {
                                  await supabase.from("order_lines").insert({
                                    order_id: r.order_id,
                                    parent_line_id: r.id,
                                    article_text: r.article_text,
                                    quantite: r.quantite,
                                    qty_detail: r.qty_detail,
                                    technique: "Sérigraphie",
                                    origin: "serigraphie",
                                    etat: r.etat,
                                    infographe_id: r.infographe_id,
                                    photographer_id: r.photographer_id,
                                    remarque: r.remarque,
                                    montage_state: r.montage_state,
                                  });
                                  notifyToast("تم إرسال الصنف تلقائياً لصفحة Sérigraphie ✓");
                                }
                              }
                            }}
                            style={{
                              backgroundColor: getDestinationSolidColor(destValue),
                              borderColor: getDestinationSolidColor(destValue),
                              color: "#ffffff",
                            }}
                            className="w-full cursor-pointer rounded-lg border px-2 py-1 text-center text-[10px] font-extrabold shadow-sm outline-none transition hover:opacity-90 disabled:cursor-default disabled:opacity-80"
                          >
                            {!unifiedDestinations.includes(destValue) && destValue && (
                              <option value={destValue} style={{ backgroundColor: getDestinationOptionColors(destValue).bg, color: getDestinationOptionColors(destValue).color }}>
                                {destValue}
                              </option>
                            )}
                            {unifiedDestinations.map((t) => {
                              const c = getDestinationOptionColors(t);
                              return (
                                <option key={t} value={t} style={{ backgroundColor: c.bg, color: c.color, fontWeight: 700 }}>
                                  {t}
                                </option>
                              );
                            })}
                          </select>
                        </td>
                        )}

                        {/* Infographe (مرة واحدة للزبون + شارة BAT) */}
                        {isFirst && (
                          <td rowSpan={span} className={`border-l border-slate-200 px-1 py-1.5 align-top ${zebra}`}>
                            <select
                              disabled={!editableOrder}
                              value={g.infographeId}
                              onChange={(e) => updateOrderInfographe(g, e.target.value)}
                              className="w-full rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px] font-semibold text-slate-700 disabled:opacity-60"
                            >
                              <option value="">—</option>
                              {infographes.map((u) => (
                                <option key={u.id} value={u.id}>{u.name}</option>
                              ))}
                            </select>
                            {g.infographeId && (
                              <button
                                disabled={!editableOrder}
                                onClick={() => toggleOrderDesignApproved(g)}
                                className={"mt-1 w-full rounded px-1 py-0.5 text-[9px] font-bold disabled:opacity-60 " + (g.designApproved ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500 hover:bg-emerald-50")}
                                title="تأكيد جاهزية التصميم BAT"
                              >
                                {g.designApproved ? "BAT ✓" : "تصميم…"}
                              </button>
                            )}
                          </td>
                        )}

                        {/* Article + زر تعديل الطلب كاملاً أمام الصنف + ملاحظة المنتج */}
                        <td className="px-2 py-1.5 align-top">
                          <div className="flex items-start gap-1">
                            {editableOrder && (
                              <button
                                type="button"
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
                                className="mt-0.5 shrink-0 rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] text-slate-600 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-700"
                                title="تعديل الطلب كاملاً"
                              >
                                ✏️
                              </button>
                            )}
                            <div className="min-w-0 flex-1">
                              {editArtId === r.id && editableOrder ? (
                                <input
                                  autoFocus
                                  value={editArtVal}
                                  onChange={(e) => setEditArtVal(e.target.value)}
                                  onBlur={async () => {
                                    if (editArtVal.trim()) await patchLine(r.id, { article_text: editArtVal.trim() });
                                    setEditArtId(null);
                                  }}
                                  onKeyDown={async (e) => {
                                    if (e.key === "Enter") {
                                      if (editArtVal.trim()) await patchLine(r.id, { article_text: editArtVal.trim() });
                                      setEditArtId(null);
                                    }
                                  }}
                                  className="w-full rounded border border-rose-400 px-1.5 py-0.5 text-[11px]"
                                />
                              ) : (
                                <div
                                  onClick={() => { if (editableOrder) { setEditArtId(r.id); setEditArtVal(r.article_text ?? ""); } }}
                                  className={"break-words text-[11px] font-semibold leading-snug text-slate-900 " + (editableOrder ? "cursor-pointer hover:text-rose-600 " : "") + (r.etat === "annule" ? "line-through" : "")}
                                  title={editableOrder ? "اضغط لتعديل اسم الصنف" : "عرض فقط"}
                                >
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
                              )}
                            </div>
                          </div>
                          {bomReqs.length > 0 ? (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {bomReqs.slice(0, 3).map((b) => {
                                const low = b.on_hand < b.need || b.shortage > 0;
                                return (
                                  <span
                                    key={b.stock_item_id}
                                    className={
                                      "inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-bold " +
                                      (low ? "bg-red-100 text-red-700" : "bg-emerald-50 text-emerald-700")
                                    }
                                    title={`${b.stock_item_name}: مطلوب ${fmtNum(b.need)} ${b.unit} • متوفر ${fmtNum(b.on_hand)}`}
                                  >
                                    {b.stock_item_name.split("(")[0].trim()}: {fmtNum(b.need)}/{fmtNum(b.on_hand)}
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            origin === "serigraphie" && matchedBag && r.etat !== "finie" && r.etat !== "annule" && (
                              <div
                                className={
                                  "mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-bold " +
                                  (matchedBag.on_hand >= Number(r.quantite)
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-red-100 text-red-700")
                                }
                              >
                                <span>{matchedBag.name}:</span>
                                <span>{fmtNum(matchedBag.on_hand)} متاح</span>
                              </div>
                            )
                          )}
                        </td>

                        {/* Quantité (قابل للتعديل السريع بالنقر) */}
                        <td className="px-1 py-1.5 text-center align-top">
                          {editQtyId === r.id && editableOrder ? (
                            <input
                              autoFocus
                              value={editQtyVal}
                              onChange={(e) => setEditQtyVal(e.target.value)}
                              onBlur={async () => {
                                const { qty, detail } = parseQtyInput(editQtyVal);
                                await patchLine(r.id, { quantite: qty, qty_detail: detail });
                                setEditQtyId(null);
                              }}
                              onKeyDown={async (e) => {
                                if (e.key === "Enter") {
                                  const { qty, detail } = parseQtyInput(editQtyVal);
                                  await patchLine(r.id, { quantite: qty, qty_detail: detail });
                                  setEditQtyId(null);
                                }
                              }}
                              className="w-full rounded border border-rose-400 px-1 py-0.5 text-center text-[10px]"
                            />
                          ) : (
                            <button
                              disabled={!editableOrder}
                              onClick={() => { setEditQtyId(r.id); setEditQtyVal(String(r.qty_detail ?? r.quantite)); }}
                              className="inline-block max-w-full truncate rounded-md bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white hover:bg-rose-600 disabled:hover:bg-slate-900"
                              title={editableOrder ? "اضغط لتعديل الكمية" : "عرض فقط"}
                            >
                              {r.qty_detail === "غير محدد" ? "—" : (r.qty_detail ?? fmtNum(r.quantite))}
                            </button>
                          )}
                          {Number(r.defective_qty ?? 0) > 0 ? (
                            <button
                              type="button"
                              disabled={!canRecordDefective}
                              onClick={() => setDefectiveTarget(r)}
                              className="mt-1 flex w-full flex-col items-center justify-center rounded bg-rose-100 px-1 py-0.5 text-[9px] font-extrabold text-rose-700 hover:bg-rose-200 disabled:opacity-80"
                              title={[r.defective_reason ? `السبب: ${r.defective_reason}` : "", r.defective_worker_name ? `العامل: ${r.defective_worker_name}` : ""].filter(Boolean).join(" • ") || "منتجات فاسدة"}
                            >
                              <span>⚠ فاسد: {fmtNum(r.defective_qty)}</span>
                              {r.defective_worker_name && (
                                <span className="max-w-full truncate text-[8px] font-bold text-rose-800">👤 {r.defective_worker_name}</span>
                              )}
                            </button>
                          ) : canRecordDefective ? (
                            <button
                              type="button"
                              onClick={() => setDefectiveTarget(r)}
                              className="mt-1 block w-full text-center text-[9px] font-bold text-slate-400 hover:text-rose-600"
                              title="تسجيل كمية منتجات فاسدة"
                            >
                              + فاسد
                            </button>
                          ) : null}
                        </td>

                        {/* Sérigraphe (Sérigraphie only — يختاره فريق السيريغرافي مباشرة من الجدول) */}
                        {origin === "serigraphie" && (
                          <td className="px-1 py-1.5 align-top">
                            <select
                              disabled={!canPickSerigraphe(g.order)}
                              value={r.serigraphe_id ?? ""}
                              onChange={async (e) => {
                                const uid = e.target.value || null;
                                await patchLine(r.id, { serigraphe_id: uid });
                                if (uid) {
                                  pushToUsers(
                                    [uid],
                                    `تعيين سيريغرافي: ${g.order?.customers?.name ?? ""}`,
                                    `${r.article_text} (×${r.qty_detail ?? r.quantite})`,
                                    `assign-ser-${r.id}`
                                  );
                                }
                              }}
                              className="w-full rounded-lg border border-slate-200 bg-white px-1 py-1 text-[10px] font-bold text-slate-800 disabled:opacity-60"
                            >
                              <option value="">—</option>
                              {serigraphes.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                          </td>
                        )}

                        {/* Etat (لكل منتج على حدة — مع إلزامية اسم العامل عند التغيير) */}
                        <td className="px-1 py-1.5 align-top">
                          <select
                            disabled={!canChangeOrderEtat(g.order)}
                            value={r.etat}
                            onChange={(e) => requestEtatChange(r, e.target.value as Etat)}
                            className={"w-full rounded-full border px-1.5 py-0.5 text-[10px] font-bold outline-none disabled:opacity-70 " + ETAT_STYLE[r.etat as Etat]}
                          >
                            <option value="en_attente">En attente</option>
                            <option value="imprime">Imprimé</option>
                            <option value="en_cours">En cours</option>
                            <option value="finie">Finie</option>
                            <option value="annule">Annulé</option>
                          </select>
                          {Array.isArray(r.etat_history) && r.etat_history.length > 0 ? (
                            <div className="mt-1 flex flex-col gap-0.5">
                              {r.etat_history.map((h: any, idx: number) => (
                                <div
                                  key={idx}
                                  className={`truncate rounded border px-1 py-0.5 text-[9px] font-bold ${ETAT_STYLE[h.etat as Etat] ?? "bg-slate-100 text-slate-600 border-slate-200"}`}
                                  title={`${ETAT_LABEL[h.etat as Etat] ?? h.etat} — ${h.worker} (${fmtDateTime(h.at)})`}
                                >
                                  {ETAT_LABEL[h.etat as Etat] ?? h.etat}: {h.worker}
                                </div>
                              ))}
                            </div>
                          ) : r.etat_worker_name ? (
                            <div className="mt-0.5 truncate text-center text-[9px] font-bold text-slate-500" title={`آخر تغيير بواسطة: ${r.etat_worker_name}`}>
                              👤 {r.etat_worker_name}
                            </div>
                          ) : null}
                        </td>

                        {/* Vidéographe (مرة واحدة للطلب كاملاً) + مرفقات كل منتج */}
                        <td className="px-1 py-1.5 align-top">
                          {isFirst && (
                            <select
                              disabled={!editableOrder}
                              value={g.photographerId}
                              onChange={(e) => updateOrderPhotographer(g, e.target.value)}
                              className="mb-1 w-full rounded-lg border border-slate-200 bg-white px-1 py-0.5 text-[10px] font-bold text-slate-700 disabled:opacity-60"
                              title="Vidéographe للطلب كاملاً"
                            >
                              <option value="">Vidéographe: —</option>
                              {photographers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                          )}
                          <div className="flex items-center gap-0.5">
                            {photos.length > 0 && (
                              <button
                                onClick={() => setPhotoModal(r)}
                                className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-100"
                                title="معاينة المرفقات / Mockup"
                              >
                                📷{photos.length}
                              </button>
                            )}
                            {canUpload && editableOrder && (
                              <button
                                onClick={() => triggerPhotoUpload(r.id)}
                                className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:border-rose-400 hover:text-rose-600"
                                title="رفع صورة / فيديو / PDF"
                              >
                                +
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
          </div>
    </>
  );
}
