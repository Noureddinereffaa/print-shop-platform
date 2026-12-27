"use client";
import QuickOrderDrawer from "@/components/QuickOrderDrawer";
import LineDetailsDrawer from "@/components/LineDetailsDrawer";
import PhotoModal from "@/components/orders/PhotoModal";
import PrintOrderModal from "@/components/orders/PrintOrderModal";
import TableView from "@/components/orders/OrdersTableView";
import CardsView from "@/components/orders/OrdersCardsView";
import { useOrderSheet } from "@/components/orders/useOrderSheet";
import { MONTHS_2026 } from "@/lib/orderSheetHelpers";
import { fmtNum, monthLabel } from "@/lib/shop";
import { supabase } from "@/lib/supabase";

export default function OrderSheet({ origin }: { origin: "impression" | "serigraphie" }) {
  const s = useOrderSheet(origin);
  const visibleGroups = s.groupedOrders.slice(0, s.limitShow);
  const visibleSeps = s.separators.filter((sp: any) => !sp.month || s.month === "all" || s.month === "active" || sp.month === s.month);
  const {
    me, channels, users, techOptions, toast, fileRef, handlePhotoFile,
    search, setSearch, fChannel, setFChannel, fTech, setFTech, fWorker, setFWorker, fEtat, setFEtat, fPrint, setFPrint,
    onlyMine, setOnlyMine, onlyUrgent, setOnlyUrgent,
    canViewPage, canExport, canCreate,
    showSepInput, setShowSepInput, newSepText, setNewSepText, addSeparator,
    month, setMonth, setLimitShow, limitShow,
    stats, carriedCount, myOpenOrderCount, loading, filtered, groupedOrders,
    drawerOpen, setDrawerOpen, appendTarget, setAppendTarget, detailsTarget, setDetailsTarget,
    printTarget, setPrintTarget, applyPrintPatch, userMap,
    photoModal, setPhotoModal, loadRows, loadMeta, notifyToast,
    stockItems, bomCache, exportCsv,
  } = s;

  return (
    <main className="w-full px-2 py-3 sm:px-4">
      <input ref={fileRef} type="file" accept="image/*,video/*,application/pdf" className="hidden" onChange={handlePhotoFile} />

      {toast && (
        <div
          className={
            "fixed bottom-20 left-4 z-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-lg sm:bottom-5 " +
            (toast.type === "err" ? "bg-rose-600" : "bg-slate-900")
          }
        >
          {toast.msg}
        </div>
      )}

      {/* الشريط العلوي */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
            {origin === "impression" ? "صفحة 1 — Impression Numérique" : "صفحة 2 — Sérigraphie & الأكياس"}
          </h1>
          <p className="text-xs text-slate-500">
            {origin === "impression"
              ? "كل زبون في صف واحد (Date, Page, Client, Infographe, Etat, Remarque) مع أصنافه تحته"
              : "طابور الأكياس المتزامن مع الصفحة 1 + فحص وحجز المخزون تلقائياً"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {origin === "serigraphie" && (me?.is_admin || me?.role === "manager") && (
            <button
              onClick={() => setShowSepInput((s) => !s)}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              + سطر فاصل
            </button>
          )}
          {canExport && (
            <button
              onClick={exportCsv}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              ⬇ تصدير Excel/CSV
            </button>
          )}
          {canCreate && (
            <button
              onClick={() => { setAppendTarget(null); setDrawerOpen(true); }}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700 sm:text-sm"
            >
              + طلب جديد
            </button>
          )}
        </div>
      </div>

      {!canViewPage && (
        <div className="mx-auto mt-8 max-w-md rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm font-bold text-rose-800">
          لا تملك صلاحية الدخول إلى هذه الصفحة. تواصل مع الأدمن لتفعيلها من لوحة الحسابات.
        </div>
      )}

      {canViewPage && (
      <>

      {showSepInput && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2">
          <input
            value={newSepText}
            onChange={(e) => setNewSepText(e.target.value)}
            placeholder="نص الفاصل (مثال: طلبات بعد العيد / أولوية غداً)..."
            className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
          />
          <button onClick={addSeparator} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white">
            حفظ
          </button>
        </div>
      )}

      {/* تبويبات الأشهر */}
      <div className="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1">
        <button
          onClick={() => { setMonth("active"); setLimitShow(50); }}
          className={
            "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
            (month === "active" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
          }
        >
          المفتوحة الآن
        </button>
        {MONTHS_2026.map((m) => (
          <button
            key={m}
            onClick={() => { setMonth(m); setLimitShow(50); }}
            className={
              "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
              (month === m ? "bg-rose-600 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
            }
          >
            {monthLabel(m)}
          </button>
        ))}
        <button
          onClick={() => { setMonth("all"); setLimitShow(60); }}
          className={
            "shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold " +
            (month === "all" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100")
          }
        >
          الأرشيف
        </button>
      </div>

      {/* الفلاتر السريعة وملخص الحالة */}
      <div className="mb-3 space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 بحث سريع: اسم العميل، الصنف، الملاحظة..."
            className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-rose-400 focus:bg-white"
          />
          <select value={fChannel} onChange={(e) => setFChannel(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">كل القنوات</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {origin === "impression" && (
            <select value={fTech} onChange={(e) => setFTech(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
              <option value="">كل التقنيات</option>
              {techOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <select value={fWorker} onChange={(e) => setFWorker(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">كل الفريق</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select value={fPrint} onChange={(e) => setFPrint(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold">
            <option value="">🖨 كل حالات الطباعة</option>
            <option value="non_imprime">⚪ Non imprimé</option>
            <option value="imprime">🟢 Imprimé</option>
            <option value="reimprime">🟠 Réimprimé</option>
          </select>
          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            className={"flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold " + (onlyMine ? "border-rose-600 bg-rose-600 text-white" : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100")}
          >
            <span>مهامي ({me?.name ?? "…"})</span>
            {myOpenOrderCount > 0 && (
              <span className={"rounded-full px-1.5 py-0.5 text-[10px] font-extrabold " + (onlyMine ? "bg-white text-rose-600" : "bg-rose-600 text-white")}>
                {myOpenOrderCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setOnlyUrgent((v) => !v)}
            className={"rounded-xl border px-3 py-1.5 text-xs font-bold " + (onlyUrgent ? "border-red-600 bg-red-600 text-white" : "border-slate-200 bg-slate-50 text-red-700")}
          >
            🔥 عاجل / Montage
          </button>
        </div>

        {/* شريط التصفية السريع بالحالة بنقرة واحدة */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { v: "", l: `الكل (${fmtNum(stats.clients)} زبون • ${fmtNum(stats.total)} صنف)`, cls: "bg-slate-900 text-white", off: "bg-slate-100 text-slate-700" },
              { v: "en_attente", l: `En attente (${stats.attente})`, cls: "bg-slate-700 text-white", off: "bg-slate-100 text-slate-600" },
              { v: "en_cours", l: `En cours (${stats.cours})`, cls: "bg-amber-500 text-white", off: "bg-amber-100 text-amber-800" },
              { v: "finie", l: `Finie (${stats.finie})`, cls: "bg-emerald-600 text-white", off: "bg-emerald-100 text-emerald-800" },
              { v: "annule", l: `Annulé (${stats.annule})`, cls: "bg-rose-600 text-white", off: "bg-rose-100 text-rose-700" },
            ].map((p) => (
              <button
                key={p.v}
                type="button"
                onClick={() => setFEtat(p.v)}
                className={"rounded-lg px-2.5 py-1 font-bold transition " + (fEtat === p.v ? p.cls : p.off + " hover:opacity-80")}
              >
                {p.l}
              </button>
            ))}
            {carriedCount > 0 && (
              <span className="rounded-lg bg-amber-50 px-2 py-1 font-bold text-amber-700">
                مُرحَّل: {carriedCount}
              </span>
            )}
          </div>
          {(fChannel || fTech || fWorker || fEtat || fPrint || onlyMine || onlyUrgent || search) && (
            <button
              onClick={() => { setSearch(""); setFChannel(""); setFTech(""); setFWorker(""); setFEtat(""); setFPrint(""); setOnlyMine(false); setOnlyUrgent(false); }}
              className="font-bold text-rose-600 hover:underline"
            >
              مسح الفلاتر ✕
            </button>
          )}
        </div>
      </div>

      {/* سطور الفواصل في Sérigraphie */}
      {origin === "serigraphie" && visibleSeps.length > 0 && (
        <div className="mb-3 space-y-1.5">
          {visibleSeps.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-xl border-2 border-dashed border-amber-300 bg-amber-50 px-4 py-2 text-xs font-extrabold text-amber-800">
              <span>▼ {s.label} ▼</span>
              {me?.role === "manager" && (
                <button
                  onClick={async () => { await supabase.from("workshop_separators").delete().eq("id", s.id); loadRows(true); }}
                  className="text-amber-500 hover:text-rose-600"
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-400">
          جارٍ تحميل جدول {monthLabel(month)}…
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white py-14 text-center text-sm text-slate-400">
          لا توجد طلبات مطابقة في هذا العرض — اضغط <b>+ طلب جديد</b> لإضافة أول طلب.
        </div>
      ) : (
        <>
          <TableView sheet={s} visibleGroups={visibleGroups} />

          <CardsView sheet={s} visibleGroups={visibleGroups} />

          {groupedOrders.length > limitShow && (
            <div className="mt-4 text-center">
              <button
                onClick={() => setLimitShow((n) => n + 60)}
                className="rounded-xl border border-slate-200 bg-white px-6 py-2 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
              >
                عرض المزيد ({visibleGroups.length} من {groupedOrders.length} زبون)
              </button>
            </div>
          )}
        </>
      )}

      {photoModal && <PhotoModal sheet={s} />}

      <PrintOrderModal
        target={printTarget}
        me={me}
        userMap={userMap}
        onClose={() => setPrintTarget(null)}
        onPrinted={applyPrintPatch}
        onToast={notifyToast}
      />

            <QuickOrderDrawer
        open={drawerOpen}
        origin={origin}
        appendToOrder={appendTarget}
        onClose={() => { setDrawerOpen(false); setAppendTarget(null); }}
        onSaved={() => {
          loadRows(true);
          loadMeta();
          notifyToast("تم حفظ الطلب بنجاح ✓");
        }}
      />

      <LineDetailsDrawer
        target={detailsTarget}
        me={me}
        channels={channels}
        stockItems={stockItems}
        bomCache={bomCache}
        onClose={() => setDetailsTarget(null)}
        onChanged={() => {
          loadRows(true);
          loadMeta();
        }}
        onToast={notifyToast}
      />
      </>
      )}
    </main>
  );
}
