import type { Product, Sale } from "@/lib/db";
import { getLocalDateKey } from "@/lib/offline";

export type ReportPeriod = "today" | "7d" | "30d" | "month" | "90d" | "all";

export interface ProductPerformance {
  id: string;
  name: string;
  category: string;
  qtySold: number;
  revenue: number;
  cost: number;
  profit: number;
  marginPct: number;
  currentStock: number;
  hasPurchasePrice: boolean;
}

export interface DeadStockItem {
  id: string;
  name: string;
  category: string;
  stock: number;
  unitCost: number;
  unitPrice: number;
  tiedCapital: number;
}

export interface DailyPoint {
  date: string;
  label: string;
  revenue: number;
  profit: number;
  transactions: number;
  units: number;
}

export interface HourlyPoint {
  hour: number;
  label: string;
  transactions: number;
  revenue: number;
}

export interface WeekdayPoint {
  dayIndex: number;
  label: string;
  transactions: number;
  revenue: number;
}

export interface BreakdownItem {
  name: string;
  transactions: number;
  units: number;
  revenue: number;
  profit: number;
  sharePct: number;
}

export interface EnrichedSale extends Sale {
  estimatedCost: number;
  estimatedProfit: number;
  itemsCount: number;
}

export interface SalesAnalyticsResult {
  periodLabel: string;
  grossRevenue: number;
  totalDiscounts: number;
  netRevenue: number;
  totalCost: number;
  netProfit: number;
  marginPct: number;
  totalTransactions: number;
  totalUnitsSold: number;
  averageBasket: number;
  revenueGrowthPct: number;
  profitGrowthPct: number;
  trafficGrowthPct: number;
  basketGrowthPct: number;
  missingCostProductsCount: number;
  dailySeries: DailyPoint[];
  hourlyTraffic: HourlyPoint[];
  weekdayTraffic: WeekdayPoint[];
  peakHour: HourlyPoint | null;
  bestWeekday: WeekdayPoint | null;
  paymentBreakdown: BreakdownItem[];
  categoryBreakdown: BreakdownItem[];
  productPerformance: ProductPerformance[];
  topProfitProducts: ProductPerformance[];
  losingOrLowMarginProducts: ProductPerformance[];
  deadStockProducts: DeadStockItem[];
  totalTiedCapital: number;
  outOfStockProducts: Product[];
  gainsInsights: string[];
  lossesInsights: string[];
  enrichedSales: EnrichedSale[];
}

function pctDelta(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export function formatFCFA(amount: number): string {
  return `${Math.round(amount).toLocaleString("fr-FR")} FCFA`;
}

function getDateWindow(
  period: ReportPeriod,
  selectedMonth: string
): { startMs: number; endMs: number; prevStartMs: number; prevEndMs: number; label: string } {
  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (period === "today") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const prevStart = new Date(start.getTime() - 24 * 60 * 60 * 1000);
    const prevEnd = new Date(start.getTime() - 1);
    return {
      startMs: start.getTime(),
      endMs: endOfToday.getTime(),
      prevStartMs: prevStart.getTime(),
      prevEndMs: prevEnd.getTime(),
      label: `Aujourd'hui (${now.toLocaleDateString("fr-FR")})`,
    };
  }

  if (period === "7d" || period === "30d" || period === "90d") {
    const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 0, 0, 0, 0);
    const span = endOfToday.getTime() - start.getTime();
    return {
      startMs: start.getTime(),
      endMs: endOfToday.getTime(),
      prevStartMs: start.getTime() - span - 1,
      prevEndMs: start.getTime() - 1,
      label: `${days} derniers jours`,
    };
  }

  if (period === "month") {
    const [y, m] = selectedMonth.split("-").map(Number);
    const start = new Date(y, m - 1, 1, 0, 0, 0, 0);
    const end = new Date(y, m, 0, 23, 59, 59, 999);
    const prevStart = new Date(y, m - 2, 1, 0, 0, 0, 0);
    const prevEnd = new Date(y, m - 1, 0, 23, 59, 59, 999);
    const monthName = start.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    return {
      startMs: start.getTime(),
      endMs: end.getTime(),
      prevStartMs: prevStart.getTime(),
      prevEndMs: prevEnd.getTime(),
      label: monthName.charAt(0).toUpperCase() + monthName.slice(1),
    };
  }

  return {
    startMs: 0,
    endMs: endOfToday.getTime(),
    prevStartMs: -1,
    prevEndMs: -1,
    label: "Depuis le début",
  };
}

export function computeSalesAnalytics(
  allSales: Sale[],
  allProducts: Product[],
  period: ReportPeriod,
  selectedMonth: string
): SalesAnalyticsResult {
  const window = getDateWindow(period, selectedMonth);

  const productMap = new Map<string, Product>();
  allProducts.forEach((p) => productMap.set(p.id, p));

  const getSaleTs = (s: Sale) => s.timestamp || new Date(s.date).getTime();

  const currentSales = allSales
    .filter((s) => {
      const ts = getSaleTs(s);
      return ts >= window.startMs && ts <= window.endMs;
    })
    .sort((a, b) => getSaleTs(b) - getSaleTs(a));

  const previousSales =
    window.prevStartMs >= 0
      ? allSales.filter((s) => {
          const ts = getSaleTs(s);
          return ts >= window.prevStartMs && ts <= window.prevEndMs;
        })
      : [];

  const calcTotals = (salesList: Sale[]) => {
    let gross = 0;
    let discounts = 0;
    let net = 0;
    let cost = 0;
    let units = 0;

    salesList.forEach((sale) => {
      const sub = Number(sale.subtotal) || Number(sale.total) || 0;
      const disc = Number(sale.discount) || 0;
      const tot = Number(sale.total) || Math.max(0, sub - disc);
      gross += sub;
      discounts += disc;
      net += tot;

      (sale.items || []).forEach((item) => {
        const prod = productMap.get(item.productId);
        const unitCost =
          item.purchasePrice !== undefined
            ? Number(item.purchasePrice)
            : Number(prod?.purchasePrice || 0);
        cost += unitCost * (Number(item.quantity) || 0);
        units += Number(item.quantity) || 0;
      });
    });

    const profit = net - cost;
    const count = salesList.length;
    const basket = count > 0 ? Math.round(net / count) : 0;
    return { gross, discounts, net, cost, profit, count, units, basket };
  };

  const curr = calcTotals(currentSales);
  const prev = calcTotals(previousSales);

  const marginPct = curr.net > 0 ? Math.round((curr.profit / curr.net) * 1000) / 10 : 0;

  // Per-product, per-category, per-payment, per-day, per-hour, per-weekday
  const prodStats = new Map<string, ProductPerformance>();
  const catStats = new Map<string, { transactions: Set<string>; units: number; revenue: number; profit: number }>();
  const payStats = new Map<string, { transactions: number; units: number; revenue: number; profit: number }>();
  const missingCostSet = new Set<string>();

  const hourlyMap: HourlyPoint[] = Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    label: `${String(h).padStart(2, "0")}h`,
    transactions: 0,
    revenue: 0,
  }));

  const weekdayLabels = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
  const weekdayMap: WeekdayPoint[] = weekdayLabels.map((label, idx) => ({
    dayIndex: idx,
    label,
    transactions: 0,
    revenue: 0,
  }));

  const dailyBuckets = new Map<string, DailyPoint>();
  const enrichedSales: EnrichedSale[] = [];

  currentSales.forEach((sale) => {
    const d = new Date(getSaleTs(sale));
    const dateKey = getLocalDateKey(d);
    const hour = d.getHours();
    const dayIdx = d.getDay();
    const saleSub = Number(sale.subtotal) || Number(sale.total) || 0;
    const saleDisc = Number(sale.discount) || 0;
    const saleTotal = Number(sale.total) || 0;
    const discountRatio = saleSub > 0 ? saleDisc / saleSub : 0;

    let saleCost = 0;
    let saleUnits = 0;

    (sale.items || []).forEach((item) => {
      const qty = Number(item.quantity) || 0;
      const itemGross = Number(item.total) || Number(item.price) * qty;
      const itemNet = itemGross * (1 - discountRatio);
      const prod = productMap.get(item.productId);
      const hasPurchase =
        (item.purchasePrice !== undefined && item.purchasePrice > 0) ||
        (prod?.purchasePrice !== undefined && prod.purchasePrice > 0);
      const unitCost =
        item.purchasePrice !== undefined
          ? Number(item.purchasePrice)
          : Number(prod?.purchasePrice || 0);
      if (!hasPurchase) missingCostSet.add(item.productId || item.productName);

      const itemCost = unitCost * qty;
      const itemProfit = itemNet - itemCost;
      saleCost += itemCost;
      saleUnits += qty;

      const key = item.productId || item.productName;
      const existing = prodStats.get(key) || {
        id: key,
        name: prod?.name || item.productName,
        category: prod?.category || "Général",
        qtySold: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
        marginPct: 0,
        currentStock: prod?.stock ?? 0,
        hasPurchasePrice: hasPurchase,
      };
      existing.qtySold += qty;
      existing.revenue += itemNet;
      existing.cost += itemCost;
      existing.profit += itemProfit;
      existing.hasPurchasePrice = existing.hasPurchasePrice || hasPurchase;
      existing.marginPct =
        existing.revenue > 0 ? Math.round((existing.profit / existing.revenue) * 1000) / 10 : 0;
      prodStats.set(key, existing);

      const catName = prod?.category || "Général";
      const catEntry = catStats.get(catName) || {
        transactions: new Set<string>(),
        units: 0,
        revenue: 0,
        profit: 0,
      };
      catEntry.transactions.add(sale.id);
      catEntry.units += qty;
      catEntry.revenue += itemNet;
      catEntry.profit += itemProfit;
      catStats.set(catName, catEntry);
    });

    const saleProfit = saleTotal - saleCost;
    enrichedSales.push({
      ...sale,
      estimatedCost: Math.round(saleCost),
      estimatedProfit: Math.round(saleProfit),
      itemsCount: saleUnits,
    });

    // Payment method
    const pm = sale.paymentMethod || "Espèces";
    const pmEntry = payStats.get(pm) || { transactions: 0, units: 0, revenue: 0, profit: 0 };
    pmEntry.transactions += 1;
    pmEntry.units += saleUnits;
    pmEntry.revenue += saleTotal;
    pmEntry.profit += saleProfit;
    payStats.set(pm, pmEntry);

    // Hourly & weekday traffic
    hourlyMap[hour].transactions += 1;
    hourlyMap[hour].revenue += saleTotal;

    weekdayMap[dayIdx].transactions += 1;
    weekdayMap[dayIdx].revenue += saleTotal;

    // Daily series bucket
    const existingDay = dailyBuckets.get(dateKey) || {
      date: dateKey,
      label: d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }),
      revenue: 0,
      profit: 0,
      transactions: 0,
      units: 0,
    };
    existingDay.revenue += saleTotal;
    existingDay.profit += saleProfit;
    existingDay.transactions += 1;
    existingDay.units += saleUnits;
    dailyBuckets.set(dateKey, existingDay);
  });

  // Build continuous daily series for chart clarity
  const dailySeries: DailyPoint[] = [];
  if (period === "7d" || period === "30d" || period === "month") {
    const cursor = new Date(window.startMs);
    const endLimit = new Date(window.endMs);
    while (cursor <= endLimit) {
      const k = getLocalDateKey(cursor);
      const found = dailyBuckets.get(k);
      dailySeries.push(
        found || {
          date: k,
          label:
            period === "month"
              ? String(cursor.getDate())
              : cursor.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }),
          revenue: 0,
          profit: 0,
          transactions: 0,
          units: 0,
        }
      );
      cursor.setDate(cursor.getDate() + 1);
    }
  } else {
    dailySeries.push(
      ...Array.from(dailyBuckets.values()).sort((a, b) => a.date.localeCompare(b.date))
    );
  }

  const productPerformance = Array.from(prodStats.values()).sort((a, b) => b.profit - a.profit);
  const topProfitProducts = productPerformance.slice(0, 8);

  // Losing or critically low margin (< 15%) products where purchase price is known
  const losingOrLowMarginProducts = productPerformance
    .filter((p) => p.hasPurchasePrice && (p.profit <= 0 || p.marginPct < 15))
    .sort((a, b) => a.profit - b.profit);

  // Dead stock: in-stock products with 0 sales in this period
  const soldIds = new Set(productPerformance.map((p) => p.id));
  const deadStockProducts: DeadStockItem[] = allProducts
    .filter((p) => p.stock > 0 && !soldIds.has(p.id))
    .map((p) => {
      const unitCost = Number(p.purchasePrice) || Number(p.price) || 0;
      return {
        id: p.id,
        name: p.name,
        category: p.category || "Général",
        stock: p.stock,
        unitCost,
        unitPrice: p.price,
        tiedCapital: p.stock * unitCost,
      };
    })
    .sort((a, b) => b.tiedCapital - a.tiedCapital);

  const totalTiedCapital = deadStockProducts.reduce((sum, p) => sum + p.tiedCapital, 0);
  const outOfStockProducts = allProducts.filter((p) => p.stock <= 0);

  const paymentBreakdown: BreakdownItem[] = Array.from(payStats.entries())
    .map(([name, val]) => ({
      name,
      transactions: val.transactions,
      units: val.units,
      revenue: Math.round(val.revenue),
      profit: Math.round(val.profit),
      sharePct: curr.net > 0 ? Math.round((val.revenue / curr.net) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const categoryBreakdown: BreakdownItem[] = Array.from(catStats.entries())
    .map(([name, val]) => ({
      name,
      transactions: val.transactions.size,
      units: val.units,
      revenue: Math.round(val.revenue),
      profit: Math.round(val.profit),
      sharePct: curr.net > 0 ? Math.round((val.revenue / curr.net) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  // Reorder weekdays Monday -> Sunday for readability
  const orderedWeekdays = [
    weekdayMap[1],
    weekdayMap[2],
    weekdayMap[3],
    weekdayMap[4],
    weekdayMap[5],
    weekdayMap[6],
    weekdayMap[0],
  ];

  const peakHour =
    hourlyMap.reduce<HourlyPoint | null>(
      (best, cur) => (cur.transactions > (best?.transactions || 0) ? cur : best),
      null
    ) || null;
  const bestWeekday =
    orderedWeekdays.reduce<WeekdayPoint | null>(
      (best, cur) => (cur.revenue > (best?.revenue || 0) ? cur : best),
      null
    ) || null;

  // Build plain-French actionable insights ("Ce qui vous fait gagner / perdre")
  const gainsInsights: string[] = [];
  const lossesInsights: string[] = [];

  if (topProfitProducts.length > 0) {
    const best = topProfitProducts[0];
    gainsInsights.push(
      `Produit n°1 en profit : "${best.name}" génère ${formatFCFA(best.profit)} (${best.qtySold} vendu${best.qtySold > 1 ? "s" : ""}, marge ${best.marginPct}%).`
    );
  }
  if (bestWeekday && bestWeekday.transactions > 0) {
    gainsInsights.push(
      `Meilleur jour d'affluence : ${bestWeekday.label} (${bestWeekday.transactions} vente${bestWeekday.transactions > 1 ? "s" : ""}, ${formatFCFA(bestWeekday.revenue)}).`
    );
  }
  if (peakHour && peakHour.transactions > 0) {
    gainsInsights.push(
      `Heure de pointe du trafic : autour de ${peakHour.label} (${peakHour.transactions} client${peakHour.transactions > 1 ? "s" : ""} servi${peakHour.transactions > 1 ? "s" : ""}).`
    );
  }
  if (paymentBreakdown.length > 0) {
    const topPay = paymentBreakdown[0];
    gainsInsights.push(
      `Mode de paiement favori : ${topPay.name} représente ${topPay.sharePct}% de votre chiffre d'affaires.`
    );
  }

  if (losingOrLowMarginProducts.length > 0) {
    const worst = losingOrLowMarginProducts[0];
    if (worst.profit < 0) {
      lossesInsights.push(
        `Vente à perte détectée sur "${worst.name}" : perte de ${formatFCFA(Math.abs(worst.profit))}. Vérifiez son prix de vente.`
      );
    } else {
      lossesInsights.push(
        `Marge faible sur "${worst.name}" (${worst.marginPct}% seulement). Envisagez d'ajuster son tarif ou négocier le prix fournisseur.`
      );
    }
  }
  if (deadStockProducts.length > 0) {
    lossesInsights.push(
      `${deadStockProducts.length} produit${deadStockProducts.length > 1 ? "s" : ""} sans aucune vente sur la période (${formatFCFA(totalTiedCapital)} de stock dormant immobilisé).`
    );
  }
  if (outOfStockProducts.length > 0) {
    lossesInsights.push(
      `${outOfStockProducts.length} produit${outOfStockProducts.length > 1 ? "s" : ""} en rupture de stock : risque de ventes manquées.`
    );
  }
  if (curr.discounts > 0) {
    const discPct = curr.gross > 0 ? Math.round((curr.discounts / curr.gross) * 1000) / 10 : 0;
    lossesInsights.push(
      `Remises accordées : -${formatFCFA(curr.discounts)} (${discPct}% du CA brut déduit de votre marge).`
    );
  }
  if (missingCostSet.size > 0) {
    lossesInsights.push(
      `${missingCostSet.size} produit${missingCostSet.size > 1 ? "s vendus n'ont" : " vendu n'a"} pas de prix d'achat renseigné : complétez-les pour un calcul de bénéfice 100% exact.`
    );
  }

  return {
    periodLabel: window.label,
    grossRevenue: Math.round(curr.gross),
    totalDiscounts: Math.round(curr.discounts),
    netRevenue: Math.round(curr.net),
    totalCost: Math.round(curr.cost),
    netProfit: Math.round(curr.profit),
    marginPct,
    totalTransactions: curr.count,
    totalUnitsSold: curr.units,
    averageBasket: curr.basket,
    revenueGrowthPct: pctDelta(curr.net, prev.net),
    profitGrowthPct: pctDelta(curr.profit, prev.profit),
    trafficGrowthPct: pctDelta(curr.count, prev.count),
    basketGrowthPct: pctDelta(curr.basket, prev.basket),
    missingCostProductsCount: missingCostSet.size,
    dailySeries,
    hourlyTraffic: hourlyMap,
    weekdayTraffic: orderedWeekdays,
    peakHour: peakHour && peakHour.transactions > 0 ? peakHour : null,
    bestWeekday: bestWeekday && bestWeekday.transactions > 0 ? bestWeekday : null,
    paymentBreakdown,
    categoryBreakdown,
    productPerformance,
    topProfitProducts,
    losingOrLowMarginProducts,
    deadStockProducts,
    totalTiedCapital: Math.round(totalTiedCapital),
    outOfStockProducts,
    gainsInsights,
    lossesInsights,
    enrichedSales,
  };
}
