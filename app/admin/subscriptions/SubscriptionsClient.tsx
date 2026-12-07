"use client";

import { useState, useEffect, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  TrendingUp,
  Download,
  CheckCircle,
  Clock,
  Search,
  Plus,
  X,
  Ban,
  RefreshCw,
  Loader2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  adminUpdateSubscriptionStatus,
  adminCreateManualSubscription,
} from "@/lib/actions/admin";

interface SubscriptionsClientProps {
  initialSubscriptions: any[];
  organizations: { id: string; name: string }[];
  pricing: { starter: number; business: number; enterprise: number; trialDays: number };
}

export default function SubscriptionsClient({
  initialSubscriptions,
  organizations,
  pricing,
}: SubscriptionsClientProps) {
  const router = useRouter();
  const [subscriptions, setSubscriptions] = useState(initialSubscriptions);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedOrgId, setSelectedOrgId] = useState("");
  const [selectedPlan, setSelectedPlan] = useState<"starter" | "business" | "enterprise">("business");
  const [durationDays, setDurationDays] = useState(30);
  const [reference, setReference] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setSubscriptions(initialSubscriptions);
  }, [initialSubscriptions]);

  const planPrices: Record<string, number> = {
    starter: pricing.starter,
    business: pricing.business,
    enterprise: pricing.enterprise,
  };

  const metrics = useMemo(() => {
    const now = Date.now();
    let mrr = 0;
    let activeCount = 0;
    let totalCollected = 0;
    const activePlanCounts: Record<string, number> = {};

    subscriptions.forEach((sub) => {
      const planKey = (sub.plan || "starter").toLowerCase();
      const amount = Number(sub.amount) || planPrices[planKey] || 0;
      const endMs = sub.current_period_end ? new Date(sub.current_period_end).getTime() : null;
      const isCurrentlyActive = sub.status === "active" && (!endMs || endMs > now);

      if (sub.status === "active") {
        totalCollected += amount;
      }
      if (isCurrentlyActive) {
        activeCount++;
        mrr += amount;
        activePlanCounts[planKey] = (activePlanCounts[planKey] || 0) + 1;
      }
    });

    let popularPlan = "Aucun";
    let maxCount = 0;
    Object.entries(activePlanCounts).forEach(([plan, count]) => {
      if (count > maxCount) {
        popularPlan = plan.charAt(0).toUpperCase() + plan.slice(1);
        maxCount = count;
      }
    });

    const conversionPct =
      organizations.length > 0
        ? Math.min(100, Math.round((activeCount / organizations.length) * 100))
        : 0;

    return { mrr, activeCount, totalCollected, popularPlan, conversionPct };
  }, [subscriptions, organizations.length, planPrices]);

  const filteredSubs = useMemo(() => {
    const term = search.trim().toLowerCase();
    return subscriptions.filter((sub) => {
      const matchesStatus = statusFilter === "all" || sub.status === statusFilter;
      const matchesTerm =
        !term ||
        sub.organizations?.name?.toLowerCase().includes(term) ||
        sub.plan?.toLowerCase().includes(term) ||
        sub.id?.toLowerCase().includes(term) ||
        sub.mobile_money_reference?.toLowerCase().includes(term);
      return matchesStatus && matchesTerm;
    });
  }, [subscriptions, search, statusFilter]);

  const handleExportCSV = () => {
    const header = ["ID", "Boutique", "Forfait", "Montant (FCFA)", "Fournisseur", "Reference", "Date", "Fin Periode", "Statut"];
    const rows = filteredSubs.map((sub) => {
      const planKey = (sub.plan || "starter").toLowerCase();
      const amount = Number(sub.amount) || planPrices[planKey] || 0;
      return [
        sub.id,
        sub.organizations?.name || "Inconnu",
        planKey,
        String(amount),
        sub.payment_provider || "-",
        sub.mobile_money_reference || "-",
        new Date(sub.created_at).toLocaleDateString("fr-FR"),
        sub.current_period_end ? new Date(sub.current_period_end).toLocaleDateString("fr-FR") : "-",
        sub.status,
      ];
    });
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sokoo-abonnements-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Rapport des abonnements exporté en CSV !");
  };

  const handleStatusChange = (subId: string, status: "active" | "canceled") => {
    startTransition(async () => {
      const res = await adminUpdateSubscriptionStatus(subId, status);
      if (res.success) {
        toast.success(
          status === "active"
            ? "Abonnement activé et synchronisé !"
            : "Abonnement annulé."
        );
        router.refresh();
      } else {
        toast.error(res.error || "Erreur lors de la mise à jour.");
      }
    });
  };

  const handleCreateManualSub = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgId) {
      toast.error("Veuillez sélectionner une boutique.");
      return;
    }
    startTransition(async () => {
      const res = await adminCreateManualSubscription({
        organizationId: selectedOrgId,
        plan: selectedPlan,
        durationDays,
        reference: reference.trim() || undefined,
      });
      if (res.success) {
        toast.success("Abonnement activé avec succès !");
        setShowCreateModal(false);
        setSelectedOrgId("");
        setReference("");
        router.refresh();
      } else {
        toast.error(res.error || "Erreur lors de la création.");
      }
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Revenus &amp; Abonnements
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Suivi en temps réel des paiements Chariow, Stripe, FedaPay et activations manuelles.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            disabled={organizations.length === 0}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-sm font-semibold transition-all disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Activer un abonnement
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-md shadow-blue-500/20 transition-all"
          >
            <Download className="w-4 h-4" />
            Exporter le rapport
          </button>
        </div>
      </div>

      {/* Real KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:scale-110 group-hover:-rotate-12 transition-transform duration-500">
            <CreditCard className="w-24 h-24 text-blue-600" />
          </div>
          <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
            MRR (Revenu Mensuel)
          </h3>
          <p className="text-3xl font-bold text-slate-900 mt-2">
            {metrics.mrr.toLocaleString("fr-FR")} FCFA
          </p>
          <div className="flex items-center gap-2 mt-4 text-xs font-medium text-emerald-600">
            <TrendingUp className="w-4 h-4" />
            <span>Total encaissé : {metrics.totalCollected.toLocaleString("fr-FR")} FCFA</span>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
            Abonnements Actifs
          </h3>
          <div className="flex items-baseline justify-between mt-2">
            <p className="text-3xl font-bold text-slate-900">{metrics.activeCount}</p>
            <span className="text-xs font-semibold text-slate-500">
              {metrics.conversionPct}% des boutiques
            </span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-2 mt-4 overflow-hidden">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all duration-500"
              style={{ width: `${metrics.conversionPct}%` }}
            />
          </div>
        </div>

        <div className="p-6 rounded-2xl border border-slate-800 shadow-sm bg-gradient-to-br from-slate-900 to-slate-800 text-white">
          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">
            Plan Populaire
          </h3>
          <p className="text-3xl font-bold text-white mt-2">{metrics.popularPlan}</p>
          <p className="text-sm text-slate-400 mt-4">
            {metrics.activeCount > 0
              ? "Forfait actif le plus choisi par vos clients."
              : "Aucun abonnement actif pour le moment."}
          </p>
        </div>
      </div>

      {/* Filters & Transactions Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden mt-8">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50/50">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-semibold text-slate-900 mr-2">
              Transactions ({filteredSubs.length})
            </h3>
            {[
              { id: "all", label: "Tous" },
              { id: "active", label: "Actifs" },
              { id: "pending", label: "En attente" },
              { id: "trialing", label: "Essai" },
              { id: "canceled", label: "Annulés" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  statusFilter === tab.id
                    ? "bg-blue-600 text-white"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Rechercher boutique, réf..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-4 py-1.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 w-full"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-white border-b border-slate-100">
              <tr>
                <th className="px-6 py-4 font-semibold text-slate-500">Réf / ID</th>
                <th className="px-6 py-4 font-semibold text-slate-500">Boutique</th>
                <th className="px-6 py-4 font-semibold text-slate-500">Forfait</th>
                <th className="px-6 py-4 font-semibold text-slate-500">Montant</th>
                <th className="px-6 py-4 font-semibold text-slate-500">Source</th>
                <th className="px-6 py-4 font-semibold text-slate-500">Date &amp; Échéance</th>
                <th className="px-6 py-4 font-semibold text-slate-500">Statut</th>
                <th className="px-6 py-4 font-semibold text-slate-500 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredSubs.length > 0 ? (
                filteredSubs.map((sub: any) => {
                  const planKey = (sub.plan || "starter").toLowerCase();
                  const amount = Number(sub.amount) || planPrices[planKey] || 0;
                  return (
                    <tr key={sub.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4 font-mono text-slate-400 text-xs">
                        {sub.mobile_money_reference
                          ? String(sub.mobile_money_reference).substring(0, 14)
                          : sub.id.substring(0, 8)}
                      </td>
                      <td className="px-6 py-4 font-medium text-slate-900">
                        {sub.organizations?.name || "Inconnu"}
                      </td>
                      <td className="px-6 py-4">
                        <span className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md text-xs font-semibold capitalize">
                          {planKey}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-800">
                        {amount > 0 ? `${amount.toLocaleString("fr-FR")} FCFA` : "-"}
                      </td>
                      <td className="px-6 py-4 text-xs text-slate-500 capitalize">
                        {sub.payment_provider === "manual_admin"
                          ? "Manuel (Admin)"
                          : sub.payment_provider || "Chariow"}
                      </td>
                      <td className="px-6 py-4 text-slate-500 text-xs">
                        <div>{new Date(sub.created_at).toLocaleDateString("fr-FR")}</div>
                        {sub.current_period_end && (
                          <div className="text-[11px] text-slate-400">
                            Fin : {new Date(sub.current_period_end).toLocaleDateString("fr-FR")}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {sub.status === "active" && (
                          <span className="inline-flex items-center gap-1.5 text-emerald-600 font-medium text-xs bg-emerald-50 px-2.5 py-1 rounded-full">
                            <CheckCircle className="w-3.5 h-3.5" /> Actif
                          </span>
                        )}
                        {sub.status === "pending" && (
                          <span className="inline-flex items-center gap-1.5 text-blue-600 font-medium text-xs bg-blue-50 px-2.5 py-1 rounded-full">
                            <Clock className="w-3.5 h-3.5" /> En attente
                          </span>
                        )}
                        {sub.status === "trialing" && (
                          <span className="inline-flex items-center gap-1.5 text-amber-600 font-medium text-xs bg-amber-50 px-2.5 py-1 rounded-full">
                            <Clock className="w-3.5 h-3.5" /> Essai
                          </span>
                        )}
                        {(sub.status === "canceled" || sub.status === "past_due") && (
                          <span className="inline-flex items-center gap-1.5 text-red-600 font-medium text-xs bg-red-50 px-2.5 py-1 rounded-full">
                            <XCircle className="w-3.5 h-3.5" />{" "}
                            {sub.status === "canceled" ? "Annulé" : "Expiré"}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {sub.status !== "active" && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleStatusChange(sub.id, "active")}
                              className="px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                            >
                              Activer
                            </button>
                          )}
                          {sub.status === "active" && (
                            <>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleStatusChange(sub.id, "active")}
                                title="Prolonger de 30 jours"
                                className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              >
                                <RefreshCw className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleStatusChange(sub.id, "canceled")}
                                title="Annuler l'abonnement"
                                className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500">
                    Aucun abonnement trouvé.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Manual Subscription Activation */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Activer un abonnement manuellement</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateManualSub} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Boutique / Organisation
                </label>
                <select
                  required
                  value={selectedOrgId}
                  onChange={(e) => setSelectedOrgId(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  <option value="">Sélectionner une boutique...</option>
                  {organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Forfait
                  </label>
                  <select
                    value={selectedPlan}
                    onChange={(e) => setSelectedPlan(e.target.value as any)}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="starter">
                      Starter ({pricing.starter.toLocaleString("fr-FR")} FCFA)
                    </option>
                    <option value="business">
                      Business ({pricing.business.toLocaleString("fr-FR")} FCFA)
                    </option>
                    <option value="enterprise">
                      Enterprise ({pricing.enterprise.toLocaleString("fr-FR")} FCFA)
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Durée (jours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value) || 30)}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Référence de paiement (optionnel)
                </label>
                <input
                  type="text"
                  placeholder="Ex: MOMO-2026-..."
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-60"
                >
                  {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirmer l&apos;activation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
