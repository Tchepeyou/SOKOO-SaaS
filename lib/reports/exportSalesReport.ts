import { jsPDF } from "jspdf";
import type { SalesAnalyticsResult } from "./salesAnalytics";

interface ExportMeta {
  shopName: string;
  shopAddress?: string;
}

function pdfMoney(val: number): string {
  // Replace non-breaking space with normal space so jsPDF Helvetica renders cleanly
  return `${Math.round(val).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ")} FCFA`;
}

function sanitizeText(text: string): string {
  return String(text || "")
    .replace(/\u202f|\u00a0/g, " ")
    .replace(/[«»]/g, '"')
    .replace(/[’‘]/g, "'")
    .replace(/—|–/g, "-");
}

/**
 * Génère un rapport PDF A4 vectoriel multi-pages, net et prêt à imprimer/partager,
 * contenant : synthèse financière, trafic, ce qui fait gagner/perdre, graphiques vectoriels,
 * rentabilité par produit, stock dormant et journal détaillé des ventes.
 * Fonctionne 100% hors ligne !
 */
export async function downloadSalesReportPDF(
  analytics: SalesAnalyticsResult,
  meta: ExportMeta
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = 0;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 18) {
      doc.addPage();
      y = 16;
    }
  };

  // === HEADER BANNER ===
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageW, 34, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text("RAPPORT D'ANALYSE DES VENTES & TRAFIC", margin, 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(
    sanitizeText(`${meta.shopName}${meta.shopAddress ? "  |  " + meta.shopAddress : ""}`),
    margin,
    22
  );
  doc.setFontSize(9);
  doc.text(
    sanitizeText(
      `Periode : ${analytics.periodLabel}   |   Genere le ${new Date().toLocaleString("fr-FR")}`
    ),
    margin,
    28
  );

  y = 42;

  // === 1. SYNTHESE FINANCIERE & TRAFIC (2 rows of 4 cards) ===
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("1. Synthese Financiere & Trafic", margin, y);
  y += 5;

  const kpis = [
    {
      label: "Chiffre d'Affaires Net",
      val: pdfMoney(analytics.netRevenue),
      sub: `Evol: ${analytics.revenueGrowthPct >= 0 ? "+" : ""}${analytics.revenueGrowthPct}%`,
      accent: [16, 185, 129] as [number, number, number],
    },
    {
      label: "Benefice Net Estime",
      val: pdfMoney(analytics.netProfit),
      sub: `Marge nette : ${analytics.marginPct}%`,
      accent: [37, 99, 235] as [number, number, number],
    },
    {
      label: "Trafic (Ventes)",
      val: `${analytics.totalTransactions} clients`,
      sub: `${analytics.totalUnitsSold} articles vendus`,
      accent: [124, 58, 237] as [number, number, number],
    },
    {
      label: "Panier Moyen",
      val: pdfMoney(analytics.averageBasket),
      sub: `Remises : ${pdfMoney(analytics.totalDiscounts)}`,
      accent: [245, 158, 11] as [number, number, number],
    },
  ];

  const cardW = (contentW - 9) / 4;
  kpis.forEach((k, idx) => {
    const x = margin + idx * (cardW + 3);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, cardW, 22, 2.5, 2.5, "FD");

    doc.setFillColor(...k.accent);
    doc.rect(x, y, cardW, 1.5, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizeText(k.label), x + 2.5, y + 6.5);

    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitizeText(k.val), x + 2.5, y + 13.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(sanitizeText(k.sub), x + 2.5, y + 19);
  });
  y += 28;

  // === 2. DIAGNOSTIC : CE QUI VOUS FAIT GAGNER VS PERDRE ===
  ensureSpace(46);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("2. Diagnostic Clair : Gains & Points de Perte", margin, y);
  y += 5;

  const boxW = (contentW - 4) / 2;
  const gainsList =
    analytics.gainsInsights.length > 0
      ? analytics.gainsInsights
      : ["Enregistrez des ventes pour identifier vos produits les plus rentables."];
  const lossesList =
    analytics.lossesInsights.length > 0
      ? analytics.lossesInsights
      : ["Aucun point de perte critique detecte sur cette periode."];

  const renderLinesCount = (items: string[]) =>
    items.reduce((acc, item) => acc + doc.splitTextToSize(`- ${sanitizeText(item)}`, boxW - 6).length, 0);

  doc.setFontSize(8);
  const boxH = Math.max(28, Math.max(renderLinesCount(gainsList), renderLinesCount(lossesList)) * 4.2 + 12);

  // Gains box
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(margin, y, boxW, boxH, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(6, 95, 70);
  doc.text("CE QUI VOUS FAIT GAGNER", margin + 3, y + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  let gy = y + 11.5;
  gainsList.forEach((line) => {
    const wrapped = doc.splitTextToSize(`- ${sanitizeText(line)}`, boxW - 6);
    doc.text(wrapped, margin + 3, gy);
    gy += wrapped.length * 4 + 1;
  });

  // Losses box
  const lx = margin + boxW + 4;
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(254, 202, 202);
  doc.roundedRect(lx, y, boxW, boxH, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(153, 27, 27);
  doc.text("CE QUI VOUS FAIT PERDRE / VIGILANCE", lx + 3, y + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.setTextColor(15, 23, 42);
  let ly = y + 11.5;
  lossesList.forEach((line) => {
    const wrapped = doc.splitTextToSize(`- ${sanitizeText(line)}`, boxW - 6);
    doc.text(wrapped, lx + 3, ly);
    ly += wrapped.length * 4 + 1;
  });

  y += boxH + 8;

  // === 3. GRAPHIQUES VECTORIELS : EVOLUTION CA & TRAFIC PAR JOUR ===
  ensureSpace(64);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("3. Evolution des Ventes & Trafic", margin, y);
  y += 5;

  const chartH = 44;
  const leftChartW = contentW * 0.58;
  const rightChartW = contentW - leftChartW - 4;

  // Left chart: Daily Revenue bar chart
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, leftChartW, chartH + 10, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text("Evolution du Chiffre d'Affaires", margin + 3, y + 6);

  const series = analytics.dailySeries.slice(-15);
  const maxRev = Math.max(1, ...series.map((d) => d.revenue));
  const plotX = margin + 4;
  const plotY = y + 10;
  const plotW = leftChartW - 8;
  const plotH = chartH - 8;

  if (series.length > 0 && analytics.netRevenue > 0) {
    const barGap = 1.2;
    const barW = Math.max(2, (plotW - barGap * (series.length - 1)) / series.length);
    series.forEach((pt, idx) => {
      const h = (pt.revenue / maxRev) * plotH;
      const bx = plotX + idx * (barW + barGap);
      const by = plotY + plotH - h;
      doc.setFillColor(16, 185, 129);
      if (h > 0.5) {
        doc.rect(bx, by, barW, h, "F");
      }
      if (idx % Math.max(1, Math.ceil(series.length / 6)) === 0) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(sanitizeText(pt.label), bx, plotY + plotH + 4.5);
      }
    });
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text("Aucune vente sur la periode", plotX + 10, plotY + plotH / 2);
  }

  // Right chart: Traffic by Weekday
  const rx = margin + leftChartW + 4;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rx, y, rightChartW, chartH + 10, 2.5, 2.5, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text("Trafic par Jour de la Semaine", rx + 3, y + 6);

  const wdays = analytics.weekdayTraffic;
  const maxTx = Math.max(1, ...wdays.map((d) => d.transactions));
  const rPlotX = rx + 4;
  const rPlotW = rightChartW - 8;
  const rBarW = (rPlotW - 6 * 2) / 7;

  wdays.forEach((wd, idx) => {
    const h = (wd.transactions / maxTx) * plotH;
    const bx = rPlotX + idx * (rBarW + 2);
    const by = plotY + plotH - h;
    doc.setFillColor(37, 99, 235);
    if (h > 0.5) {
      doc.rect(bx, by, rBarW, h, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(wd.label, bx + 1, plotY + plotH + 4.5);
    if (wd.transactions > 0) {
      doc.setFontSize(6.5);
      doc.setTextColor(37, 99, 235);
      doc.text(String(wd.transactions), bx + 1.5, Math.max(plotY + 3, by - 1));
    }
  });

  y += chartH + 16;

  // === 4. MODES DE PAIEMENT & CATEGORIES ===
  if (analytics.paymentBreakdown.length > 0 || analytics.categoryBreakdown.length > 0) {
    ensureSpace(32);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("4. Repartition par Paiement & Categorie", margin, y);
    y += 5;

    const halfW = (contentW - 4) / 2;
    const rowsCount = Math.max(analytics.paymentBreakdown.length, analytics.categoryBreakdown.length, 1);
    const panelH = Math.min(48, rowsCount * 6 + 11);

    // Payments
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, y, halfW, panelH, 2.5, 2.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text("Modes de Paiement", margin + 3, y + 6);

    let py = y + 11;
    analytics.paymentBreakdown.slice(0, 6).forEach((p) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeText(`${p.name} (${p.transactions})`), margin + 3, py);
      doc.setFont("helvetica", "bold");
      doc.text(sanitizeText(`${pdfMoney(p.revenue)} (${p.sharePct}%)`), margin + halfW - 3, py, {
        align: "right",
      });
      py += 5.5;
    });

    // Categories
    const cx = margin + halfW + 4;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, y, halfW, panelH, 2.5, 2.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text("Categories", cx + 3, y + 6);

    let cy = y + 11;
    analytics.categoryBreakdown.slice(0, 6).forEach((c) => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeText(`${c.name} (${c.units} u.)`), cx + 3, cy);
      doc.setFont("helvetica", "bold");
      doc.text(sanitizeText(`${pdfMoney(c.revenue)} (${c.sharePct}%)`), cx + halfW - 3, cy, {
        align: "right",
      });
      cy += 5.5;
    });

    y += panelH + 8;
  }

  // === 5. TABLEAU RENTABILITE PAR PRODUIT ===
  ensureSpace(30);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("5. Rentabilite Detaillee par Produit", margin, y);
  y += 5;

  const drawProdHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text("Produit", margin + 2, y + 4.8);
    doc.text("Qte", margin + 68, y + 4.8, { align: "right" });
    doc.text("CA Net", margin + 98, y + 4.8, { align: "right" });
    doc.text("Cout Achat", margin + 126, y + 4.8, { align: "right" });
    doc.text("Benefice", margin + 154, y + 4.8, { align: "right" });
    doc.text("Marge", margin + 170, y + 4.8, { align: "right" });
    doc.text("Stock", margin + contentW - 2, y + 4.8, { align: "right" });
    y += 8.5;
  };

  drawProdHeader();

  if (analytics.productPerformance.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("Aucun produit vendu sur cette periode.", margin + 2, y + 2);
    y += 8;
  } else {
    analytics.productPerformance.forEach((p, idx) => {
      if (y > pageH - 22) {
        doc.addPage();
        y = 16;
        drawProdHeader();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 4, contentW, 6.2, "F");
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      const truncatedName = sanitizeText(p.name).slice(0, 32);
      doc.text(truncatedName, margin + 2, y);
      doc.text(String(p.qtySold), margin + 68, y, { align: "right" });
      doc.text(pdfMoney(p.revenue), margin + 98, y, { align: "right" });
      doc.text(p.hasPurchasePrice ? pdfMoney(p.cost) : "-", margin + 126, y, { align: "right" });

      if (p.profit < 0) doc.setTextColor(185, 28, 28);
      else doc.setTextColor(5, 150, 105);
      doc.setFont("helvetica", "bold");
      doc.text(pdfMoney(p.profit), margin + 154, y, { align: "right" });

      doc.setTextColor(51, 65, 85);
      doc.setFont("helvetica", "normal");
      doc.text(`${p.marginPct}%`, margin + 170, y, { align: "right" });
      doc.text(String(p.currentStock), margin + contentW - 2, y, { align: "right" });
      y += 6.2;
    });
  }

  y += 5;

  // === 6. STOCK DORMANT (IF ANY) ===
  if (analytics.deadStockProducts.length > 0) {
    ensureSpace(26);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `6. Stock Dormant - 0 vente sur la periode (${pdfMoney(analytics.totalTiedCapital)} immobilises)`,
      margin,
      y
    );
    y += 5;

    doc.setFillColor(254, 243, 199);
    doc.rect(margin, y, contentW, 6.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(146, 64, 14);
    doc.text("Produit", margin + 2, y + 4.5);
    doc.text("Categorie", margin + 80, y + 4.5);
    doc.text("En stock", margin + 135, y + 4.5, { align: "right" });
    doc.text("Capital immobilise", margin + contentW - 2, y + 4.5, { align: "right" });
    y += 8;

    analytics.deadStockProducts.slice(0, 15).forEach((d) => {
      ensureSpace(7);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeText(d.name).slice(0, 38), margin + 2, y);
      doc.text(sanitizeText(d.category).slice(0, 22), margin + 80, y);
      doc.text(String(d.stock), margin + 135, y, { align: "right" });
      doc.setFont("helvetica", "bold");
      doc.text(pdfMoney(d.tiedCapital), margin + contentW - 2, y, { align: "right" });
      y += 5.8;
    });
    y += 5;
  }

  // === 7. JOURNAL DETAILLE DES VENTES ===
  ensureSpace(28);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Journal Detaille des Ventes (${analytics.enrichedSales.length})`, margin, y);
  y += 5;

  const drawSalesHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentW, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.3);
    doc.setTextColor(51, 65, 85);
    doc.text("Date / Heure", margin + 2, y + 4.8);
    doc.text("Ticket", margin + 32, y + 4.8);
    doc.text("Articles", margin + 52, y + 4.8);
    doc.text("Paiement", margin + 114, y + 4.8);
    doc.text("Remise", margin + 142, y + 4.8, { align: "right" });
    doc.text("Total TTC", margin + 163, y + 4.8, { align: "right" });
    doc.text("Benefice", margin + contentW - 2, y + 4.8, { align: "right" });
    y += 8.5;
  };

  drawSalesHeader();

  if (analytics.enrichedSales.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("Aucune transaction enregistree sur cette periode.", margin + 2, y + 2);
  } else {
    analytics.enrichedSales.slice(0, 150).forEach((s, idx) => {
      if (y > pageH - 22) {
        doc.addPage();
        y = 16;
        drawSalesHeader();
      }
      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y - 4, contentW, 6, "F");
      }
      const d = new Date(s.timestamp || s.date);
      const dtStr = `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
      const itemsSummary = (s.items || [])
        .map((i) => `${i.quantity}x ${i.productName}`)
        .join(", ");

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);
      doc.text(dtStr, margin + 2, y);
      doc.text(`#${s.id.split("-")[0].toUpperCase()}`, margin + 32, y);
      doc.setTextColor(15, 23, 42);
      doc.text(sanitizeText(itemsSummary).slice(0, 34), margin + 52, y);
      doc.setTextColor(71, 85, 105);
      doc.text(sanitizeText(s.paymentMethod || "Especes").slice(0, 12), margin + 114, y);
      doc.text(s.discount > 0 ? `-${Math.round(s.discount)}` : "-", margin + 142, y, {
        align: "right",
      });
      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(pdfMoney(s.total), margin + 163, y, { align: "right" });
      doc.setTextColor(s.estimatedProfit >= 0 ? 5 : 185, s.estimatedProfit >= 0 ? 150 : 28, s.estimatedProfit >= 0 ? 105 : 28);
      doc.text(pdfMoney(s.estimatedProfit), margin + contentW - 2, y, { align: "right" });
      y += 6;
    });
  }

  // === FOOTERS ON ALL PAGES ===
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      sanitizeText(`Sokoo — Rapport d'analyse detaille (${meta.shopName})`),
      margin,
      pageH - 7.5
    );
    doc.text(`Page ${p} / ${totalPages}`, pageW - margin, pageH - 7.5, { align: "right" });
  }

  const safeSlug = meta.shopName.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 24) || "Boutique";
  const dateStamp = new Date().toISOString().slice(0, 10);
  doc.save(`Rapport_Ventes_${safeSlug}_${dateStamp}.pdf`);
}

/**
 * Génère un fichier CSV détaillé compatible Excel (séparateur ';', UTF-8 BOM)
 * contenant la synthèse, la rentabilité par produit, le trafic et le journal complet des ventes.
 */
export function downloadSalesReportCSV(
  analytics: SalesAnalyticsResult,
  meta: ExportMeta
) {
  const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines: string[] = [];

  lines.push([esc("RAPPORT D'ANALYSE DES VENTES & TRAFIC"), esc(meta.shopName)].join(";"));
  lines.push([esc("Periode"), esc(analytics.periodLabel)].join(";"));
  lines.push([esc("Genere le"), esc(new Date().toLocaleString("fr-FR"))].join(";"));
  lines.push("");

  lines.push(esc("=== 1. SYNTHESE FINANCIERE & TRAFIC ==="));
  lines.push(["Indicateur", "Valeur"].map(esc).join(";"));
  lines.push(["Chiffre d'affaires brut (FCFA)", analytics.grossRevenue].map(esc).join(";"));
  lines.push(["Remises accordees (FCFA)", analytics.totalDiscounts].map(esc).join(";"));
  lines.push(["Chiffre d'affaires net (FCFA)", analytics.netRevenue].map(esc).join(";"));
  lines.push(["Cout d'achat estime (FCFA)", analytics.totalCost].map(esc).join(";"));
  lines.push(["Benefice net estime (FCFA)", analytics.netProfit].map(esc).join(";"));
  lines.push(["Taux de marge (%)", analytics.marginPct].map(esc).join(";"));
  lines.push(["Trafic (Nombre de ventes / clients)", analytics.totalTransactions].map(esc).join(";"));
  lines.push(["Articles vendus", analytics.totalUnitsSold].map(esc).join(";"));
  lines.push(["Panier moyen (FCFA)", analytics.averageBasket].map(esc).join(";"));
  lines.push(["Stock dormant immobilise (FCFA)", analytics.totalTiedCapital].map(esc).join(";"));
  lines.push("");

  lines.push(esc("=== 2. RENTABILITE PAR PRODUIT ==="));
  lines.push(
    ["Produit", "Categorie", "Quantite vendue", "CA Net (FCFA)", "Cout Achat (FCFA)", "Benefice Net (FCFA)", "Marge (%)", "Stock Actuel"]
      .map(esc)
      .join(";")
  );
  analytics.productPerformance.forEach((p) => {
    lines.push(
      [
        p.name,
        p.category,
        p.qtySold,
        Math.round(p.revenue),
        Math.round(p.cost),
        Math.round(p.profit),
        p.marginPct,
        p.currentStock,
      ]
        .map(esc)
        .join(";")
    );
  });
  lines.push("");

  lines.push(esc("=== 3. TRAFIC PAR JOUR ==="));
  lines.push(["Date", "Ventes (Trafic)", "Articles", "CA Net (FCFA)", "Benefice (FCFA)"].map(esc).join(";"));
  analytics.dailySeries.forEach((d) => {
    lines.push([d.date, d.transactions, d.units, Math.round(d.revenue), Math.round(d.profit)].map(esc).join(";"));
  });
  lines.push("");

  lines.push(esc("=== 4. JOURNAL DETAILLE DES VENTES ==="));
  lines.push(
    ["Date", "Heure", "Ticket", "Vendeur", "Mode de paiement", "Articles", "Remise (FCFA)", "Total Net (FCFA)", "Benefice Estime (FCFA)"]
      .map(esc)
      .join(";")
  );
  analytics.enrichedSales.forEach((s) => {
    const dt = new Date(s.timestamp || s.date);
    const itemsText = (s.items || []).map((i) => `${i.quantity}x ${i.productName}`).join(" | ");
    lines.push(
      [
        dt.toLocaleDateString("fr-FR"),
        dt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        `#${s.id.split("-")[0].toUpperCase()}`,
        s.user || "Vendeur",
        s.paymentMethod || "Especes",
        itemsText,
        Math.round(s.discount || 0),
        Math.round(s.total || 0),
        Math.round(s.estimatedProfit || 0),
      ]
        .map(esc)
        .join(";")
    );
  });

  const csvContent = lines.join("\n");
  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeSlug = meta.shopName.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 24) || "Boutique";
  a.href = url;
  a.download = `Analyse_Ventes_${safeSlug}_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
