// lib/printSlip.ts — تجهيز وطباعة بطاقة الطلب (Fiche de Fabrication / Bon d'Impression)

import { fmtNum } from "@/lib/shop";

function esc(v: any): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildOrderPrintHtml({
  order,
  lines,
  infographeName,
  videographeName,
  printedBy,
  isReprint,
  reprintCount,
  reprintReason,
}: {
  order: any;
  lines: any[];
  infographeName?: string;
  videographeName?: string;
  printedBy?: string;
  isReprint: boolean;
  reprintCount: number;
  reprintReason?: string;
}): string {
  if (!order?.id || !Array.isArray(lines) || lines.length === 0) {
    throw new Error("بيانات الطلب غير مكتملة لتجهيز ورقة الطباعة");
  }

  const nowStr = new Date().toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const rowsHtml = lines
    .map((l, idx) => {
      const qty = l.qty_detail === "غير محدد" ? "—" : (l.qty_detail ?? fmtNum(l.quantite));
      const extras = [
        l.details ? `<div><b>Détails:</b> ${esc(l.details)}</div>` : "",
        l.remarque ? `<div><b>Note:</b> ${esc(l.remarque)}</div>` : "",
      ].join("");
      return `
        <tr>
          <td class="c">${idx + 1}</td>
          <td><b>${esc(l.article_text)}</b>${extras}</td>
          <td class="c"><b>${esc(qty)}</b></td>
          <td>${esc(l.technique)}</td>
          <td>${esc(l.etat)}</td>
        </tr>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="fr" dir="ltr">
<head>
<meta charset="utf-8" />
<title>Bon d'impression ${esc(order.order_no ?? order.id)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Tahoma, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
  .title { font-size: 20px; font-weight: 800; }
  .badge { display: inline-block; padding: 3px 10px; border-radius: 6px; font-size: 11px; font-weight: 700; }
  .badge-reprint { background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; }
  .badge-first { background: #d1fae5; color: #065f46; border: 1px solid #10b981; }
  .badge-urgent { background: #fee2e2; color: #991b1b; border: 1px solid #ef4444; margin-left: 6px; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; margin-bottom: 14px; }
  .meta div { font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  th { background: #0f172a; color: #fff; text-align: left; padding: 7px 8px; font-size: 11px; }
  td { border: 1px solid #cbd5e1; padding: 7px 8px; vertical-align: top; }
  .c { text-align: center; }
  .notes { border: 1px dashed #94a3b8; border-radius: 8px; padding: 8px 10px; background: #fffbeb; margin-bottom: 12px; }
  .foot { border-top: 1px solid #cbd5e1; padding-top: 8px; display: flex; justify-content: space-between; font-size: 10px; color: #475569; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <div class="title">FICHE DE FABRICATION / IMPRESSION</div>
      <div style="margin-top:4px;font-family:monospace;">N° ${esc(order.order_no ?? order.id)} • Date: ${esc(order.date ?? "")}</div>
    </div>
    <div style="text-align:right;">
      <span class="badge ${isReprint ? "badge-reprint" : "badge-first"}">
        ${isReprint ? `RÉIMPRESSION #${reprintCount + 1}` : "PREMIÈRE IMPRESSION"}
      </span>
      ${order.priority === "urgent" ? '<span class="badge badge-urgent">URGENT</span>' : ""}
    </div>
  </div>

  <div class="meta">
    <div><b>Client :</b> ${esc(order.customers?.name ?? "—")}</div>
    <div><b>Page / Canal :</b> ${esc(order.channels?.name ?? "—")}</div>
    <div><b>Infographe :</b> ${esc(infographeName || "—")}</div>
    <div><b>Vidéographe :</b> ${esc(videographeName || "—")}</div>
    <div><b>Date livraison :</b> ${esc(order.due_date || "—")}</div>
    <div><b>État opérationnel :</b> ${esc(order.etat ?? "en_attente")}</div>
  </div>

  ${order.notes ? `<div class="notes"><b>Remarque générale :</b> ${esc(order.notes)}</div>` : ""}
  ${isReprint && reprintReason ? `<div class="notes" style="background:#fef3c7;"><b>Motif de réimpression :</b> ${esc(reprintReason)}</div>` : ""}

  <table>
    <thead>
      <tr>
        <th class="c" style="width:36px;">#</th>
        <th>Article & Détails</th>
        <th class="c" style="width:76px;">Qté</th>
        <th style="width:130px;">Technique</th>
        <th style="width:90px;">État</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="foot">
    <span>Imprimé par : ${esc(printedBy || "—")}</span>
    <span>Date d'impression : ${esc(nowStr)}</span>
  </div>
</body>
</html>`;
}

export async function openPrintDialogWithHtml(html: string): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("الطباعة غير متاحة في هذه البيئة");
  }
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      throw new Error("تعذّر تهيئة إطار الطباعة في المتصفح");
    }
    doc.open();
    doc.write(html);
    doc.close();

    await new Promise((r) => setTimeout(r, 150));
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  } finally {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  }
}
