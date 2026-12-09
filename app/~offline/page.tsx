"use client";

import { useEffect, useState } from "react";
import { WifiOff, ArrowRight } from "lucide-react";
import { getOfflineSession, isOfflineSessionWithinWindow } from "@/lib/offline";

export default function OfflinePage() {
  const [storeName, setStoreName] = useState<string | null>(null);

  useEffect(() => {
    const cached = getOfflineSession();
    if (cached && isOfflineSessionWithinWindow(cached)) {
      setStoreName(cached.organizationName || "Ma Boutique");
    }
  }, []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-brand-light p-4 text-center">
      <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-100 max-w-md w-full">
        <div className="mx-auto w-20 h-20 bg-brand-blue/10 rounded-full flex items-center justify-center mb-6">
          <WifiOff className="w-10 h-10 text-brand-blue" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-3">
          Mode hors ligne actif
        </h1>
        <p className="text-slate-500 mb-8 text-sm leading-relaxed">
          {storeName
            ? `Votre boutique "${storeName}" est enregistrée localement sur cet appareil. Vous pouvez continuer à vendre et gérer votre stock sans internet.`
            : "Aucune connexion internet détectée. Connectez-vous une première fois avec internet pour activer l'accès hors ligne complet sur cet appareil."}
        </p>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => {
              window.location.href = "/dashboard";
            }}
            className="w-full py-3 px-4 bg-brand-blue hover:bg-blue-600 text-white font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            Ouvrir mon tableau de bord
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full py-2.5 px-4 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium rounded-xl transition-colors"
          >
            Réessayer
          </button>
        </div>
      </div>
    </div>
  );
}
