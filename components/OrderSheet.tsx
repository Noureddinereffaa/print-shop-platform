"use client";
import QuickOrderDrawer from "@/components/QuickOrderDrawer";
import PhotoModal from "@/components/orders/PhotoModal";
import DefectiveModal from "@/components/orders/DefectiveModal";
import EtatWorkerModal from "@/components/orders/EtatWorkerModal";
import TableView from "@/components/orders/OrdersTableView";
import CardsView from "@/components/orders/OrdersCardsView";
import { useOrderSheet } from "@/components/orders/useOrderSheet";
import { getSheetMonths } from "@/lib/orderSheetHelpers";
import { fmtNum, monthLabel } from "@/lib/shop";
import { supabase } from "@/lib/supabase";

export default function OrderSheet({ origin }: { origin: "impression" | "serigraphie" }) {
  const s = useOrderSheet(origin);
  const visibleGroups = s.groupedOrders.slice(0, s.limitShow);
  const visibleSeps = s.separators.filter((sp: any) => !sp.month || s.month === "all" || s.month === "active" || sp.month === s.month);
  const {
    me, channels, users, techOptions, toast, fileRef, handlePhotoFile,
    search, setSearch, fChannel, setFChannel, fTech, setFTech, fWorker, setFWorker, fEtat, setFEtat,
    datePreset, setDatePreset, dateFrom, setDateFrom, dateTo, setDateTo, effectiveFrom, effectiveTo,
    onlyMine, setOnlyMine, onlyUrgent, setOnlyUrgent,
    canViewPage, canExport, canCreate,
    showSepInput, setShowSepInput, newSepText, setNewSepText, addSeparator,
    month, setMonth, setLimitShow, limitShow, pageSize, setPageSize, sortBy, setSortBy,
    stats, carriedCount, myOpenOrderCount, loading, filtered, groupedOrders,
    drawerOpen, setDrawerOpen, appendTarget, setAppendTarget, editOrderTarget, setEditOrderTarget,
    defectiveTarget, setDefectiveTarget, saveDefective, etatTarget, setEtatTarget, updateLineEtat,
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
        {getSheetMonths().map((m) => (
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
      <div className="mb-3 space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="🔍 بحث سريع: اسم الزبون، الصنف، الملاحظة، رقم الطلب..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-7 text-xs font-medium text-slate-800 outline-none transition focus:border-rose-400 focus:bg-white focus:ring-2 focus:ring-rose-100"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full px-1 text-[11px] font-bold text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                title="مسح البحث"
              >
                ✕
              </button>
            )}
          </div>
          <select value={fChannel} onChange={(e) => setFChannel(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-rose-400">
            <option value="">كل القنوات</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {origin === "impression" && (
            <select value={fTech} onChange={(e) => setFTech(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-rose-400">
              <option value="">كل الوجهات (Déstiner à)</option>
              {s.unifiedDestinations.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <select value={fWorker} onChange={(e) => setFWorker(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-rose-400">
            <option value="">كل الفريق</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select
            value={datePreset}
            onChange={(e) => {
              const v = e.target.value as any;
              setDatePreset(v);
              if (v !== "all" && v !== "today" && month !== "all" && month !== "active") {
                setMonth("all");
                setLimitShow(100);
              }
            }}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-rose-400"
            title="تصفية حسب اليوم أو الأسبوع أو فترة مخصصة"
          >
            <option value="all">📅 كل التواريخ</option>
            <option value="today">اليوم</option>
            <option value="yesterday">أمس</option>
            <option value="this_week">هذا الأسبوع</option>
            <option value="last_7">آخر 7 أيام</option>
            <option value="last_30">آخر 30 يوماً</option>
            <option value="custom">فترة مخصصة (من / إلى)</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-rose-400"
            title="ترتيب الجدول"
          >
            <option value="newest">↕ الأحدث أولاً</option>
            <option value="oldest">↕ الأقدم أولاً</option>
            <option value="urgent">🔥 العاجل أولاً</option>
            <option value="client">أ-ي اسم الزبون</option>
          </select>
          <button
            type="button"
            onClick={() => setOnlyMine((v) => !v)}
            className={"flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition " + (onlyMine ? "border-rose-600 bg-rose-600 text-white shadow-sm" : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100")}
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
            className={"rounded-xl border px-3 py-1.5 text-xs font-bold transition " + (onlyUrgent ? "border-red-600 bg-red-600 text-white shadow-sm" : "border-slate-200 bg-slate-50 text-red-700 hover:bg-red-50")}
          >
            🔥 عاجل / Montage
          </button>
          <button
            type="button"
            onClick={() => loadRows(true)}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
            title="تحديث البيانات"
          >
            ↻
          </button>
        </div>

        {/* شريط اختيار الفترة الزمنية المخصصة (عند تحديد فترة مخصصة أو نشطة) */}
        {(datePreset === "custom" || effectiveFrom || effectiveTo) && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-1.5 text-[11px]">
            <span className="font-bold text-indigo-800">📅 النطاق الزمني:</span>
            {datePreset === "custom" ? (
              <>
                <label className="flex items-center gap-1 font-semibold text-slate-600">
                  <span>من:</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-800"
                  />
                </label>
                <label className="flex items-center gap-1 font-semibold text-slate-600">
                  <span>إلى:</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-xs font-bold text-slate-800"
                  />
                </label>
              </>
            ) : (
              <span className="font-mono font-bold text-indigo-900">
                {effectiveFrom} ← {effectiveTo}
              </span>
            )}
            <button
              type="button"
              onClick={() => { setDatePreset("all"); setDateFrom(""); setDateTo(""); }}
              className="mr-auto rounded-lg bg-white px-2 py-0.5 font-bold text-rose-600 hover:bg-rose-50"
            >
              إلغاء التاريخ ✕
            </button>
          </div>
        )}

        {/* شريط التصفية السريع بالحالة بنقرة واحدة */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { v: "", l: `الكل (${fmtNum(stats.clients)} زبون • ${fmtNum(stats.total)} صنف)`, cls: "bg-slate-900 text-white shadow-sm", off: "bg-slate-100 text-slate-700" },
              { v: "en_attente", l: `En attente (${stats.attente})`, cls: "bg-slate-700 text-white shadow-sm", off: "bg-slate-100 text-slate-600" },
              { v: "imprime", l: `Imprimé (${stats.imprime})`, cls: "bg-indigo-600 text-white shadow-sm", off: "bg-indigo-100 text-indigo-800" },
              { v: "en_cours", l: `En cours (${stats.cours})`, cls: "bg-amber-500 text-white shadow-sm", off: "bg-amber-100 text-amber-800" },
              { v: "finie", l: `Finie (${stats.finie})`, cls: "bg-emerald-600 text-white shadow-sm", off: "bg-emerald-100 text-emerald-800" },
              { v: "annule", l: `Annulé (${stats.annule})`, cls: "bg-rose-600 text-white shadow-sm", off: "bg-rose-100 text-rose-700" },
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
          {(fChannel || fTech || fWorker || fEtat || datePreset !== "all" || onlyMine || onlyUrgent || search) && (
            <button
              onClick={() => { setSearch(""); setFChannel(""); setFTech(""); setFWorker(""); setFEtat(""); setDatePreset("all"); setDateFrom(""); setDateTo(""); setOnlyMine(false); setOnlyUrgent(false); }}
              className="rounded-lg bg-rose-50 px-2.5 py-1 font-bold text-rose-600 transition hover:bg-rose-100"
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
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400">
            <span>جارٍ تحميل جدول {monthLabel(month)}…</span>
            <span className="h-3 w-20 animate-pulse rounded bg-slate-200" />
          </div>
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white py-14 text-center">
          <div className="text-sm font-bold text-slate-600">
            {(fChannel || fTech || fWorker || fEtat || datePreset !== "all" || onlyMine || onlyUrgent || search)
              ? "لا توجد طلبات مطابقة للفلاتر المحددة"
              : `لا توجد طلبات مسجلة في ${monthLabel(month)}`}
          </div>
          <div className="mt-2 flex items-center justify-center gap-2">
            {(fChannel || fTech || fWorker || fEtat || datePreset !== "all" || onlyMine || onlyUrgent || search) ? (
              <button
                type="button"
                onClick={() => { setSearch(""); setFChannel(""); setFTech(""); setFWorker(""); setFEtat(""); setDatePreset("all"); setDateFrom(""); setDateTo(""); setOnlyMine(false); setOnlyUrgent(false); }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                مسح جميع الفلاتر
              </button>
            ) : canCreate ? (
              <button
                type="button"
                onClick={() => { setAppendTarget(null); setDrawerOpen(true); }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-rose-700"
              >
                + إضافة أول طلب
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <TableView sheet={s} visibleGroups={visibleGroups} />

          <CardsView sheet={s} visibleGroups={visibleGroups} />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs shadow-sm">
            <div className="font-semibold text-slate-500">
              عرض <b className="text-slate-800">{visibleGroups.length}</b> من أصل <b className="text-slate-800">{groupedOrders.length}</b> زبون
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <span>حجم الصفحة:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setPageSize(n);
                    setLimitShow(n);
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-700"
                >
                  {[30, 50, 100, 200].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              {groupedOrders.length > limitShow && (
                <button
                  onClick={() => setLimitShow((n) => n + pageSize)}
                  className="rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-slate-800"
                >
                  عرض +{Math.min(pageSize, groupedOrders.length - limitShow)} زبون
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {photoModal && <PhotoModal sheet={s} />}

      <DefectiveModal
        line={defectiveTarget}
        users={users}
        onClose={() => setDefectiveTarget(null)}
        onSave={saveDefective}
      />

      <EtatWorkerModal
        target={etatTarget}
        users={users}
        onClose={() => setEtatTarget(null)}
        onConfirm={updateLineEtat}
      />

      <QuickOrderDrawer
        open={drawerOpen}
        origin={origin}
        appendToOrder={appendTarget}
        editOrder={editOrderTarget}
        onClose={() => { setDrawerOpen(false); setAppendTarget(null); setEditOrderTarget(null); }}
        onSaved={() => {
          loadRows(true);
          loadMeta();
          notifyToast("تم حفظ الطلب بنجاح ✓");
        }}
      />
      </>
      )}
    </main>
  );
}
