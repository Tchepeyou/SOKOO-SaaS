"use client";

import Link from "next/link";
import { Lock, Crown, Check, ArrowRight, BarChart3, Store, Users } from "lucide-react";

interface UpgradeGateProps {
  feature: "reports" | "team" | "locations";
  currentPlanLabel?: string;
}

const FEATURE_COPY = {
  reports: {
    icon: BarChart3,
    title: "Analyses & Rapports Avancés",
    subtitle:
      "Votre forfait Starter (5 000 FCFA/mois) inclut la gestion de stock illimitée, les alertes et la caisse pour 1 boutique. Les statistiques détaillées, le trafic des ventes et les exports PDF / Excel sont inclus dans le forfait Business.",
    highlights: [
      "Rapports avancés : évolution des ventes, marges & bénéfices nets",
      "Analyse du trafic par jour, jour de la semaine et heure de pointe",
      "Diagnostic automatique : ce qui vous fait gagner / ce qui vous fait perdre",
      "Téléchargement des rapports détaillés en PDF professionnel & Excel (CSV)",
    ],
  },
  team: {
    icon: Users,
    title: "Gestion d'Équipe Multi-Utilisateurs",
    subtitle:
      "Votre forfait Starter (5 000 FCFA/mois) est prévu pour 1 seul compte utilisateur (le propriétaire). Passez au forfait Business pour ajouter vos vendeurs et superviseurs avec des droits personnalisés.",
    highlights: [
      "Comptes multi-utilisateurs illimités (Vendeurs, Superviseurs, Admins)",
      "Assignation précise de chaque vendeur à son point de vente",
      "Traçabilité complète : sachez qui a encaissé chaque ticket ou modifié le stock",
      "Supervision à distance de votre équipe en temps réel",
    ],
  },
  locations: {
    icon: Store,
    title: "Multi-Points de Vente & Supervision à Distance",
    subtitle:
      "Votre forfait Starter (5 000 FCFA/mois) est limité à 1 boutique individuelle. Passez au forfait Business pour ouvrir et superviser plusieurs points de vente ou dépôts depuis un seul compte.",
    highlights: [
      "Création illimitée de boutiques, succursales et entrepôts",
      "Supervision à distance en temps réel du CA et du stock par boutique",
      "Bascule instantanée entre vos points de vente",
      "Rapports avancés et comptes multi-utilisateurs inclus",
    ],
  },
};

export function UpgradeGate({ feature, currentPlanLabel = "Starter" }: UpgradeGateProps) {
  const copy = FEATURE_COPY[feature];
  const Icon = copy.icon;

  return (
    <div className="max-w-2xl mx-auto my-6 sm:my-10 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 p-6 sm:p-8 text-white">
          <div className="flex items-center justify-between gap-3 mb-5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-white/10 text-blue-200 border border-white/15">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              Fonctionnalité Forfait Business
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-800/80 text-slate-300 border border-slate-700">
              <Lock className="w-3 h-3" />
              Plan actuel : {currentPlanLabel}
            </span>
          </div>

          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-brand-blue/20 border border-brand-blue/40 flex items-center justify-center shrink-0">
              <Icon className="w-6 h-6 text-blue-300" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">{copy.title}</h2>
              <p className="text-sm text-slate-300 mt-2 leading-relaxed">{copy.subtitle}</p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
              Inclus avec le forfait Business (15 000 FCFA / mois)
            </p>
            <ul className="space-y-2.5">
              {copy.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-slate-700">
                  <span className="mt-0.5 w-5 h-5 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <Link
              href="/dashboard/settings?tab=Abonnement"
              className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-brand-blue hover:bg-blue-600 text-white rounded-xl font-semibold text-sm shadow-lg shadow-brand-blue/20 transition-all"
            >
              Passer au forfait Business
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center px-5 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold text-sm transition-colors"
            >
              Retour à l&apos;accueil
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
