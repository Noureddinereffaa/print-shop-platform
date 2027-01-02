import { Etat, ETAT_LABEL, fmtDateTime, fmtNum, StockRow } from "@/lib/shop";

export interface DashboardReportPayload {
  periodLabel: string;
  generatedBy: string;
  stats: {
    ordersCount: number;
    linesCount: number;
    totalQty: number;
    completionPct: number;
    defectivePct: number;
    attente: number;
    imprime: number;
    cours: number;
    urgent: number;
    finie: number;
    annule: number;
    defectiveTotal: number;
    defectiveCount: number;
  };
  commercialStats: {
    label: string;
    ordersCount: number;
    lines: number;
    qty: number;
    open: number;
    finie: number;
    defective: number;
  }[];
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

  rows.push(["=== التقرير الإداري والتشغيلي الشامل — منصة المطبعة ==="]);
  rows.push(["الفترة المختارة", p.periodLabel, "تاريخ استخراج التقرير", new Date().toLocaleString("fr-FR"), "بواسطة", p.generatedBy]);
  rows.push([]);

  rows.push(["1. الملخص التنفيذي"]);
  rows.push([
    "إجمالي الطلبات (الزبائن)",
    "إجمالي الأصناف",
    "إجمالي القطع",
    "نسبة الإنجاز",
    "En attente",
    "Imprimé",
    "En cours",
    "Finie",
    "Annulé",
    "عاجل مفتوح",
    "المنتجات الفاسدة (قطعة)",
    "نسبة التالف",
  ]);
  rows.push([
    String(p.stats.ordersCount),
    String(p.stats.linesCount),
    String(p.stats.totalQty),
    `${p.stats.completionPct}%`,
    String(p.stats.attente),
    String(p.stats.imprime),
    String(p.stats.cours),
    String(p.stats.finie),
    String(p.stats.annule),
    String(p.stats.urgent),
    String(p.stats.defectiveTotal),
    `${p.stats.defectivePct}%`,
  ]);
  rows.push([]);

  rows.push(["2. أداء الحسابات والكومرسيال"]);
  rows.push(["الحساب", "الطلبات", "الأصناف", "إجمالي القطع", "قيد العمل", "منتهية", "المنتجات الفاسدة"]);
  for (const c of p.commercialStats) {
    rows.push([c.label, String(c.ordersCount), String(c.lines), String(c.qty), String(c.open), String(c.finie), String(c.defective)]);
  }
  rows.push([]);

  rows.push(["3. التوزيع حسب القنوات (Page)"]);
  rows.push(["القناة", "إجمالي القطع"]);
  for (const ch of p.channelChart) rows.push([ch.name, String(ch.الكمية)]);
  rows.push([]);

  rows.push(["4. التوزيع حسب التقنية / الوجهة (Déstiner à)"]);
  rows.push(["التقنية / الوجهة", "عدد الأصناف"]);
  for (const t of p.techChart) rows.push([t.name, String(t.الطلبات)]);
  rows.push([]);

  rows.push(["5. حركات المخزون واستهلاك الوصفات (BOM) في الفترة"]);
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
    rows.push(["6. سجل المنتجات الفاسدة / التالف"]);
    rows.push(["الزبون", "المنتج", "الكمية الفاسدة", "السبب"]);
    for (const d of p.defectiveList) {
      rows.push([d.orders?.customers?.name ?? "—", d.article_text ?? "—", String(d.defective_qty ?? 0), d.defective_reason ?? "—"]);
    }
    rows.push([]);
  }

  rows.push(["7. التفاصيل الكاملة لجميع الطلبات والأصناف في الفترة"]);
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
  const userMap = new Map(p.users.map((u) => [u.id, u.name]));
  const accMap = new Map(p.accountsList.map((a) => [a.id, a.label]));

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>التقرير الشامل — ${escHtml(p.periodLabel)}</title>
  <style>
    body { font-family: Tahoma, Arial, sans-serif; color: #0f172a; margin: 20px; font-size: 11px; }
    h1 { font-size: 18px; margin: 0 0 4px; color: #be123c; }
    h2 { font-size: 13px; margin: 18px 0 6px; padding-bottom: 4px; border-bottom: 2px solid #e2e8f0; color: #0f172a; }
    .meta { color: #64748b; font-size: 11px; margin-bottom: 14px; }
    .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 10px; background: #f8fafc; }
    .kpi b { display: block; font-size: 16px; color: #0f172a; }
    .kpi span { font-size: 10px; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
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
  <h1>التقرير الإداري والتشغيلي الشامل — منصة المطبعة</h1>
  <div class="meta">الفترة: <b>${escHtml(p.periodLabel)}</b> • تاريخ التقرير: ${escHtml(new Date().toLocaleString("fr-FR"))} • استُخرج بواسطة: ${escHtml(p.generatedBy)}</div>

  <div class="kpis">
    <div class="kpi"><b>${fmtNum(p.stats.ordersCount)}</b><span>إجمالي الطلبات (الزبائن)</span></div>
    <div class="kpi"><b>${fmtNum(p.stats.linesCount)}</b><span>إجمالي الأصناف</span></div>
    <div class="kpi"><b>${fmtNum(p.stats.totalQty)}</b><span>إجمالي القطع</span></div>
    <div class="kpi"><b>${p.stats.completionPct}% (${fmtNum(p.stats.finie)})</b><span>نسبة الإنجاز (Finie)</span></div>
    <div class="kpi"><b>${fmtNum(p.stats.defectiveTotal)} (${p.stats.defectivePct}%)</b><span>المنتجات الفاسدة</span></div>
  </div>

  <h2>1. أداء الحسابات والكومرسيال</h2>
  <table>
    <thead><tr><th>الحساب</th><th>الطلبات</th><th>الأصناف</th><th>القطع</th><th>مفتوح</th><th>منتهي</th><th>فاسد</th></tr></thead>
    <tbody>
      ${p.commercialStats.map((c) => `<tr><td>${escHtml(c.label)}</td><td>${c.ordersCount}</td><td>${c.lines}</td><td>${fmtNum(c.qty)}</td><td>${c.open}</td><td>${c.finie}</td><td>${fmtNum(c.defective)}</td></tr>`).join("")}
    </tbody>
  </table>

  <h2>2. حركات المخزون واستهلاك الوصفات (BOM) في الفترة (${p.movesInPeriod.length})</h2>
  <table>
    <thead><tr><th>التاريخ</th><th>الخامة / الكيس</th><th>الاتجاه</th><th>الكمية</th><th>السبب</th><th>المستخدم</th></tr></thead>
    <tbody>
      ${p.movesInPeriod.length === 0 ? `<tr><td colspan="6">لا توجد حركات مخزون مسجلة في هذه الفترة</td></tr>` : p.movesInPeriod.slice(0, 120).map((m) => `<tr><td>${escHtml(fmtDateTime(m.created_at))}</td><td>${escHtml(m.stock_items?.name ?? "—")}</td><td>${m.direction === "in" ? "دخول (+)" : m.direction === "out" ? "خصم (-)" : "جرد (±)"}</td><td>${fmtNum(m.qty)} ${escHtml(m.stock_items?.unit ?? "")}</td><td>${escHtml(m.reason ?? "—")}</td><td>${escHtml(m.users?.name ?? "النظام")}</td></tr>`).join("")}
    </tbody>
  </table>

  <h2>3. التفاصيل الكاملة للطلبات والأصناف (${p.filteredLines.length})</h2>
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
        <td>${Number(l.defective_qty ?? 0) > 0 ? `${fmtNum(l.defective_qty)} (${escHtml(l.defective_reason ?? "")})` : "—"}</td>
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
