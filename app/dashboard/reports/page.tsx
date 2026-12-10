"use client";

import { useState, useMemo, useEffect } from "react";
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  ShoppingBag,
  PiggyBank,
  Calendar,
  Download,
  FileSpreadsheet,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Wallet,
  PackageX,
  Loader2,
} from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { useLocation } from "@/lib/contexts/LocationContext";
import { usePlan } from "@/lib/contexts/PlanContext";
import { UpgradeGate } from "@/components/dashboard/UpgradeGate";
import { db } from "@/lib/db";
import {
  computeSalesAnalytics,
  formatFCFA,
  type ReportPeriod,
} from "@/lib/reports/salesAnalytics";
import {
  downloadSalesReportPDF,
  downloadSalesReportCSV,
} from "@/lib/reports/exportSalesReport";
import { toast } from "sonner";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

const PERIOD_TABS: { id: ReportPeriod; label: string }[] = [
  { id: "today", label: "Aujourd'hui" },
  { id: "7d", label: "7 jours" },
  { id: "30d", label: "30 jours" },
  { id: "month", label: "Par mois" },
  { id: "90d", label: "3 mois" },
  { id: "all", label: "Tout" },
];

export default function ReportsPage() {
  const { activeLocationId } = useLocation();
  const { entitlements } = usePlan();
  const [isMounted, setIsMounted] = useState(false);
  const [period, setPeriod] = useState<ReportPeriod>("30d");
  const [trafficMode, setTrafficMode] = useState<"daily" | "hourly" | "weekday">("daily");
  const [productTab, setProductTab] = useState<"profitable" | "alerts" | "dead">("profitable");
  const [isExportingPDF, setIsExportingPDF] = useState(false);

  const [selectedMonth, setSelectedMonth] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  });

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const activeLocation = useLiveQuery(
    () => (activeLocationId ? db.locations.get(activeLocationId) : undefined),
    [activeLocationId]
  );

  const allSales =
    useLiveQuery(() => {
      if (activeLocationId) {
        return db.sales.where("locationId").equals(activeLocationId).toArray();
      }
      return [];
    }, [activeLocationId]) || [];

  const allProducts =
    useLiveQuery(() => {
      if (activeLocationId) {
        return db.products.where("locationId").equals(activeLocationId).toArray();
      }
      return [];
    }, [activeLocationId]) || [];

  const monthOptions = useMemo(() => {
    const options = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
      options.push({ value, label: label.charAt(0).toUpperCase() + label.slice(1) });
    }
    return options;
  }, []);

  const analytics = useMemo(
    () => computeSalesAnalytics(allSales, allProducts, period, selectedMonth),
    [allSales, allProducts, period, selectedMonth]
  );

  const handleExportPDF = async () => {
    if (!entitlements.canUseAdvancedReports) {
      toast.error("L'export PDF des rapports avancés est réservé au forfait Business.");
      return;
    }
    setIsExportingPDF(true);
    try {
      await downloadSalesReportPDF(analytics, {
        shopName: activeLocation?.name || "Ma Boutique Sokoo",
        shopAddress: activeLocation?.address || undefined,
      });
      toast.success("Rapport PDF détaillé téléchargé !");
    } catch (e) {
      console.error("Erreur génération PDF:", e);
      toast.error("Impossible de générer le PDF.");
    } finally {
      setIsExportingPDF(false);
    }
  };

  const handleExportCSV = () => {
    if (!entitlements.canUseAdvancedReports) {
      toast.error("L'export CSV des rapports avancés est réservé au forfait Business.");
      return;
    }
    try {
      downloadSalesReportCSV(analytics, {
        shopName: activeLocation?.name || "Ma Boutique Sokoo",
        shopAddress: activeLocation?.address || undefined,
      });
      toast.success("Fichier Excel / CSV détaillé téléchargé !");
    } catch (e) {
      console.error("Erreur export CSV:", e);
      toast.error("Impossible d'exporter le fichier CSV.");
    }
  };

  if (!isMounted) {
    return (
      <div className="p-8 text-center text-slate-500 animate-pulse">
        Chargement de vos analyses...
      </div>
    );
  }

  // Les rapports avancés sont exclusivement inclus dans Business / Enterprise (et Essai gratuit 14j)
  if (!entitlements.canUseAdvancedReports) {
    return <UpgradeGate feature="reports" currentPlanLabel={entitlements.label} />;
  }

  return (
    <div className="space-y-6 pb-10 animate-in fade-in duration-300">
      {/* Header & Export Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <BarChart3 className="h-7 w-7 text-brand-blue" />
            Analyses &amp; Rapports de Ventes
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Suivez l&apos;évolution de vos ventes, votre trafic client, vos gains et vos points de perte.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl shadow-sm transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Exporter Excel (CSV)
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={isExportingPDF}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl shadow-sm transition-colors disabled:opacity-60"
          >
            {isExportingPDF ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {isExportingPDF ? "Génération..." : "Télécharger Rapport PDF"}
          </button>
        </div>
      </div>

      {/* Period Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-2 rounded-2xl border border-slate-200/70">
        <div className="flex flex-wrap items-center gap-1.5">
          {PERIOD_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPeriod(tab.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                period === tab.id
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {period === "month" && (
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5">
            <Calendar className="w-4 h-4 text-slate-400" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
            >
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* 4 Clean Executive KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Chiffre d'Affaires Net"
          value={formatFCFA(analytics.netRevenue)}
          subtitle={
            analytics.totalDiscounts > 0
              ? `Dont -${formatFCFA(analytics.totalDiscounts)} de remises`
              : "Total net encaissé"
          }
          growthPct={period !== "all" ? analytics.revenueGrowthPct : undefined}
          icon={<TrendingUp className="w-5 h-5 text-emerald-600" />}
          iconBg="bg-emerald-50"
        />
        <KpiCard
          title="Bénéfice Net Estimé"
          value={formatFCFA(analytics.netProfit)}
          subtitle={`Taux de marge nette : ${analytics.marginPct}%`}
          growthPct={period !== "all" ? analytics.profitGrowthPct : undefined}
          icon={<PiggyBank className="w-5 h-5 text-blue-600" />}
          iconBg="bg-blue-50"
          valueTone={analytics.netProfit < 0 ? "text-red-600" : "text-slate-900"}
        />
        <KpiCard
          title="Trafic (Clients Servis)"
          value={String(analytics.totalTransactions)}
          subtitle={`${analytics.totalUnitsSold} article${analytics.totalUnitsSold > 1 ? "s" : ""} vendu${analytics.totalUnitsSold > 1 ? "s" : ""}`}
          growthPct={period !== "all" ? analytics.trafficGrowthPct : undefined}
          icon={<ShoppingBag className="w-5 h-5 text-purple-600" />}
          iconBg="bg-purple-50"
        />
        <KpiCard
          title="Panier Moyen"
          value={formatFCFA(analytics.averageBasket)}
          subtitle={
            analytics.peakHour
              ? `Pic de trafic vers ${analytics.peakHour.label}`
              : "Moyenne par ticket"
          }
          growthPct={period !== "all" ? analytics.basketGrowthPct : undefined}
          icon={<Wallet className="w-5 h-5 text-amber-600" />}
          iconBg="bg-amber-50"
        />
      </div>

      {/* Diagnostic Clair : Ce qui vous fait gagner vs Ce qui vous fait perdre */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            Ce qui vous fait gagner le plus
          </div>
          {analytics.gainsInsights.length > 0 ? (
            <ul className="space-y-2 text-sm text-slate-700">
              {analytics.gainsInsights.map((line, i) => (
                <li key={i} className="flex items-start gap-2 leading-snug">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mt-1.5 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">
              Enregistrez vos premières ventes pour découvrir vos produits les plus rentables et vos
              meilleurs créneaux horaires.
            </p>
          )}
        </div>

        <div className="bg-rose-50/50 border border-rose-200/80 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-rose-800 font-bold text-sm">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            Ce qui vous fait perdre / Points d&apos;attention
          </div>
          {analytics.lossesInsights.length > 0 ? (
            <ul className="space-y-2 text-sm text-slate-700">
              {analytics.lossesInsights.map((line, i) => (
                <li key={i} className="flex items-start gap-2 leading-snug">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 mt-1.5 shrink-0" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">
              Aucun point de perte détecté sur la période : vos marges et vos stocks sont sains.
            </p>
          )}
        </div>
      </div>

      {/* Main Charts: Sales & Profit Evolution + Traffic Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Évolution du Chiffre d&apos;Affaires &amp; Bénéfice
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{analytics.periodLabel}</p>
            </div>
            <div className="flex items-center gap-3 text-xs font-medium">
              <span className="flex items-center gap-1.5 text-emerald-700">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> CA Net
              </span>
              <span className="flex items-center gap-1.5 text-blue-700">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600" /> Bénéfice
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={analytics.dailySeries}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="caGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                  tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
                />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    formatFCFA(Number(value || 0)),
                    name === "revenue" ? "CA Net" : "Bénéfice Net",
                  ]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    boxShadow: "0 4px 12px rgb(0 0 0 / 0.08)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#caGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  fill="url(#profitGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Traffic Chart with Daily / Weekday / Hourly switch */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-blue-600" />
                Analyse du Trafic
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Nombre de ventes / clients servis</p>
            </div>
            <div className="flex bg-slate-100 p-0.5 rounded-lg text-[11px] font-semibold">
              {[
                { id: "daily", label: "Jours" },
                { id: "weekday", label: "Semaine" },
                { id: "hourly", label: "Heures" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTrafficMode(m.id as any)}
                  className={`px-2.5 py-1 rounded-md transition-colors ${
                    trafficMode === m.id
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={
                  trafficMode === "daily"
                    ? analytics.dailySeries
                    : trafficMode === "weekday"
                    ? analytics.weekdayTraffic
                    : analytics.hourlyTraffic.filter(
                        (h) => h.hour >= 7 && h.hour <= 22 || h.transactions > 0
                      )
                }
                margin={{ top: 8, right: 8, left: -22, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  tick={{ fill: "#94a3b8", fontSize: 11 }}
                />
                <Tooltip
                  formatter={(value: any) => [`${value} vente(s)`, "Trafic"]}
                  cursor={{ fill: "#f8fafc" }}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    boxShadow: "0 4px 12px rgb(0 0 0 / 0.08)",
                  }}
                />
                <Bar dataKey="transactions" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Payment Methods & Categories Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-4">Modes de Paiement</h3>
          {analytics.paymentBreakdown.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">Aucune vente enregistrée.</p>
          ) : (
            <div className="space-y-3.5">
              {analytics.paymentBreakdown.map((item) => (
                <div key={item.name}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-700">
                      {item.name} ({item.transactions} vente{item.transactions > 1 ? "s" : ""})
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatFCFA(item.revenue)} • {item.sharePct}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-blue-600 h-2 rounded-full"
                      style={{ width: `${Math.max(4, item.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-4">Performance par Catégorie</h3>
          {analytics.categoryBreakdown.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">Aucune donnée sur cette période.</p>
          ) : (
            <div className="space-y-3.5">
              {analytics.categoryBreakdown.slice(0, 6).map((cat) => (
                <div key={cat.name}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-700">
                      {cat.name} ({cat.units} unité{cat.units > 1 ? "s" : ""})
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatFCFA(cat.revenue)} • Profit : {formatFCFA(cat.profit)}
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-500 h-2 rounded-full"
                      style={{ width: `${Math.max(4, cat.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Product Profitability & Dead Stock Tabs */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <h3 className="text-base font-bold text-slate-900">Analyse Détaillée par Produit</h3>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setProductTab("profitable")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                productTab === "profitable"
                  ? "bg-emerald-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              Plus rentables ({analytics.productPerformance.length})
            </button>
            <button
              type="button"
              onClick={() => setProductTab("alerts")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                productTab === "alerts"
                  ? "bg-rose-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              Marges faibles / Pertes ({analytics.losingOrLowMarginProducts.length})
            </button>
            <button
              type="button"
              onClick={() => setProductTab("dead")}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                productTab === "dead"
                  ? "bg-amber-600 text-white"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
              }`}
            >
              Stock dormant ({analytics.deadStockProducts.length})
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {productTab !== "dead" ? (
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-white border-b border-slate-100 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Produit</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Qté vendue</th>
                  <th className="px-5 py-3.5 font-semibold text-right">CA Net</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Coût d&apos;achat</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Bénéfice Net</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Marge</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {(productTab === "profitable"
                  ? analytics.productPerformance
                  : analytics.losingOrLowMarginProducts
                ).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-slate-400">
                      {productTab === "profitable"
                        ? "Aucune vente enregistrée sur cette période."
                        : "Aucun produit en perte ou marge critique."}
                    </td>
                  </tr>
                ) : (
                  (productTab === "profitable"
                    ? analytics.productPerformance
                    : analytics.losingOrLowMarginProducts
                  ).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{p.name}</p>
                        <p className="text-xs text-slate-400">{p.category}</p>
                      </td>
                      <td className="px-5 py-3.5 text-right font-medium text-slate-700">
                        {p.qtySold}
                      </td>
                      <td className="px-5 py-3.5 text-right font-medium text-slate-800">
                        {formatFCFA(p.revenue)}
                      </td>
                      <td className="px-5 py-3.5 text-right text-slate-500">
                        {p.hasPurchasePrice ? formatFCFA(p.cost) : "Non renseigné"}
                      </td>
                      <td
                        className={`px-5 py-3.5 text-right font-bold ${
                          p.profit < 0 ? "text-rose-600" : "text-emerald-600"
                        }`}
                      >
                        {p.profit >= 0 ? "+" : ""}
                        {formatFCFA(p.profit)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold ${
                            p.profit < 0
                              ? "bg-rose-50 text-rose-700"
                              : p.marginPct < 15
                              ? "bg-amber-50 text-amber-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {p.marginPct}%
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right text-slate-600 font-medium">
                        {p.currentStock}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-white border-b border-slate-100 text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Produit sans vente</th>
                  <th className="px-5 py-3.5 font-semibold">Catégorie</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Quantité bloquée</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Capital immobilisé</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {analytics.deadStockProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-slate-400">
                      <div className="flex flex-col items-center gap-2">
                        <PackageX className="w-7 h-7 text-slate-200" />
                        <span>Aucun stock dormant — tous vos produits en stock tournent bien !</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  analytics.deadStockProducts.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-5 py-3.5 font-semibold text-slate-900">{d.name}</td>
                      <td className="px-5 py-3.5 text-slate-500">{d.category}</td>
                      <td className="px-5 py-3.5 text-right font-medium text-amber-700">
                        {d.stock} unité{d.stock > 1 ? "s" : ""}
                      </td>
                      <td className="px-5 py-3.5 text-right font-bold text-slate-900">
                        {formatFCFA(d.tiedCapital)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  growthPct,
  icon,
  iconBg,
  valueTone = "text-slate-900",
}: {
  title: string;
  value: string;
  subtitle: string;
  growthPct?: number;
  icon: React.ReactNode;
  iconBg: string;
  valueTone?: string;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex flex-col justify-between">
      <div className="flex items-start justify-between gap-2">
        <div className={`w-10 h-10 rounded-xl ${iconBg} flex items-center justify-center`}>
          {icon}
        </div>
        {growthPct !== undefined && (
          <span
            className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs font-bold ${
              growthPct > 0
                ? "bg-emerald-50 text-emerald-700"
                : growthPct < 0
                ? "bg-rose-50 text-rose-700"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {growthPct > 0 ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : growthPct < 0 ? (
              <ArrowDownRight className="w-3.5 h-3.5" />
            ) : (
              <Minus className="w-3 h-3" />
            )}
            {growthPct > 0 ? `+${growthPct}%` : `${growthPct}%`}
          </span>
        )}
      </div>
      <div className="mt-3">
        <p className="text-xs font-semibold text-slate-500">{title}</p>
        <p className={`text-2xl font-black tracking-tight mt-0.5 ${valueTone}`}>{value}</p>
        <p className="text-xs text-slate-400 mt-1">{subtitle}</p>
      </div>
    </div>
  );
}
