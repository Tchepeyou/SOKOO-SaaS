"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  Calendar,
  Download,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  ChevronRight,
  AlertTriangle,
  Building2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from "recharts";

const PIE_COLORS = ["#2563EB", "#10B981", "#94A3B8"];

function formatPct(pct: number): string {
  if (!pct || pct === 0) return "0%";
  return `${pct > 0 ? "+" : ""}${pct}%`;
}

export default function AdminDashboardClient({
  initialMetrics,
  organizations,
  payments,
  risks,
  currentStartDate,
  currentEndDate,
}: any) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [planScope, setPlanScope] = useState<"active" | "all">("active");
  const [showAllRisksModal, setShowAllRisksModal] = useState(false);

  let dateStr = "Données globales / Toutes les dates";
  if (currentStartDate && currentEndDate) {
    const sDate = new Date(currentStartDate).toLocaleDateString("fr-FR", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    const eDate = new Date(currentEndDate).toLocaleDateString("fr-FR", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    dateStr = `${sDate} - ${eDate}`;
  } else if (currentStartDate) {
    const sDate = new Date(currentStartDate).toLocaleDateString("fr-FR", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    dateStr = `Depuis ${sDate}`;
  }

  const handleRefresh = () => {
    setIsRefreshing(true);
    router.refresh();
    setTimeout(() => {
      setIsRefreshing(false);
      toast.success("Données synchronisées avec la base de données !");
    }, 500);
  };

  const handleExportCSV = () => {
    const rows = [
      ["Metrique", "Valeur"],
      ["Organisations Totales", String(initialMetrics.totalOrgs || 0)],
      ["Utilisateurs Clients", String(initialMetrics.totalUsers || 0)],
      ["Abonnements Actifs", String(initialMetrics.activeSubs || 0)],
      ["Nouveaux Abonnes (Periode)", String(initialMetrics.newCustomersThisMonth || 0)],
      ["MRR (FCFA)", String(initialMetrics.mrr || 0)],
      ["Revenu Total Encaisse (FCFA)", String(initialMetrics.totalRevenueCollected || 0)],
      ["Taux de Conversion (%)", String(initialMetrics.conversionRate || 0)],
      ["Ventes POS Plateforme", String(initialMetrics.totalSales || 0)],
    ];
    const csv = rows.map((r) => r.join(";")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sokoo-admin-synthese-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Rapport CSV exporté !");
  };

  const handleDateSelect = (days: number | null) => {
    setShowDatePicker(false);
    const params = new URLSearchParams(searchParams.toString());

    if (days === null) {
      params.delete("start");
      params.delete("end");
    } else {
      const end = new Date();
      const start = new Date();
      start.setDate(end.getDate() - days);
      params.set("start", start.toISOString());
      params.set("end", end.toISOString());
    }

    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  const pieData = useMemo(() => {
    let essai = 0;
    let actif = 0;
    let inactif = 0;

    if (organizations && organizations.length > 0) {
      organizations.forEach((org: any) => {
        if (org.subscription_status === "active") actif++;
        else if (org.subscription_status === "trialing" || !org.subscription_status) essai++;
        else inactif++;
      });
    }

    return [
      { name: "Essai", value: essai },
      { name: "Actif", value: actif },
      { name: "Inactif", value: inactif },
    ];
  }, [organizations]);

  const totalClients = pieData.reduce((a, b) => a + b.value, 0);

  const activePlansData = initialMetrics.planBreakdown?.[planScope] || {
    starter: { count: 0, revenue: 0 },
    business: { count: 0, revenue: 0 },
    enterprise: { count: 0, revenue: 0 },
    trialing: { count: 0, revenue: 0 },
  };
  const maxPlanCount = Math.max(
    1,
    activePlansData.starter.count,
    activePlansData.business.count,
    activePlansData.enterprise.count,
    activePlansData.trialing.count
  );

  const mrrChartData = initialMetrics.chartData || [];
  const hasMrrData = mrrChartData.some((d: any) => (d.MRR || 0) > 0);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Actions Row */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="relative">
          <button
            type="button"
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl shadow-sm cursor-pointer hover:bg-slate-50 transition-colors"
            onClick={() => setShowDatePicker(!showDatePicker)}
          >
            <Calendar className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-medium text-slate-700">{dateStr}</span>
          </button>

          {showDatePicker && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowDatePicker(false)} />
              <div className="absolute top-full left-0 mt-2 w-52 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => handleDateSelect(null)}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Toutes les dates
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDateSelect(7)}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    7 derniers jours
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDateSelect(30)}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    30 derniers jours
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDateSelect(90)}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    90 derniers jours
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDateSelect(365)}
                    className="w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    Cette année
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-xl shadow-sm hover:bg-slate-50 transition-colors text-sm font-medium text-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`} />
            <span>Actualiser</span>
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-sm shadow-blue-600/20 transition-colors text-sm font-medium"
          >
            <Download className="w-4 h-4" />
            <span>Exporter synthèse</span>
          </button>
        </div>
      </div>

      {/* Row 1: 100% Real KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <MetricCard
          title="Organisations Totales"
          value={(initialMetrics.totalOrgs || 0).toLocaleString("fr-FR")}
          subtitle={`${initialMetrics.totalUsers || 0} utilisateur${(initialMetrics.totalUsers || 0) > 1 ? "s" : ""} inscrit${(initialMetrics.totalUsers || 0) > 1 ? "s" : ""}`}
          pct={initialMetrics.orgsGrowthPct || 0}
        />
        <MetricCard
          title="Abonnements Actifs"
          value={(initialMetrics.activeSubs || 0).toLocaleString("fr-FR")}
          subtitle={`+${initialMetrics.newCustomersThisMonth || 0} payant${(initialMetrics.newCustomersThisMonth || 0) > 1 ? "s" : ""} sur la période`}
          pct={initialMetrics.newCustomersGrowthPct || 0}
        />
        <MetricCard
          title="Revenu Mensuel (MRR)"
          value={`${(initialMetrics.mrr || 0).toLocaleString("fr-FR")} FCFA`}
          subtitle={`Total encaissé : ${(initialMetrics.totalRevenueCollected || 0).toLocaleString("fr-FR")} FCFA`}
          pct={initialMetrics.mrrGrowthPct || 0}
        />
      </div>

      {/* Row 2: Main Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Real Plan Breakdown (replaces fake Acquisition Sources) */}
        <div className="lg:col-span-4 bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-sm font-bold text-slate-900">Répartition par Forfait</h2>
            <div className="flex gap-1 bg-slate-50 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setPlanScope("active")}
                className={`text-xs font-semibold px-2.5 py-1 rounded-md transition-colors ${
                  planScope === "active"
                    ? "text-blue-600 bg-white shadow-sm"
                    : "text-slate-400 hover:text-slate-700"
                }`}
              >
                Actifs
              </button>
              <button
                type="button"
                onClick={() => setPlanScope("all")}
                className={`text-xs font-semibold px-2.5 py-1 rounded-md transition-colors ${
                  planScope === "all"
                    ? "text-blue-600 bg-white shadow-sm"
                    : "text-slate-400 hover:text-slate-700"
                }`}
              >
                Historique
              </button>
            </div>
          </div>
          <div className="flex-1 flex flex-col justify-center space-y-5">
            <ProgressBar
              label="Starter (5 000 FCFA)"
              value={activePlansData.starter.count}
              revenue={activePlansData.starter.revenue}
              max={maxPlanCount}
              color="bg-emerald-500"
            />
            <ProgressBar
              label="Business (15 000 FCFA)"
              value={activePlansData.business.count}
              revenue={activePlansData.business.revenue}
              max={maxPlanCount}
              color="bg-blue-600"
            />
            <ProgressBar
              label="Enterprise (50 000 FCFA)"
              value={activePlansData.enterprise.count}
              revenue={activePlansData.enterprise.revenue}
              max={maxPlanCount}
              color="bg-indigo-600"
            />
            <ProgressBar
              label="En essai gratuit"
              value={activePlansData.trialing.count}
              revenue={0}
              max={maxPlanCount}
              color="bg-amber-400"
            />
          </div>
        </div>

        {/* Real MRR Area Chart */}
        <div className="lg:col-span-5 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Évolution du MRR (6 mois)</h2>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-bold text-slate-900">
                  {(initialMetrics.mrr || 0).toLocaleString("fr-FR")}{" "}
                  <span className="text-sm font-medium text-slate-500">FCFA</span>
                </span>
                <TrendBadge pct={initialMetrics.mrrGrowthPct || 0} />
              </div>
            </div>
            <Link
              href="/admin/subscriptions"
              className="text-xs font-medium text-blue-600 hover:underline flex items-center gap-0.5"
            >
              Abonnements
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="h-52 w-full mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={mrrChartData}
                margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorMRRLarge" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  domain={hasMrrData ? [0, "auto"] : [0, 10000]}
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                  tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
                />
                <Tooltip
                  formatter={(value: any) => [`${Number(value || 0).toLocaleString("fr-FR")} FCFA`, "MRR"]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "none",
                    boxShadow: "0 10px 15px -3px rgb(0 0 0 / 0.1)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="MRR"
                  stroke="#2563EB"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorMRRLarge)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Real Client Profiles Donut Chart */}
        <div className="lg:col-span-3 bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col">
          <div className="flex justify-between items-center mb-2">
            <h2 className="text-sm font-bold text-slate-900">Profils Clients</h2>
            <Link
              href="/admin/clients"
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Détails
            </Link>
          </div>
          <div className="flex-1 relative flex items-center justify-center min-h-[160px]">
            {totalClients > 0 ? (
              <div className="h-40 w-40">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData.filter((d) => d.value > 0)}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={70}
                      paddingAngle={2}
                      dataKey="value"
                      stroke="none"
                    >
                      {pieData
                        .filter((d) => d.value > 0)
                        .map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={
                              PIE_COLORS[
                                pieData.findIndex((p) => p.name === entry.name) %
                                  PIE_COLORS.length
                              ]
                            }
                          />
                        ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: "8px",
                        border: "none",
                        boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="text-center text-slate-400 flex flex-col items-center">
                <div className="w-28 h-28 rounded-full border-4 border-dashed border-slate-200 flex items-center justify-center">
                  <span className="text-xs font-medium">Aucun client</span>
                </div>
              </div>
            )}
          </div>
          <div className="mt-2 space-y-2">
            {pieData.map((entry, idx) => (
              <div key={idx} className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: PIE_COLORS[idx] }}
                  />
                  <span className="text-slate-500 font-medium">{entry.name}</span>
                </div>
                <span className="font-bold text-slate-900">
                  {entry.value} (
                  {totalClients > 0 ? ((entry.value / totalClients) * 100).toFixed(1) : "0.0"}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: Table & Retention Risks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-sm font-bold text-slate-900">Dernières Organisations</h2>
            <Link
              href="/admin/clients"
              className="text-xs font-medium text-blue-600 hover:underline flex items-center gap-0.5"
            >
              Voir tout
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="text-xs text-slate-400 border-b border-slate-100">
                  <th className="pb-3 font-medium">Nom de l&apos;organisation</th>
                  <th className="pb-3 font-medium">Création</th>
                  <th className="pb-3 font-medium">Forfait / Statut</th>
                  <th className="pb-3 font-medium text-right">Produits</th>
                </tr>
              </thead>
              <tbody className="text-sm divide-y divide-slate-50">
                {organizations && organizations.length > 0 ? (
                  organizations.slice(0, 5).map((org: any) => (
                    <tr key={org.id} className="group hover:bg-slate-50/50 transition-colors">
                      <td className="py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 font-bold text-xs uppercase">
                            {(org.name || "O").charAt(0)}
                          </div>
                          <span className="font-bold text-slate-900">{org.name}</span>
                        </div>
                      </td>
                      <td className="py-4 text-slate-500 font-medium">
                        {new Date(org.created_at).toLocaleDateString("fr-FR", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </td>
                      <td className="py-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                            org.subscription_status === "active"
                              ? "bg-emerald-100 text-emerald-700"
                              : org.subscription_status === "trialing"
                              ? "bg-blue-100 text-blue-700"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {org.subscription_status === "active"
                            ? `Actif (${org.plan || "Starter"})`
                            : org.subscription_status === "trialing"
                            ? "Essai"
                            : org.subscription_status === "expired"
                            ? "Essai expiré"
                            : org.subscription_status}
                        </span>
                      </td>
                      <td className="py-4 text-slate-900 font-bold text-right">
                        {org.products?.[0]?.count || 0}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-400">
                      <div className="flex flex-col items-center gap-2">
                        <Building2 className="w-8 h-8 text-slate-200" />
                        <p className="text-sm font-medium text-slate-500">
                          Aucune organisation inscrite pour le moment
                        </p>
                        <p className="text-xs text-slate-400">
                          Les nouvelles boutiques apparaîtront ici automatiquement.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Retention Risks List */}
        <div className="lg:col-span-4 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-sm font-bold text-slate-900">
              Alerte Rétention ({risks?.length || 0})
            </h2>
            {risks && risks.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAllRisksModal(true)}
                className="text-xs font-medium text-blue-600 hover:underline"
              >
                Voir tout
              </button>
            )}
          </div>

          <div className="space-y-4">
            {risks && risks.length > 0 ? (
              risks.slice(0, 5).map((risk: any, idx: number) => (
                <div key={idx} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-bold text-slate-400 w-4">{idx + 1}</span>
                    <div className="w-8 h-8 rounded-full bg-red-50 flex items-center justify-center text-red-500 font-bold text-xs uppercase shrink-0">
                      {(risk.orgName || "?").charAt(0)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 leading-tight truncate">
                        {risk.orgName}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500 mt-0.5 truncate">
                        {risk.type === "TRIAL_EXPIRED" && "Essai expiré"}
                        {risk.type === "TRIAL_ENDING" &&
                          `Fin d'essai dans ${risk.daysLeft}j`}
                        {risk.type === "INACTIVE_CLIENT" && `${risk.daysInactive}j inactif`}
                        {risk.type === "NO_ACTIVITY_YET" && "Aucune activité"}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/admin/clients?q=${encodeURIComponent(risk.orgName)}`}
                    className="text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 px-2.5 py-1 rounded-md shrink-0 transition-colors"
                  >
                    À Risque
                  </Link>
                </div>
              ))
            ) : (
              <div className="text-center text-sm text-slate-400 py-10 flex flex-col items-center gap-2">
                <AlertTriangle className="w-8 h-8 text-slate-200" />
                <p className="text-sm font-medium text-slate-500">Aucune alerte en cours</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* All Risks Modal */}
      {showAllRisksModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 max-w-lg w-full max-h-[80vh] flex flex-col overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                Toutes les alertes de rétention ({risks?.length || 0})
              </h3>
              <button
                type="button"
                onClick={() => setShowAllRisksModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto divide-y divide-slate-100">
              {risks?.map((risk: any, idx: number) => (
                <div key={idx} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{risk.orgName}</p>
                    <p className="text-xs text-slate-500">
                      {risk.type === "TRIAL_EXPIRED" && "Période d'essai expirée"}
                      {risk.type === "TRIAL_ENDING" && `Fin d'essai dans ${risk.daysLeft} jour(s)`}
                      {risk.type === "INACTIVE_CLIENT" &&
                        `Inactif depuis ${risk.daysInactive} jours`}
                      {risk.type === "NO_ACTIVITY_YET" && "Aucun mouvement de stock enregistré"}
                    </p>
                  </div>
                  <Link
                    href={`/admin/clients?q=${encodeURIComponent(risk.orgName)}`}
                    onClick={() => setShowAllRisksModal(false)}
                    className="text-xs font-semibold text-blue-600 hover:underline shrink-0"
                  >
                    Ouvrir fiche
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TrendBadge({ pct }: { pct: number }) {
  if (pct > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
        <ArrowUpRight className="w-3.5 h-3.5" />
        {formatPct(pct)}
      </span>
    );
  }
  if (pct < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full">
        <ArrowDownRight className="w-3.5 h-3.5" />
        {formatPct(pct)}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-xs font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
      <Minus className="w-3 h-3" />
      0%
    </span>
  );
}

function MetricCard({
  title,
  value,
  subtitle,
  pct,
}: {
  title: string;
  value: string;
  subtitle: string;
  pct: number;
}) {
  return (
    <div className="bg-white p-5 md:p-6 rounded-3xl shadow-[0_2px_10px_rgba(0,0,0,0.02)] border border-slate-100/80 flex flex-col justify-between hover:shadow-[0_8px_30px_rgba(0,0,0,0.04)] transition-all duration-300">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] md:text-xs font-bold text-slate-400 uppercase tracking-wider">
          {title}
        </p>
        <TrendBadge pct={pct} />
      </div>
      <p className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight mt-2">{value}</p>
      <p className="text-xs text-slate-500 mt-2">{subtitle}</p>
    </div>
  );
}

function ProgressBar({
  label,
  value,
  revenue,
  max,
  color,
}: {
  label: string;
  value: number;
  revenue: number;
  max: number;
  color: string;
}) {
  const percentage = value > 0 ? Math.max(6, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div>
      <div className="flex justify-between items-center mb-1.5">
        <span className="text-xs font-bold text-slate-700">{label}</span>
        <span className="text-xs font-bold text-slate-500">
          {value}
          {revenue > 0 ? ` • ${revenue.toLocaleString("fr-FR")} FCFA` : ""}
        </span>
      </div>
      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
        <div
          className={`${color} h-2 rounded-full transition-all duration-500`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}
