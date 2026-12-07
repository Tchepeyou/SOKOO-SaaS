import { Users, TrendingUp, Store, Activity, CreditCard, Percent, Banknote } from "lucide-react";
import { GrowthChart, ActivityChart, RevenueChart } from "./AnalyticsChartsClient";
import { getAdminMetrics } from "@/lib/actions/admin";
import ExportPDFButton from "@/components/admin/ExportPDFButton";

export const metadata = {
  title: "Statistiques | Sokoo Admin",
};

export default async function AdminAnalyticsPage() {
  const metrics = await getAdminMetrics();

  const growthLabel =
    metrics.globalGrowthPct > 0
      ? `+${metrics.globalGrowthPct}%`
      : `${metrics.globalGrowthPct}%`;

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Statistiques Globales
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Analyse 100% réelle des performances et de l&apos;activité de Sokoo SaaS.
          </p>
        </div>
        <ExportPDFButton />
      </div>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Boutiques Totales</p>
            <p className="text-2xl font-bold text-slate-900">
              {(metrics.totalOrgsGlobal || 0).toLocaleString("fr-FR")}
            </p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Utilisateurs Inscrits</p>
            <p className="text-2xl font-bold text-slate-900">
              {(metrics.totalUsers || 0).toLocaleString("fr-FR")}
            </p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Transactions Réalisées</p>
            <p className="text-2xl font-bold text-slate-900">
              {(metrics.totalSales || 0).toLocaleString("fr-FR")}
            </p>
          </div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-500">Croissance Mensuelle</p>
            <p className="text-2xl font-bold text-slate-900">{growthLabel}</p>
          </div>
        </div>
      </div>

      {/* SaaS Financial Health Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">MRR Actuel</p>
            <CreditCard className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-xl font-bold text-slate-900 mt-2">
            {(metrics.mrr || 0).toLocaleString("fr-FR")} FCFA
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">ARPU Moyen</p>
            <Banknote className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-xl font-bold text-slate-900 mt-2">
            {(metrics.arpu || 0).toLocaleString("fr-FR")} FCFA
          </p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Taux de Conversion
            </p>
            <Percent className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-xl font-bold text-slate-900 mt-2">{metrics.conversionRate || 0}%</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Volume Ventes POS
            </p>
            <Activity className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-xl font-bold text-slate-900 mt-2">
            {(metrics.totalPosVolume || 0).toLocaleString("fr-FR")} FCFA
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900 mb-2">Évolution des Inscriptions</h3>
          <p className="text-xs text-slate-500 mb-4">
            Nombre cumulé de boutiques inscrites sur les 6 derniers mois.
          </p>
          <GrowthChart data={metrics.chartData} />
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900 mb-2">Transactions par Jour (7 jours)</h3>
          <p className="text-xs text-slate-500 mb-4">
            Ventes POS enregistrées par l&apos;ensemble des boutiques.
          </p>
          <ActivityChart data={metrics.activityData} />
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
        <h3 className="text-lg font-bold text-slate-900 mb-2">Évolution du Revenu Mensuel (MRR)</h3>
        <p className="text-xs text-slate-500 mb-4">
          Revenu récurrent mensuel réel en FCFA basé sur les abonnements actifs.
        </p>
        <RevenueChart data={metrics.chartData} />
      </div>
    </div>
  );
}
