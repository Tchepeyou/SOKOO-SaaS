"use client";

import StatCard from "@/components/dashboard/StatCard";
import {
  Package,
  AlertTriangle,
  TrendingUp,
  ArchiveX,
  ArrowRight,
  ShoppingCart,
  BarChart3,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { useLocation } from "@/lib/contexts/LocationContext";
import { db, LOW_STOCK_THRESHOLD } from "@/lib/db";
import { getLocalDateKey } from "@/lib/offline";
import { useMemo, useState, useEffect } from "react";
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
} from "recharts";

export default function DashboardPage() {
  const { activeLocationId } = useLocation();
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const products =
    useLiveQuery(() => {
      if (activeLocationId) {
        return db.products.where("locationId").equals(activeLocationId).toArray();
      }
      return [];
    }, [activeLocationId]) || [];

  const recentMovements =
    useLiveQuery(() => {
      if (activeLocationId) {
        return db.movements
          .where("locationId")
          .equals(activeLocationId)
          .reverse()
          .sortBy("timestamp")
          .then((arr) => arr.slice(0, 5));
      }
      return [];
    }, [activeLocationId]) || [];

  const allSales =
    useLiveQuery(() => {
      if (activeLocationId) {
        return db.sales.where("locationId").equals(activeLocationId).toArray();
      }
      return [];
    }, [activeLocationId]) || [];

  const inStockCount = products.filter((p) => p.stock > 0).length;
  const lowStockCount = products.filter(
    (p) => p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD
  ).length;
  const outOfStockCount = products.filter((p) => p.stock <= 0).length;

  const { todaySalesCount, todayRevenue } = useMemo(() => {
    const todayKey = getLocalDateKey(new Date());
    const todays = allSales.filter((s) => getLocalDateKey(s.timestamp || s.date) === todayKey);
    return {
      todaySalesCount: todays.length,
      todayRevenue: todays.reduce((sum, s) => sum + (s.total || 0), 0),
    };
  }, [allSales]);

  const chartData = useMemo(() => {
    const data = [];
    const days = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateKey = getLocalDateKey(d);
      const salesOnDate = allSales.filter(
        (s) => getLocalDateKey(s.timestamp || s.date) === dateKey
      );
      data.push({
        name: days[d.getDay()],
        ventes: salesOnDate.length,
        ca: salesOnDate.reduce((sum, s) => sum + (s.total || 0), 0),
      });
    }
    return data;
  }, [allSales]);

  if (!isMounted) {
    return <div className="p-8 text-center text-slate-500">Chargement du tableau de bord...</div>;
  }

  const hour = new Date().getHours();
  let greeting = "Bonjour";
  let emoji = "☀️";
  if (hour >= 18) {
    greeting = "Bonsoir";
    emoji = "🌙";
  } else if (hour >= 12) {
    greeting = "Bon après-midi";
    emoji = "🌤️";
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mt-1">
        <div>
          <h2 className="text-3xl sm:text-4xl font-semibold text-slate-900 flex items-center gap-2 tracking-tight">
            {greeting} <span className="text-2xl">{emoji}</span>
          </h2>
          <p className="text-sm text-slate-500 mt-1.5">
            Voici l&apos;état de votre activité aujourd&apos;hui — fonctionne en ligne comme hors ligne.
          </p>
        </div>

        {/* Clean Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/pos"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
          >
            <ShoppingCart className="w-4 h-4" />
            Nouvelle vente
          </Link>
          <Link
            href="/dashboard/products"
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            Produit
          </Link>
          <Link
            href="/dashboard/reports"
            className="inline-flex items-center gap-2 px-3.5 py-2.5 bg-blue-50 hover:bg-blue-100 text-brand-blue text-sm font-semibold rounded-xl transition-colors"
          >
            <BarChart3 className="w-4 h-4" />
            Analyses
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          title="Produits en stock"
          value={inStockCount.toString()}
          icon={Package}
          variant="blue"
          description="Articles disponibles"
        />
        <StatCard
          title="Ventes du jour"
          value={todaySalesCount.toString()}
          icon={TrendingUp}
          variant="green"
          description={`${todayRevenue.toLocaleString("fr-FR")} FCFA encaissés`}
        />
        <StatCard
          title="Stock Faible"
          value={lowStockCount.toString()}
          icon={AlertTriangle}
          variant="orange"
          description={`${LOW_STOCK_THRESHOLD} unités ou moins`}
        />
        <StatCard
          title="En Rupture"
          value={outOfStockCount.toString()}
          icon={ArchiveX}
          variant="red"
          description="Réapprovisionnement requis"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 7-day sales traffic chart */}
        <div className="lg:col-span-2 bg-[#f8f9fa] rounded-[24px] p-4 sm:p-6 flex flex-col relative overflow-hidden">
          <div className="flex justify-between items-start mb-5 relative z-10">
            <div>
              <h3 className="text-base sm:text-lg font-semibold text-slate-900">
                Trafic des ventes (7 derniers jours)
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Nombre de ventes quotidiennes réalisées
              </p>
            </div>
            <Link
              href="/dashboard/reports"
              className="text-xs font-semibold text-brand-blue hover:underline flex items-center gap-1"
            >
              Rapport complet
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="h-56 sm:h-72 w-full relative z-10">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorVentes" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="name"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748b", fontSize: 12 }}
                  dy={10}
                  padding={{ left: 10, right: 10 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  tick={{ fill: "#64748b", fontSize: 12 }}
                />
                <Tooltip
                  formatter={(value: any) => [`${value} vente(s)`, "Trafic"]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.1)",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="ventes"
                  stroke="#2563eb"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorVentes)"
                  activeDot={{ r: 6, strokeWidth: 0, fill: "#2563eb" }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent movements */}
        <div className="bg-[#f8f9fa] rounded-[24px] p-4 sm:p-6 flex flex-col">
          <h3 className="text-base sm:text-lg font-semibold text-slate-900 mb-5">
            Mouvements Récents
          </h3>
          <div className="flex-1 overflow-y-auto pr-1">
            <ul className="space-y-3">
              {recentMovements.length === 0 ? (
                <li className="text-center py-8 text-sm text-slate-500">
                  Aucun mouvement récent.
                </li>
              ) : (
                recentMovements.map((movement) => {
                  const dateObj = new Date(movement.date);
                  const formattedDate =
                    dateObj.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) +
                    ", " +
                    dateObj.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

                  return (
                    <li
                      key={movement.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-white border border-slate-100"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            "p-2 rounded-full shrink-0",
                            movement.type === "in"
                              ? "bg-green-100 text-green-600"
                              : "bg-orange-100 text-orange-600"
                          )}
                        >
                          {movement.type === "in" ? (
                            <TrendingUp className="h-4 w-4" />
                          ) : (
                            <ArchiveX className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-sm text-slate-900 truncate">
                            {movement.productName}
                          </p>
                          <p className="text-xs text-slate-500">{formattedDate}</p>
                        </div>
                      </div>
                      <div
                        className={cn(
                          "font-bold text-sm shrink-0 ml-2",
                          movement.type === "in" ? "text-green-600" : "text-red-600"
                        )}
                      >
                        {movement.type === "in" ? "+" : "-"}
                        {movement.quantity}
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
          <Link
            href="/dashboard/movements"
            className="mt-4 flex items-center justify-center gap-2 w-full py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-full transition-colors group shadow-sm"
          >
            Voir tout l&apos;historique
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>
      </div>
    </div>
  );
}
