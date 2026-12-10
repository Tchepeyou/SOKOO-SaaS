"use client";

import { useState, useEffect, Suspense, useTransition } from "react";
import { toast } from "sonner";
import { Store, CreditCard, BellRing, Shield, Check, Smartphone, Mail, Key, Plus, MapPin, ArrowRight, User, HardDrive, RefreshCw, Cloud, CloudOff, Loader2, Package, ChevronDown, Sparkles } from "lucide-react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { updateUserProfile } from "@/lib/actions/profile";
import { createSubscriptionPayment, verifyChariowSubscriptionReturn } from "@/lib/actions/billing";
import { createClient } from "@/lib/supabase/client";
import { syncWithSupabaseDetailed } from "@/lib/sync";
import {
  getOfflineSession,
  requestPersistentStorage,
  warmOfflineRoutesCache,
  getLastSyncDate,
  MAX_OFFLINE_DAYS,
} from "@/lib/offline";
import {
  CUSTOM_OPTION_VALUE,
  DEFAULT_BUSINESS_SECTORS,
  normalizeSectorLabel,
} from "@/lib/customOptions";
import { resolvePlanFromOrgData } from "@/lib/plans";
import SupportTickets from "@/components/dashboard/SupportTickets";
import { useLocation } from "@/lib/contexts/LocationContext";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";

function SettingsContent() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState("Abonnement");
  const [smsAlerts, setSmsAlerts] = useState(true);
  const [emailReports, setEmailReports] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [updateMessage, setUpdateMessage] = useState<{ type: "success" | "error", text: string } | null>(null);
  const [profileData, setProfileData] = useState<any>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const tabs = ["Abonnement", "Profil", "Mes Boutiques", "Notifications", "Sécurité", "Légal & Support"];

  const { activeLocationId } = useLocation();
  const activeStore = useLiveQuery(() => 
    activeLocationId ? db.locations.get(activeLocationId) : undefined
  , [activeLocationId]);
  const localStores = useLiveQuery(() => db.locations.toArray()) || [];
  const pendingOfflineCount = useLiveQuery(async () => {
    const [p, m, s, d] = await Promise.all([
      db.products.filter((x) => x.syncStatus === "pending").count(),
      db.movements.filter((x) => x.syncStatus === "pending").count(),
      db.sales.filter((x) => x.syncStatus === "pending").count(),
      db.pendingDeletes.count(),
    ]);
    return p + m + s + d;
  }, []) ?? 0;

  const [storageInfo, setStorageInfo] = useState<{ persisted: boolean; usageMB?: number; quotaMB?: number }>({ persisted: false });
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [selectedOrgSector, setSelectedOrgSector] = useState<string>("");
  const [customOrgSector, setCustomOrgSector] = useState<string>("");

  const applyInitialSector = (rawSector?: string | null) => {
    const normalized = normalizeSectorLabel(rawSector);
    if (!normalized) {
      setSelectedOrgSector("");
      setCustomOrgSector("");
      return;
    }
    const preset = DEFAULT_BUSINESS_SECTORS.find(
      (s) => s.toLowerCase() === normalized.toLowerCase()
    );
    if (preset) {
      setSelectedOrgSector(preset);
      setCustomOrgSector("");
    } else if (normalized.toLowerCase() === "autre") {
      setSelectedOrgSector(CUSTOM_OPTION_VALUE);
      setCustomOrgSector("");
    } else {
      setSelectedOrgSector(CUSTOM_OPTION_VALUE);
      setCustomOrgSector(normalized);
    }
  };

  const router = useRouter();

  const [isExpiredState, setIsExpiredState] = useState(false);

  useEffect(() => {
    // Check checkout return and verify payment status server-side
    if (searchParams.get("checkout") === "chariow_success") {
      const subId = searchParams.get("sub_id") || "";
      setActiveTab("Abonnement");
      const newUrl = window.location.pathname + "?tab=Abonnement";
      window.history.replaceState({}, "", newUrl);

      verifyChariowSubscriptionReturn(subId).then((res) => {
        if (res?.active) {
          setUpdateMessage({ type: "success", text: "Félicitations ! Votre paiement a été confirmé et votre abonnement est désormais actif." });
          localStorage.setItem('isTrialExpired', 'false');
          setIsExpiredState(false);
          router.refresh();
        } else {
          setUpdateMessage({ type: "success", text: "Votre paiement est en cours de confirmation. Votre abonnement s'activera automatiquement dès validation." });
        }
      });
    } else if (searchParams.get("expired") === "true" && localStorage.getItem('isTrialExpired') === 'true') {
      setActiveTab("Abonnement");
      setIsExpiredState(true);
    } else if (searchParams.get("tab") === "boutiques") {
      setActiveTab("Mes Boutiques");
      setIsExpiredState(false);
    } else {
      setIsExpiredState(false);
    }
  }, [searchParams, router]);

  const isExpired = isExpiredState || (searchParams.get("expired") === "true" && typeof window !== 'undefined' && localStorage.getItem('isTrialExpired') === 'true');

  useEffect(() => {
    requestPersistentStorage().then(setStorageInfo).catch(() => {});

    async function fetchProfile() {
      const cached = getOfflineSession();
      if (cached) {
        setProfileData({
          full_name: cached.fullName || "",
          phone: cached.phone || "",
          role: cached.role || "owner",
          organizations: {
            name: cached.organizationName || "Ma Boutique",
            created_at: cached.trialEndsAt
              ? new Date(new Date(cached.trialEndsAt).getTime() - 14 * 24 * 60 * 60 * 1000).toISOString()
              : new Date().toISOString(),
            subscriptions: cached.hasActiveSub
              ? [{ plan: cached.activePlan || "starter", status: "active", current_period_end: cached.subscriptionEndsAt }]
              : [],
          },
        });
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsLoadingProfile(false);
        return;
      }

      try {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          const metadata = session.user.user_metadata || {};
          if (metadata.smsAlerts !== undefined) setSmsAlerts(metadata.smsAlerts);
          if (metadata.emailReports !== undefined) setEmailReports(metadata.emailReports);

          const { data: profile } = await supabase
            .from("profiles")
            .select(`
              *,
              organizations(name, sector, created_at, subscriptions(plan, status, current_period_end, created_at)),
              locations(name, address)
            `)
            .eq("id", session.user.id)
            .single();
          if (profile) {
            setProfileData(profile);
            const sectorValue = (profile as any)?.organizations?.sector || metadata.business_sector || "";
            applyInitialSector(sectorValue);
          } else if (metadata.business_sector) {
            applyInitialSector(metadata.business_sector);
          }
        }
      } catch (error) {
        console.warn("Mode hors ligne : utilisation du profil local en cache.", error);
      } finally {
        setIsLoadingProfile(false);
      }
    }
    fetchProfile();
  }, []);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!navigator.onLine) {
      toast.error("Une connexion internet est requise pour modifier votre mot de passe.");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("Le mot de passe doit contenir au moins 6 caractères.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Les mots de passe ne correspondent pas.");
      return;
    }
    setIsUpdatingPassword(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        toast.error(error.message);
      } else {
        toast.success("Mot de passe mis à jour avec succès !");
        setNewPassword("");
        setConfirmPassword("");
      }
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleSignOutOtherDevices = async () => {
    if (!navigator.onLine) {
      toast.error("Connexion internet requise.");
      return;
    }
    const supabase = createClient();
    const { error } = await supabase.auth.signOut({ scope: "others" });
    if (error) toast.error(error.message);
    else toast.success("Tous les autres appareils ont été déconnectés.");
  };

  const handleManualSyncAndWarm = async () => {
    if (!navigator.onLine) {
      toast.info("Mode hors ligne actif : vos données locales sont en sécurité.");
      return;
    }
    setIsSyncingNow(true);
    try {
      const [res] = await Promise.all([
        syncWithSupabaseDetailed(),
        warmOfflineRoutesCache(),
        requestPersistentStorage().then(setStorageInfo),
      ]);
      if (res.success) {
        toast.success("Données synchronisées et cache hors ligne (90 jours) prêt !");
      } else {
        toast.error(res.error || "Erreur de synchronisation.");
      }
    } finally {
      setIsSyncingNow(false);
    }
  };

  const updatePreference = async (key: 'smsAlerts' | 'emailReports', value: boolean) => {
    if (key === 'smsAlerts') setSmsAlerts(value);
    if (key === 'emailReports') setEmailReports(value);
    
    try {
      const supabase = createClient();
      await supabase.auth.updateUser({
        data: { [key]: value }
      });
    } catch (error) {
      console.error("Erreur de sauvegarde des préférences", error);
    }
  };

  const handleSubscribe = async (planId: string) => {
    setLoadingPlan(planId);
    try {
      const actualPlanId = planId === 'premium' ? 'business' : planId;
      const result = await createSubscriptionPayment(actualPlanId);
      if (result?.error) {
        toast.error(result.error);
        setLoadingPlan(null);
      } else if (result?.url) {
        window.location.href = result.url;
      } else {
        setLoadingPlan(null);
      }
    } catch (error) {
      console.error(error);
      setLoadingPlan(null);
    }
  };

  const handleProfileUpdate = (formData: FormData) => {
    setUpdateMessage(null);
    startTransition(async () => {
      const result = await updateUserProfile(formData);
      if (result?.error) {
        setUpdateMessage({ type: "error", text: result.error });
      } else if (result?.success) {
        const locationName = formData.get("locationName") as string;
        const locationAddress = formData.get("locationAddress") as string;
        const activeLocId = formData.get("activeLocationId") as string;
        
        // Update local Dexie DB immediately for instant UI feedback
        if (activeLocId && locationName) {
           await db.locations.update(activeLocId, { 
             name: locationName, 
             ...(locationAddress && { address: locationAddress })
           });
        } else {
           // Fallback if no active location ID but we want to refresh
           const locs = await db.locations.toArray();
           if (locs.length > 0 && locationName) {
             await db.locations.update(locs[0].id, {
               name: locationName,
               ...(locationAddress && { address: locationAddress })
             });
           }
        }
        
        // Background sync to ensure full consistency
        import("@/lib/sync").then(({ syncWithSupabase }) => {
          syncWithSupabase().catch(console.error);
        });

        setUpdateMessage({ type: "success", text: "Profil mis à jour avec succès." });
      }
    });
  };

  let currentPlanKey: "trial" | "starter" | "business" | "enterprise" | "expired" = "trial";
  let currentPlanName = "Essai Gratuit (14 jours)";
  let daysRemainingText = "Calcul des jours restants...";
  let showPremiumButton = true;

  if (profileData?.organizations) {
    const org = profileData.organizations;
    const resolved = resolvePlanFromOrgData(org.created_at, org.subscriptions);
    currentPlanKey = resolved.entitlements.plan;
    currentPlanName = resolved.entitlements.label;

    if (resolved.entitlements.isPaid) {
      daysRemainingText =
        resolved.daysRemaining > 0
          ? `Il vous reste ${resolved.daysRemaining} jour(s) d'abonnement.`
          : "Votre abonnement a expiré.";
      showPremiumButton = currentPlanKey === "starter";
    } else if (resolved.entitlements.isTrial) {
      daysRemainingText = `Il vous reste ${resolved.daysRemaining} jour(s) d'essai gratuit (accès complet).`;
      showPremiumButton = true;
    } else {
      daysRemainingText = "Votre période d'essai ou abonnement a expiré.";
      showPremiumButton = true;
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500 w-full">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">Paramètres</h2>
        <p className="text-slate-500">Gérez les informations de votre boutique et vos préférences.</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden min-h-[500px]">
        <div className="flex border-b border-slate-100 overflow-x-auto hide-scrollbar">
          {!isExpired ? (
            tabs.map((tab) => (
              <button 
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-6 py-4 text-sm font-medium whitespace-nowrap transition-colors relative ${
                  activeTab === tab 
                    ? "text-brand-blue" 
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                {tab}
                {activeTab === tab && (
                  <span className="absolute bottom-0 left-0 w-full h-0.5 bg-brand-blue rounded-t-full" />
                )}
              </button>
            ))
          ) : (
            <div className="px-6 py-4 text-sm font-medium text-brand-red flex items-center gap-2">
              <Shield className="w-5 h-5" />
              Application verrouillée : Abonnement expiré. Veuillez renouveler pour débloquer les autres fonctionnalités.
            </div>
          )}
        </div>

        <div className="p-6 sm:p-8">
          
          {/* TAB: PROFIL */}
          {activeTab === "Profil" && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
              {isLoadingProfile ? (
                <div className="p-8 text-center text-slate-500 animate-pulse">Chargement du profil...</div>
              ) : (
                <form action={handleProfileUpdate} className="space-y-8">
                  {/* Informations Personnelles */}
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2 mb-6">
                      <User className="w-5 h-5 text-brand-blue" />
                      Informations Personnelles
                    </h3>
                    
                    <input 
                      type="hidden" 
                      name="activeLocationId" 
                      value={activeLocationId || activeStore?.id || profileData?.locations?.id || ""} 
                    />

                    <div className="bg-slate-50 border border-slate-100 rounded-2xl p-6 grid sm:grid-cols-2 gap-6">
                      <div>
                        <label htmlFor="fullName" className="block text-sm font-medium text-slate-700 mb-1">
                          Nom complet
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                            <User className="h-5 w-5 text-slate-400" aria-hidden="true" />
                          </div>
                          <input
                            type="text"
                            name="fullName"
                            id="fullName"
                            defaultValue={profileData?.full_name || ""}
                            className="block w-full rounded-xl border-0 py-2.5 pl-10 pr-4 text-slate-900 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm sm:leading-6 transition-all"
                            placeholder="Votre nom complet"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="phone" className="block text-sm font-medium text-slate-700 mb-1">
                          Numéro de téléphone (Connexion)
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                            <Smartphone className="h-5 w-5 text-slate-400" aria-hidden="true" />
                          </div>
                          <input
                            type="tel"
                            name="phone"
                            id="phone"
                            required
                            defaultValue={profileData?.phone || ""}
                            className="block w-full rounded-xl border-0 py-2.5 pl-10 pr-4 text-slate-900 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm sm:leading-6 transition-all"
                            placeholder="Ex: 655 00 00 00"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-sm font-medium text-slate-700 mb-1">
                          Rôle sur la plateforme
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                            <Shield className="h-5 w-5 text-slate-400" aria-hidden="true" />
                          </div>
                          <input
                            type="text"
                            disabled
                            value={profileData?.role === 'owner' ? 'Propriétaire' : profileData?.role === 'manager' ? 'Manager' : 'Employé'}
                            className="block w-full rounded-xl border-0 py-2.5 pl-10 pr-4 text-slate-500 bg-slate-100 ring-1 ring-inset ring-slate-200 sm:text-sm sm:leading-6 cursor-not-allowed"
                          />
                        </div>
                        <p className="text-xs text-slate-500 mt-1">Le rôle détermine vos droits d'accès. Seul le propriétaire peut le modifier.</p>
                      </div>
                    </div>
                  </div>

                  {/* Informations de la Boutique */}
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2 mb-6">
                      <Store className="w-5 h-5 text-brand-orange" />
                      Informations de l'Entreprise
                    </h3>
                    
                    <div className="bg-slate-50 border border-slate-100 rounded-2xl p-6 grid sm:grid-cols-2 gap-6">
                      <div className="sm:col-span-2">
                        <label htmlFor="orgName" className="block text-sm font-medium text-slate-700 mb-1">
                          Nom de l&apos;entreprise / boutique principale
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                            <Store className="h-5 w-5 text-slate-400" aria-hidden="true" />
                          </div>
                          <input
                            type="text"
                            name="orgName"
                            id="orgName"
                            defaultValue={profileData?.organizations?.name || ""}
                            className="block w-full rounded-xl border-0 py-2.5 pl-10 pr-4 text-slate-900 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm sm:leading-6 transition-all"
                            placeholder="Ex: Ma Super Boutique"
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label htmlFor="orgSector" className="block text-sm font-medium text-slate-700 mb-1">
                          Secteur d&apos;activité / Service
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                            <Package className="h-5 w-5 text-slate-400" aria-hidden="true" />
                          </div>
                          <select
                            id="orgSector"
                            name="orgSector"
                            value={selectedOrgSector}
                            onChange={(e) => {
                              setSelectedOrgSector(e.target.value);
                              if (e.target.value !== CUSTOM_OPTION_VALUE) setCustomOrgSector("");
                            }}
                            className="block w-full appearance-none rounded-xl border-0 py-2.5 pl-10 pr-10 text-slate-900 bg-white ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm sm:leading-6 transition-all cursor-pointer"
                          >
                            <option value="">Sélectionnez votre secteur ou service...</option>
                            {DEFAULT_BUSINESS_SECTORS.map((sector) => (
                              <option key={sector} value={sector}>{sector}</option>
                            ))}
                            <option value={CUSTOM_OPTION_VALUE}>Autre (Personnaliser mon secteur / service...)</option>
                          </select>
                          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3">
                            <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          </div>
                        </div>
                        {selectedOrgSector === CUSTOM_OPTION_VALUE && (
                          <div className="mt-2 animate-in fade-in slide-in-from-top-1 duration-200">
                            <div className="relative rounded-xl shadow-sm">
                              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                                <Sparkles className="h-4 w-4 text-brand-blue" aria-hidden="true" />
                              </div>
                              <input
                                type="text"
                                name="customOrgSector"
                                required
                                value={customOrgSector}
                                onChange={(e) => setCustomOrgSector(e.target.value)}
                                className="block w-full rounded-xl border-0 py-2.5 pl-9 pr-4 text-slate-900 bg-blue-50/30 focus:bg-white ring-2 ring-inset ring-brand-blue/40 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm sm:leading-6 transition-all"
                                placeholder="Précisez votre secteur ou service (Ex: Pressing, Salon, Librairie...)"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div>
                        <label htmlFor="locationName" className="block text-sm font-medium text-slate-700 mb-1">
                          Nom du point de vente actuel
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                            <Store className="h-5 w-5 text-slate-400" aria-hidden="true" />
                          </div>
                          <input
                            type="text"
                            name="locationName"
                            id="locationName"
                            defaultValue={activeStore?.name || profileData?.locations?.name || ""}
                            className="block w-full rounded-xl border-0 py-2.5 pl-10 pr-4 text-slate-900 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm sm:leading-6 transition-all"
                            placeholder="Ex: Succursale Centre-ville"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="locationAddress" className="block text-sm font-medium text-slate-700 mb-1">
                          Adresse
                        </label>
                        <div className="relative rounded-xl shadow-sm">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                            <MapPin className="h-5 w-5 text-slate-400" aria-hidden="true" />
                          </div>
                          <input
                            type="text"
                            name="locationAddress"
                            id="locationAddress"
                            defaultValue={activeStore?.address || profileData?.locations?.address || ""}
                            className="block w-full rounded-xl border-0 py-2.5 pl-10 pr-4 text-slate-900 ring-1 ring-inset ring-slate-200 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue sm:text-sm sm:leading-6 transition-all"
                            placeholder="Ex: Rue des Marchands, Douala"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {updateMessage && (
                    <div className={`p-4 rounded-xl text-sm ${updateMessage.type === "success" ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
                      {updateMessage.text}
                    </div>
                  )}
                  
                  <div className="flex justify-end pt-4">
                    <button 
                      type="submit"
                      disabled={isPending}
                      className="inline-flex items-center justify-center bg-brand-blue text-white px-8 py-3 rounded-xl text-sm font-medium hover:bg-brand-blue/90 transition-all shadow-sm disabled:opacity-70 disabled:cursor-not-allowed w-full sm:w-auto"
                    >
                      {isPending ? "Enregistrement..." : "Enregistrer les modifications"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB: ABONNEMENT */}
          {activeTab === "Abonnement" && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2 mb-6">
                  <CreditCard className="w-5 h-5 text-brand-green" />
                  Forfait & Facturation
                </h3>
                
                <div className="bg-gradient-to-r from-brand-dark to-slate-800 rounded-2xl p-6 text-white mb-8 shadow-lg shadow-brand-dark/10">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                      <p className="text-brand-blue font-semibold uppercase tracking-wider text-xs mb-1">Plan Actuel</p>
                      <h4 className="text-2xl font-bold">{currentPlanName}</h4>
                      <p className="text-slate-300 mt-1 text-sm">{daysRemainingText}</p>
                    </div>
                    {showPremiumButton && (
                      <button disabled={loadingPlan === 'premium'} onClick={() => handleSubscribe('premium')} className="bg-brand-green text-white px-5 py-2.5 rounded-xl text-sm font-medium hover:bg-brand-green/90 transition-colors whitespace-nowrap shadow-sm disabled:opacity-70">
                        {loadingPlan === 'premium' ? "Redirection..." : "Passer en Premium"}
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid md:grid-cols-3 gap-6">
                  {/* Plan Starter */}
                  <div className={`rounded-2xl p-6 relative flex flex-col bg-white hover:shadow-md hover:-translate-y-1 transition-all duration-300 ${currentPlanKey === "starter" ? "border-2 border-emerald-500 shadow-md" : "border border-slate-200 hover:border-slate-300"}`}>
                    {currentPlanKey === "starter" && (
                      <div className="absolute top-0 right-6 transform -translate-y-1/2 bg-emerald-600 text-white px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest shadow-sm">
                        Actif
                      </div>
                    )}
                    <h4 className="text-lg font-bold text-slate-900">Starter</h4>
                    <p className="text-sm text-slate-500 mt-1">Boutique individuelle.</p>
                    <div className="mt-4 mb-6">
                      <span className="text-2xl font-bold text-slate-900">5 000</span>
                      <span className="text-sm text-slate-500"> FCFA/mois</span>
                    </div>
                    <ul className="space-y-3 mb-6 flex-1">
                      {["1 Boutique individuelle", "Produits illimités", "Alertes de stock", "1 Utilisateur"].map((feature, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-slate-700 leading-tight">
                          <Check className="w-4 h-4 text-brand-blue shrink-0 mt-0.5" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <button
                      disabled={loadingPlan === 'starter' || currentPlanKey === 'starter'}
                      onClick={() => handleSubscribe('starter')}
                      className="w-full text-center py-2 border border-slate-200 text-slate-700 rounded-xl font-medium text-sm hover:bg-slate-50 hover:border-slate-300 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {currentPlanKey === 'starter' ? "Forfait actuel" : loadingPlan === 'starter' ? "Patientez..." : "Choisir Starter"}
                    </button>
                  </div>

                  {/* Plan Business */}
                  <div className={`rounded-2xl p-6 relative bg-gradient-to-b from-brand-blue/5 to-white flex flex-col shadow-md shadow-brand-blue/10 hover:shadow-lg hover:shadow-brand-blue/20 hover:-translate-y-1 transition-all duration-300 ${currentPlanKey === "business" ? "border-2 border-emerald-500" : "border-2 border-brand-blue"}`}>
                    <div className={`absolute top-0 right-6 transform -translate-y-1/2 text-white px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest shadow-sm ${currentPlanKey === "business" ? "bg-emerald-600" : "bg-brand-blue"}`}>
                      {currentPlanKey === "business" ? "Actif" : "Populaire"}
                    </div>
                    <h4 className="text-lg font-bold text-brand-blue">Business</h4>
                    <p className="text-sm text-slate-500 mt-1">Pour la croissance.</p>
                    <div className="mt-4 mb-6">
                      <span className="text-2xl font-bold text-slate-900">15 000</span>
                      <span className="text-sm text-slate-500"> FCFA/mois</span>
                    </div>
                    <ul className="space-y-3 mb-6 flex-1">
                      {["Multi-points de vente", "Multi-utilisateurs", "Supervision à distance", "Rapports avancés & Exports PDF/CSV"].map((feature, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-slate-700 leading-tight">
                          <Check className="w-4 h-4 text-brand-blue shrink-0 mt-0.5" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <button
                      disabled={loadingPlan === 'business' || currentPlanKey === 'business'}
                      onClick={() => handleSubscribe('business')}
                      className="w-full text-center py-2 bg-brand-blue text-white rounded-xl font-medium text-sm hover:bg-blue-600 hover:shadow-md transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {currentPlanKey === 'business' ? "Forfait actuel" : loadingPlan === 'business' ? "Patientez..." : "Passer en Business"}
                    </button>
                  </div>

                  {/* Plan Enterprise */}
                  <div className="border border-slate-200 rounded-2xl p-6 relative flex flex-col bg-white hover:shadow-md hover:border-slate-300 hover:-translate-y-1 transition-all duration-300">
                    <h4 className="text-lg font-bold text-slate-900">Enterprise</h4>
                    <p className="text-sm text-slate-500 mt-1">Besoins sur-mesure.</p>
                    <div className="mt-4 mb-6">
                      <span className="text-2xl font-bold text-slate-900">Sur devis</span>
                    </div>
                    <ul className="space-y-3 mb-6 flex-1">
                      {["Besoins sur-mesure", "Accompagnement", "Intégration API"].map((feature, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-slate-700 leading-tight">
                          <Check className="w-4 h-4 text-brand-blue shrink-0 mt-0.5" />
                          {feature}
                        </li>
                      ))}
                    </ul>
                    <a 
                      href={`https://wa.me/${process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP_NUMBER || "237000000000"}?text=${encodeURIComponent("Bonjour, je souhaite un devis pour le plan Enterprise.")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full block text-center py-2 bg-slate-900 text-white rounded-xl font-medium text-sm hover:bg-slate-800 hover:shadow-md transition-all"
                    >
                      Nous contacter
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: MES BOUTIQUES */}
          {activeTab === "Mes Boutiques" && (
            <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                    <Store className="w-5 h-5 text-brand-blue" />
                    Mes points de vente ({localStores.length})
                  </h3>
                  <p className="text-sm text-slate-500 mt-1">
                    Consultez et gérez l&apos;ensemble de vos boutiques et entrepôts.
                  </p>
                </div>
                <Link
                  href="/dashboard/locations"
                  className="inline-flex items-center gap-2 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-800 transition-colors w-fit"
                >
                  <Plus className="w-4 h-4" />
                  Gérer / Ajouter une boutique
                </Link>
              </div>

              {localStores.length > 0 ? (
                <div className="grid sm:grid-cols-2 gap-4">
                  {localStores.map((loc) => (
                    <div
                      key={loc.id}
                      className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 flex items-start justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-slate-900">{loc.name}</p>
                        <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          {loc.address || "Adresse non renseignée"}
                        </p>
                      </div>
                      {loc.isMain && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                          Principal
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-8 text-center">
                  <Store className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-slate-500">Aucun point de vente enregistré localement.</p>
                </div>
              )}
            </div>
          )}

          {/* TAB: NOTIFICATIONS */}
          {activeTab === "Notifications" && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2 mb-6">
                  <BellRing className="w-5 h-5 text-brand-orange" />
                  Préférences de notification
                </h3>
                
                <div className="space-y-6">
                  <div className="flex items-center justify-between p-4 rounded-xl border border-slate-100 hover:border-slate-200 transition-colors bg-slate-50/50">
                    <div className="flex items-start gap-3">
                      <Smartphone className="w-5 h-5 text-slate-400 mt-0.5" />
                      <div>
                        <p className="font-medium text-slate-900">Alertes SMS pour rupture de stock</p>
                        <p className="text-sm text-slate-500">Recevez un SMS quand un produit atteint le seuil critique.</p>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" className="sr-only peer" checked={smsAlerts} onChange={(e) => updatePreference('smsAlerts', e.target.checked)} />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-blue"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between p-4 rounded-xl border border-slate-100 hover:border-slate-200 transition-colors bg-slate-50/50">
                    <div className="flex items-start gap-3">
                      <Mail className="w-5 h-5 text-slate-400 mt-0.5" />
                      <div>
                        <p className="font-medium text-slate-900">Rapport hebdomadaire</p>
                        <p className="text-sm text-slate-500">Recevez un résumé de vos ventes par email chaque lundi.</p>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input type="checkbox" className="sr-only peer" checked={emailReports} onChange={(e) => updatePreference('emailReports', e.target.checked)} />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-blue"></div>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB: SÉCURITÉ */}
          {activeTab === "Sécurité" && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
              {/* Mode Hors Ligne & Stockage Longue Durée */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <HardDrive className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900">Mode Hors Ligne Longue Durée ({MAX_OFFLINE_DAYS} jours)</h3>
                      <p className="text-xs text-slate-500">
                        Vendez et gérez votre stock sans internet — synchronisation automatique au retour du réseau.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isSyncingNow}
                    onClick={handleManualSyncAndWarm}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 w-fit"
                  >
                    {isSyncingNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Synchroniser &amp; Précharger
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                    <p className="text-slate-500">Stockage persistant</p>
                    <p className="font-bold text-emerald-700 mt-1">
                      {storageInfo.persisted ? "Activé (Protégé)" : "Actif (Local IndexedDB)"}
                    </p>
                  </div>
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                    <p className="text-slate-500">Opérations en attente</p>
                    <p className="font-bold text-slate-900 mt-1">{pendingOfflineCount} élément(s)</p>
                  </div>
                  <div className="bg-white p-3.5 rounded-xl border border-slate-200/80">
                    <p className="text-slate-500">Espace utilisé</p>
                    <p className="font-bold text-slate-900 mt-1">
                      {storageInfo.usageMB !== undefined ? `${storageInfo.usageMB} Mo` : "Léger"}
                      {storageInfo.quotaMB ? ` / ${storageInfo.quotaMB} Mo` : ""}
                    </p>
                  </div>
                </div>
              </div>

              {/* Real Password Change */}
              <div>
                <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2 mb-4">
                  <Key className="w-5 h-5 text-slate-700" />
                  Modifier mon mot de passe
                </h3>
                <form onSubmit={handlePasswordChange} className="bg-slate-50 border border-slate-100 rounded-2xl p-6 grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Nouveau mot de passe (min. 6 caractères)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      Confirmer le mot de passe
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={isUpdatingPassword}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-brand-blue hover:bg-blue-600 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-60"
                    >
                      {isUpdatingPassword && <Loader2 className="w-4 h-4 animate-spin" />}
                      Mettre à jour le mot de passe
                    </button>
                  </div>
                </form>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900 text-sm">Sessions actives</p>
                  <p className="text-xs text-slate-500">Déconnectez tous vos autres téléphones ou ordinateurs en un clic.</p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOutOtherDevices}
                  className="text-brand-red font-semibold text-sm hover:bg-red-50 px-4 py-2 rounded-xl border border-red-100 transition-colors shrink-0"
                >
                  Déconnecter les autres appareils
                </button>
              </div>
            </div>
          )}

          {/* TAB: LÉGAL & SUPPORT */}
          {activeTab === "Légal & Support" && (
            <div className="space-y-8 animate-in fade-in slide-in-from-right-4 duration-300">
              <div className="grid md:grid-cols-2 gap-8">
                {/* Support Section */}
                <div className="bg-white rounded-2xl p-6 border border-slate-200">
                  <SupportTickets />
                </div>

                {/* Legal Section */}
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2 mb-4">
                    <Shield className="w-5 h-5 text-slate-500" />
                    Documents Légaux
                  </h3>
                  <p className="text-sm text-slate-500 mb-6">
                    Consultez nos engagements concernant vos données et l'utilisation du service.
                  </p>
                  <div className="space-y-3">
                    <a href="/mentions-legales" target="_blank" className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 hover:border-brand-blue hover:bg-blue-50/50 group transition-all">
                      <span className="font-medium text-slate-700 group-hover:text-brand-blue">Mentions Légales</span>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-brand-blue group-hover:translate-x-1 transition-transform" />
                    </a>
                    <a href="/confidentialite" target="_blank" className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 hover:border-brand-blue hover:bg-blue-50/50 group transition-all">
                      <span className="font-medium text-slate-700 group-hover:text-brand-blue">Politique de Confidentialité</span>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-brand-blue group-hover:translate-x-1 transition-transform" />
                    </a>
                    <a href="/cgu" target="_blank" className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 hover:border-brand-blue hover:bg-blue-50/50 group transition-all">
                      <span className="font-medium text-slate-700 group-hover:text-brand-blue">Conditions Générales (CGU)</span>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-brand-blue group-hover:translate-x-1 transition-transform" />
                    </a>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500 animate-pulse">Chargement des paramètres...</div>}>
      <SettingsContent />
    </Suspense>
  );
}
