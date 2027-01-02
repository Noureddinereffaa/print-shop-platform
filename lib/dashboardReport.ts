import { Etat, ETAT_LABEL, fmtDateTime, fmtNum, StockRow } from "@/lib/shop";

export interface DashboardReportPayload {
  periodLabel: string;
  generatedBy: string;
  canSeeCosts: boolean;
  stats: {
    ordersCount: number;
    linesCount: number;
    totalQty: number;
    goodQty: number;
    completionPct: number;
    qualityPct: number;
    defectivePct: number;
    avgQtyPerOrder: number;
    avgOrdersPerDay: number;
    activeDays: number;
    estimatedCostDzd: number;
    defectiveCostDzd: number;
    pricedLinesCount: number;
    attente: number;
    imprime: number;
    cours: number;
    urgent: number;
    finie: number;
    annule: number;
    defectiveTotal: number;
    defectiveCount: number;
  };
  stockPeriodStats: {
    inTotal: number;
    outTotal: number;
    adjustPlus: number;
    adjustMinus: number;
    netChange: number;
    movesCount: number;
  };
  commercialStats: {
    label: string;
    ordersCount: number;
    lines: number;
    qty: number;
    open: number;
    finie: number;
    completionPct: number;
    defective: number;
  }[];
  workerStats: {
    name: string;
    role: string;
    total: number;
    finie: number;
    open: number;
    stageTransitions: number;
    completionPct: number;
  }[];
  dailyChart: { date: string; الطلبات: number; القطع: number }[];
  channelChart: { name: string; الكمية: number }[];
  techChart: { name: string; الطلبات: number }[];
  workerLoad: { name: string; role: string; count: number }[];
  defectiveList: any[];
  movesInPeriod: any[];
  stock: StockRow[];
  filteredLines: any[];
  users: any[];
  accountsList: any[];
  effectiveFrom: string;
  effectiveTo: string;
}

function csvCell(v: unknown): string {
  const s = String(v ?? "").replace(/\r?\n/g, " ").trim();
  return `"${s.replace(/"/g, '""')}"`;
}

function formatStageWorkers(line: any): string {
  if (Array.isArray(line.etat_history) && line.etat_history.length > 0) {
    return line.etat_history
      .map((h: any) => `${ETAT_LABEL[h.etat as Etat] ?? h.etat}: ${h.worker} (${fmtDateTime(h.at)})`)
      .join(" | ");
  }
  return line.etat_worker_name || "—";
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function downloadSummaryCsvReport(p: DashboardReportPayload) {
  const userMap = new Map(p.users.map((u) => [u.id, u.name]));
  const accMap = new Map(p.accountsList.map((a) => [a.id, a.label]));
  const rows: string[][] = [];

  rows.push(["=== التقرير الإداري والمالي والتشغيلي الشامل — منصة المطبعة ==="]);
  rows.push(["الفترة المختارة", p.periodLabel, "تاريخ استخراج التقرير", new Date().toLocaleString("fr-FR"), "بواسطة", p.generatedBy]);
  rows.push([]);

  rows.push(["1. الحسابات التنفيذية ومؤشرات الأداء"]);
  rows.push([
    "إجمالي الطلبات (الزبائن)",
    "إجمالي الأصناف",
    "إجمالي القطع المطلوبة",
    "القطع السليمة",
    "القطع الفاسدة",
    "نسبة الجودة",
    "نسبة الإنجاز (Finie)",
    "متوسط القطع لكل طلب",
    "أيام النشاط",
    "معدل الطلبات/يوم",
    ...(p.canSeeCosts ? ["التكلفة التقديرية (دج)", "خسارة التالف التقديرية (دج)", "أصناف مسعّرة"] : []),
  ]);
  rows.push([
    String(p.stats.ordersCount),
    String(p.stats.linesCount),
    String(p.stats.totalQty),
    String(p.stats.goodQty),
    String(p.stats.defectiveTotal),
    `${p.stats.qualityPct}%`,
    `${p.stats.completionPct}%`,
    String(p.stats.avgQtyPerOrder),
    String(p.stats.activeDays),
    String(p.stats.avgOrdersPerDay),
    ...(p.canSeeCosts
      ? [String(p.stats.estimatedCostDzd), String(p.stats.defectiveCostDzd), `${p.stats.pricedLinesCount}/${p.stats.linesCount}`]
      : []),
  ]);
  rows.push([]);

  rows.push(["2. توزيع حالات الإنتاج"]);
  rows.push(["En attente", "Imprimé", "En cours", "Finie", "Annulé", "عاجل مفتوح"]);
  rows.push([
    String(p.stats.attente),
    String(p.stats.imprime),
    String(p.stats.cours),
    String(p.stats.finie),
    String(p.stats.annule),
    String(p.stats.urgent),
  ]);
  rows.push([]);

  rows.push(["3. حسابات المخزون في الفترة"]);
  rows.push(["عدد الحركات", "إجمالي الدخول (+)", "إجمالي الخروج/الإنتاج (-)", "تسوية جرد (+)", "تسوية جرد (-)", "صافي التغير"]);
  rows.push([
    String(p.stockPeriodStats.movesCount),
    String(p.stockPeriodStats.inTotal),
    String(p.stockPeriodStats.outTotal),
    String(p.stockPeriodStats.adjustPlus),
    String(p.stockPeriodStats.adjustMinus),
    String(p.stockPeriodStats.netChange),
  ]);
  rows.push([]);

  rows.push(["4. أداء الحسابات والكومرسيال"]);
  rows.push(["الحساب", "الطلبات", "الأصناف", "إجمالي القطع", "قيد العمل", "منتهية", "نسبة الإنجاز", "المنتجات الفاسدة"]);
  for (const c of p.commercialStats) {
    rows.push([
      c.label,
      String(c.ordersCount),
      String(c.lines),
      String(c.qty),
      String(c.open),
      String(c.finie),
      `${c.completionPct}%`,
      String(c.defective),
    ]);
  }
  rows.push([]);

  rows.push(["5. أداء الطاقم والعمال (حسب الإسناد والمراحل)"]);
  rows.push(["العامل", "الدور", "إجمالي الأصناف", "منتهية", "مفتوحة", "نسبة الإنجاز", "تغييرات Etat المنفذة"]);
  for (const w of p.workerStats) {
    rows.push([
      w.name,
      w.role,
      String(w.total),
      String(w.finie),
      String(w.open),
      `${w.completionPct}%`,
      String(w.stageTransitions),
    ]);
  }
  rows.push([]);

  rows.push(["6. النشاط اليومي خلال الفترة"]);
  rows.push(["التاريخ", "عدد الطلبات", "إجمالي القطع"]);
  for (const d of p.dailyChart) rows.push([d.date, String(d.الطلبات), String(d.القطع)]);
  rows.push([]);

  rows.push(["7. التوزيع حسب القنوات (Page)"]);
  rows.push(["القناة", "إجمالي القطع", "الحصة %"]);
  const chTotal = p.channelChart.reduce((a, b) => a + b.الكمية, 0) || 1;
  for (const ch of p.channelChart) rows.push([ch.name, String(ch.الكمية), `${Math.round((ch.الكمية / chTotal) * 100)}%`]);
  rows.push([]);

  rows.push(["8. التوزيع حسب التقنية / الوجهة (Déstiner à)"]);
  rows.push(["التقنية / الوجهة", "عدد الأصناف", "الحصة %"]);
  const tTotal = p.techChart.reduce((a, b) => a + b.الطلبات, 0) || 1;
  for (const t of p.techChart) rows.push([t.name, String(t.الطلبات), `${Math.round((t.الطلبات / tTotal) * 100)}%`]);
  rows.push([]);

  rows.push(["9. جرد المخزون الحالي"]);
  rows.push(["الخامة / الكيس", "الوحدة", "المتاح الفعلي", "المحجوز", "الصافي", "الحد الأدنى", "الحالة"]);
  for (const s of p.stock) {
    rows.push([
      s.name,
      s.unit,
      String(s.on_hand),
      String(s.reserved),
      String(s.available),
      String(s.min_qty),
      s.available <= s.min_qty ? "نقص تحت الحد" : "متوفر",
    ]);
  }
  rows.push([]);

  rows.push(["10. حركات المخزون واستهلاك الوصفات (BOM) في الفترة"]);
  rows.push(["التاريخ والوقت", "الصنف / الخامة", "الاتجاه", "الكمية", "السبب", "المستخدم"]);
  for (const m of p.movesInPeriod) {
    const dir = m.direction === "in" ? "دخول (+)" : m.direction === "out" ? "خروج / خصم (-)" : "جرد / حجز (±)";
    rows.push([
      fmtDateTime(m.created_at),
      m.stock_items?.name ?? "—",
      dir,
      `${m.qty} ${m.stock_items?.unit ?? ""}`.trim(),
      m.reason ?? "—",
      m.users?.name ?? "النظام",
    ]);
  }
  rows.push([]);

  if (p.defectiveList.length > 0) {
    rows.push(["11. سجل المنتجات الفاسدة / التالف"]);
    rows.push(["الزبون", "المنتج", "الكمية الفاسدة", "العامل المسؤول", "السبب"]);
    for (const d of p.defectiveList) {
      rows.push([
        d.orders?.customers?.name ?? "—",
        d.article_text ?? "—",
        String(d.defective_qty ?? 0),
        d.defective_worker_name ?? "—",
        d.defective_reason ?? "—",
      ]);
    }
    rows.push([]);
  }

  rows.push(["12. التفاصيل الكاملة لجميع الطلبات والأصناف في الفترة"]);
  rows.push([
    "رقم الطلب",
    "تاريخ الطلب",
    "تاريخ التسليم",
    "القناة (Page)",
    "الزبون",
    "الأولوية",
    "أُدخل بواسطة",
    "الصنف (Article)",
    "تفاصيل المنتج",
    "الكمية",
    "الوجهة (Déstiner à)",
    "الحالة (Etat)",
    "سجل العمال والمراحل",
    "الكمية الفاسدة",
    "المسؤول عن التلف",
    "سبب التلف",
    "المصمم (Infographe)",
    "السيريغرافي",
    "المصور (Vidéographe)",
    "الملاحظة العامة للزبون",
    "خصم المخزون/BOM",
  ]);
  for (const l of p.filteredLines) {
    rows.push([
      l.orders?.order_no ?? "—",
      l.orders?.date ?? "—",
      l.orders?.due_date ?? "—",
      l.orders?.channels?.name ?? "—",
      l.orders?.customers?.name ?? "—",
      l.orders?.priority === "urgent" ? "عاجل (Urgent)" : "عادي",
      l.orders?.created_by_account_id ? accMap.get(l.orders.created_by_account_id) ?? "—" : "—",
      l.article_text ?? "—",
      l.details ?? "—",
      l.qty_detail && l.qty_detail !== "غير محدد" ? l.qty_detail : String(l.quantite ?? 0),
      l.technique ?? "—",
      ETAT_LABEL[l.etat as Etat] ?? l.etat ?? "—",
      formatStageWorkers(l),
      String(l.defective_qty ?? 0),
      l.defective_worker_name ?? "—",
      l.defective_reason ?? "—",
      l.infographe_id ? userMap.get(l.infographe_id) ?? "—" : "—",
      l.serigraphe_id ? userMap.get(l.serigraphe_id) ?? "—" : "—",
      l.photographer_id ? userMap.get(l.photographer_id) ?? "—" : "—",
      l.orders?.notes ?? "—",
      l.attributes?.stock_deducted ? "نعم (مخصوم)" : l.attributes?.stock_reserved ? "محجوز" : "لا",
    ]);
  }

  const csvContent = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const fileSuffix = p.effectiveFrom || p.effectiveTo ? `${p.effectiveFrom || "start"}_to_${p.effectiveTo || "now"}` : "all";
  a.href = url;
  a.download = `rapport-complet-${fileSuffix}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function openSummaryPrintReport(p: DashboardReportPayload) {
  const accMap = new Map(p.accountsList.map((a) => [a.id, a.label]));
  const lowStockItems = p.stock.filter((s) => s.available <= s.min_qty);

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>التقرير الإداري الشامل — ${escHtml(p.periodLabel)}</title>
  <style>
    body { font-family: Tahoma, Arial, sans-serif; color: #0f172a; margin: 18px; font-size: 11px; line-height: 1.45; }
    h1 { font-size: 18px; margin: 0 0 4px; color: #be123c; }
    h2 { font-size: 13px; margin: 16px 0 6px; padding-bottom: 4px; border-bottom: 2px solid #e2e8f0; color: #0f172a; }
    .meta { color: #64748b; font-size: 11px; margin-bottom: 14px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 10px; background: #f8fafc; }
    .kpi b { display: block; font-size: 15px; color: #0f172a; }
    .kpi span { font-size: 10px; color: #475569; }
    .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: right; vertical-align: top; }
    th { background: #0f172a; color: #ffffff; font-size: 10px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .no-print { margin-bottom: 12px; }
    @media print { .no-print { display: none; } body { margin: 8mm; } }
  </style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()" style="background:#e11d48;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:bold;cursor:pointer;">🖨 طباعة / حفظ بصيغة PDF</button>
  </div>
  <h1>التقرير الإداري والمالي والتشغيلي الشامل — منصة المطبعة</h1>
  <div class="meta">الفترة: <b>${escHtml(p.periodLabel)}</b> • تاريخ الاستخراج: ${escHtml(new Date().toLocaleString("fr-FR"))} • بواسطة: ${escHtml(p.generatedBy)}</div>

  <div class="kpis">
    <div class="kpi"><b>${fmtNum(p.stats.ordersCount)} طلب (${fmtNum(p.stats.linesCount)} صنف)</b><span>متوسط ${p.stats.avgOrdersPerDay} طلب/يوم (${p.stats.activeDays} أيام نشاط)</span></div>
    <div class="kpi"><b>${fmtNum(p.stats.totalQty)} قطعة</b><span>سليمة: ${fmtNum(p.stats.goodQty)} • متوسط ${fmtNum(p.stats.avgQtyPerOrder)}/طلب</span></div>
    <div class="kpi"><b>${p.stats.completionPct}% (${fmtNum(p.stats.finie)} منتهية)</b><span>قيد العمل: ${fmtNum(p.stats.cours)} • Imprimé: ${fmtNum(p.stats.imprime)}</span></div>
    <div class="kpi"><b>${p.stats.qualityPct}% جودة (${fmtNum(p.stats.defectiveTotal)} فاسد)</b><span>نسبة التالف: ${p.stats.defectivePct}%</span></div>
  </div>
  ${p.canSeeCosts ? `
  <div class="kpis">
    <div class="kpi"><b>${fmtNum(p.stats.estimatedCostDzd)} دج</b><span>التكلفة التقديرية (${p.stats.pricedLinesCount} صنف مسعّر)</span></div>
    <div class="kpi"><b>${fmtNum(p.stats.defectiveCostDzd)} دج</b><span>خسارة التالف التقديرية</span></div>
    <div class="kpi"><b>+${fmtNum(p.stockPeriodStats.inTotal)} / -${fmtNum(p.stockPeriodStats.outTotal)}</b><span>المخزون: دخول vs صرف إنتاج</span></div>
    <div class="kpi"><b>${lowStockItems.length} نواقص</b><span>صافي حركة المخزون: ${p.stockPeriodStats.netChange >= 0 ? "+" : ""}${fmtNum(p.stockPeriodStats.netChange)}</span></div>
  </div>` : ""}

  <div class="grid2">
    <div>
      <h2>1. أداء الحسابات والكومرسيال</h2>
      <table>
        <thead><tr><th>الحساب</th><th>الطلبات</th><th>الأصناف</th><th>القطع</th><th>منتهي</th><th>إنجاز</th><th>فاسد</th></tr></thead>
        <tbody>
          ${p.commercialStats.map((c) => `<tr><td>${escHtml(c.label)}</td><td>${c.ordersCount}</td><td>${c.lines}</td><td>${fmtNum(c.qty)}</td><td>${c.finie}</td><td>${c.completionPct}%</td><td>${fmtNum(c.defective)}</td></tr>`).join("")}
        </tbody>
      </table>
    </div>
    <div>
      <h2>2. أداء الطاقم والعمال</h2>
      <table>
        <thead><tr><th>العامل</th><th>الدور</th><th>المسند</th><th>منتهي</th><th>مفتوح</th><th>إنجاز</th><th>حركات Etat</th></tr></thead>
        <tbody>
          ${p.workerStats.length === 0 ? `<tr><td colspan="7">لا توجد بيانات عمال في هذه الفترة</td></tr>` : p.workerStats.map((w) => `<tr><td>${escHtml(w.name)}</td><td>${escHtml(w.role)}</td><td>${w.total}</td><td>${w.finie}</td><td>${w.open}</td><td>${w.completionPct}%</td><td>${w.stageTransitions}</td></tr>`).join("")}
        </tbody>
      </table>
    </div>
  </div>

  <h2>3. حركات المخزون واستهلاك الوصفات (BOM) في الفترة (${p.movesInPeriod.length})</h2>
  <table>
    <thead><tr><th>التاريخ</th><th>الخامة / الكيس</th><th>الاتجاه</th><th>الكمية</th><th>السبب</th><th>المستخدم</th></tr></thead>
    <tbody>
      ${p.movesInPeriod.length === 0 ? `<tr><td colspan="6">لا توجد حركات مخزون مسجلة في هذه الفترة</td></tr>` : p.movesInPeriod.slice(0, 120).map((m) => `<tr><td>${escHtml(fmtDateTime(m.created_at))}</td><td>${escHtml(m.stock_items?.name ?? "—")}</td><td>${m.direction === "in" ? "دخول (+)" : m.direction === "out" ? "خصم (-)" : "جرد (±)"}</td><td>${fmtNum(m.qty)} ${escHtml(m.stock_items?.unit ?? "")}</td><td>${escHtml(m.reason ?? "—")}</td><td>${escHtml(m.users?.name ?? "النظام")}</td></tr>`).join("")}
    </tbody>
  </table>

  <h2>4. التفاصيل الكاملة للطلبات والأصناف (${p.filteredLines.length})</h2>
  <table>
    <thead><tr><th>التاريخ</th><th>القناة</th><th>الزبون</th><th>الحساب</th><th>الصنف والتفاصيل</th><th>الكمية</th><th>الوجهة</th><th>الحالة والعمال</th><th>فاسد</th><th>ملاحظة الزبون</th></tr></thead>
    <tbody>
      ${p.filteredLines.map((l) => `<tr>
        <td>${escHtml(l.orders?.date ?? "—")}</td>
        <td>${escHtml(l.orders?.channels?.name ?? "—")}</td>
        <td><b>${escHtml(l.orders?.customers?.name ?? "—")}</b></td>
        <td>${escHtml(l.orders?.created_by_account_id ? accMap.get(l.orders.created_by_account_id) ?? "—" : "—")}</td>
        <td><b>${escHtml(l.article_text)}</b>${l.details ? `<br/><small>${escHtml(l.details)}</small>` : ""}</td>
        <td>${escHtml(l.qty_detail && l.qty_detail !== "غير محدد" ? l.qty_detail : fmtNum(l.quantite))}</td>
        <td>${escHtml(l.technique ?? "—")}</td>
        <td><b>${escHtml(ETAT_LABEL[l.etat as Etat] ?? l.etat)}</b><br/><small>${escHtml(formatStageWorkers(l))}</small></td>
        <td>${Number(l.defective_qty ?? 0) > 0 ? `${fmtNum(l.defective_qty)} (${escHtml(l.defective_reason ?? "")}${l.defective_worker_name ? ` — 👤 ${escHtml(l.defective_worker_name)}` : ""})` : "—"}</td>
        <td>${escHtml(l.orders?.notes ?? "—")}</td>
      </tr>`).join("")}
    </tbody>
  </table>
</body>
</html>`;

  const w = window.open("", "_blank");
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}
