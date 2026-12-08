"use client";

import { useState } from "react";
import { Store, MapPin, Package, ArrowRight, ChevronDown, Sparkles } from "lucide-react";
import { useFormStatus } from "react-dom";
import { updateOnboarding } from "@/lib/actions/auth";
import { CUSTOM_OPTION_VALUE, DEFAULT_BUSINESS_SECTORS } from "@/lib/customOptions";

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="group flex w-full justify-center items-center gap-2 rounded-2xl bg-brand-blue px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-blue/20 hover:bg-brand-blue/90 hover:shadow-brand-blue/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-blue disabled:opacity-70 disabled:cursor-not-allowed transition-all duration-200"
    >
      {pending ? "Création en cours..." : "Créer ma boutique"}
      {!pending && <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />}
    </button>
  );
}

export default function OnboardingPage() {
  const [selectedSector, setSelectedSector] = useState<string>("");
  const [customSector, setCustomSector] = useState<string>("");

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 w-full max-w-md mx-auto">
      <div className="mb-8 text-center">
        <div className="inline-flex items-center justify-center p-3 bg-brand-blue/10 text-brand-blue rounded-2xl mb-4">
          <Store className="w-8 h-8" />
        </div>
        <h3 className="text-2xl font-bold text-slate-900">Configurez votre boutique</h3>
        <p className="mt-2 text-sm text-slate-500 leading-relaxed">
          Pour commencer à utiliser Sokoo, veuillez renseigner les informations de votre premier point de vente.
        </p>
      </div>

      <form action={updateOnboarding} className="space-y-5">
        <div className="space-y-2">
          <label className="text-sm font-medium text-slate-700">Nom de la boutique</label>
          <div className="relative rounded-2xl shadow-sm">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
              <Store className="h-5 w-5 text-slate-400" aria-hidden="true" />
            </div>
            <input
              type="text"
              name="storeName"
              required
              className="block w-full rounded-2xl border-0 py-3.5 pl-12 pr-4 text-slate-900 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm transition-all hover:ring-slate-300 bg-slate-50 focus:bg-white outline-none"
              placeholder="Ex: Quincaillerie du Centre"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-slate-700">Secteur d&apos;activité / Service</label>
          <div className="relative rounded-2xl shadow-sm">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
              <Package className="h-5 w-5 text-slate-400" aria-hidden="true" />
            </div>
            <select
              name="category"
              required
              value={selectedSector}
              onChange={(e) => {
                setSelectedSector(e.target.value);
                if (e.target.value !== CUSTOM_OPTION_VALUE) setCustomSector("");
              }}
              className="block w-full appearance-none rounded-2xl border-0 py-3.5 pl-12 pr-10 text-slate-900 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm transition-all hover:ring-slate-300 bg-slate-50 focus:bg-white outline-none cursor-pointer"
            >
              <option value="">Sélectionnez votre secteur ou service...</option>
              {DEFAULT_BUSINESS_SECTORS.map((sector) => (
                <option key={sector} value={sector}>
                  {sector}
                </option>
              ))}
              <option value={CUSTOM_OPTION_VALUE}>Autre (Personnaliser mon secteur / service...)</option>
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-4">
              <ChevronDown className="h-5 w-5 text-slate-400" aria-hidden="true" />
            </div>
          </div>

          {selectedSector === CUSTOM_OPTION_VALUE && (
            <div className="pt-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="relative rounded-2xl shadow-sm">
                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                  <Sparkles className="h-4 w-4 text-brand-blue" aria-hidden="true" />
                </div>
                <input
                  type="text"
                  name="customCategory"
                  required
                  autoFocus
                  value={customSector}
                  onChange={(e) => setCustomSector(e.target.value)}
                  className="block w-full rounded-2xl border-0 py-3 pl-11 pr-4 text-slate-900 ring-2 ring-inset ring-brand-blue/40 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm transition-all bg-blue-50/30 focus:bg-white outline-none"
                  placeholder="Précisez votre secteur ou service (Ex: Pressing, Salon, Librairie...)"
                />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-slate-700">Ville / Quartier</label>
          <div className="relative rounded-2xl shadow-sm">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
              <MapPin className="h-5 w-5 text-slate-400" aria-hidden="true" />
            </div>
            <input
              type="text"
              name="location"
              required
              className="block w-full rounded-2xl border-0 py-3.5 pl-12 pr-4 text-slate-900 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm transition-all hover:ring-slate-300 bg-slate-50 focus:bg-white outline-none"
              placeholder="Ex: Douala, Akwa"
            />
          </div>
        </div>

        <div className="pt-4">
          <SubmitButton />
        </div>
      </form>
    </div>
  );
}
