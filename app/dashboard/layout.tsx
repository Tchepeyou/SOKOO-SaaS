"use client";

import { useState, useEffect } from "react";
import Sidebar from "@/components/dashboard/Sidebar";
import Header from "@/components/dashboard/Header";
import WhatsAppButton from "@/components/dashboard/WhatsAppButton";
import { db } from "@/lib/db";
import { createClient } from "@/lib/supabase/client";
import { useRouter, usePathname } from "next/navigation";
import { syncWithSupabaseDetailed, getPendingSyncCount } from "@/lib/sync";
import {
  getOfflineSession,
  saveOfflineSession,
  isOfflineSessionWithinWindow,
  isOfflineSubscriptionExpired,
  requestPersistentStorage,
  warmOfflineRoutesCache,
} from "@/lib/offline";
import { toast } from "sonner";

import { LocationProvider } from "@/lib/contexts/LocationContext";
import MobileNavBar from "@/components/dashboard/MobileNavBar";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [needsReauthSync, setNeedsReauthSync] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // 1. Protéger IndexedDB et le cache PWA contre l'éviction automatique (mode hors ligne 30j+)
    requestPersistentStorage().catch(() => {});

    // 2. Précharger les routes /dashboard/* pour une navigation 100% hors ligne
    if (navigator.onLine) {
      warmOfflineRoutesCache().catch(() => {});
    }

    const runBackgroundSync = async (showToast = false) => {
      if (!navigator.onLine) return;
      const res = await syncWithSupabaseDetailed();
      if (res.needsReauth) {
        const pending = await getPendingSyncCount();
        if (pending > 0) {
          setNeedsReauthSync(true);
        }
      } else if (res.success) {
        setNeedsReauthSync(false);
        if (showToast && res.pushedCount && res.pushedCount > 0) {
          toast.success(
            `${res.pushedCount} opération${res.pushedCount > 1 ? "s" : ""} hors ligne synchronisée${res.pushedCount > 1 ? "s" : ""} !`
          );
        }
      }
    };

    // Initial sync
    runBackgroundSync(false);

    // Auto-sync immediately when connection returns (even after 30+ days offline)
    const handleOnline = () => {
      toast.info("Connexion retrouvée — synchronisation en cours...");
      warmOfflineRoutesCache().catch(() => {});
      runBackgroundSync(true);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        runBackgroundSync(false);
      }
    };

    // Periodic gentle sync check every 5 minutes when online
    const interval = setInterval(() => {
      if (navigator.onLine) {
        runBackgroundSync(false);
      }
    }, 5 * 60 * 1000);

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    async function checkAccess() {
      const cachedOffline = getOfflineSession();

      function applyRoleAndLock(role: string, expired: boolean, blocked: boolean) {
        if (blocked || role === "blocked") {
          setIsBlocked(true);
          setIsAuthorized(true);
          return;
        }
        setIsBlocked(false);

        if (expired) {
          setIsLocked(true);
          if (
            role === "admin" ||
            role === "owner" ||
            role === "Propriétaire" ||
            role === "Administrateur"
          ) {
            if (pathname !== "/dashboard/settings") {
              router.push("/dashboard/settings?tab=Abonnement&expired=true");
              return;
            }
          } else {
            if (pathname !== "/dashboard/expired") {
              router.push("/dashboard/expired");
              return;
            }
          }
        } else {
          setIsLocked(false);
          if (role === "employee" || role === "Vendeur") {
            if (pathname !== "/dashboard/pos" && pathname !== "/dashboard/sales") {
              router.push("/dashboard/pos");
              return;
            }
          } else if (role === "manager" || role === "Superviseur") {
            if (
              pathname.startsWith("/dashboard/team") ||
              pathname.startsWith("/dashboard/settings")
            ) {
              router.push("/dashboard");
              return;
            }
          }
        }
        setIsAuthorized(true);
      }

      // 1. INSTANT OFFLINE-FIRST RENDER : si une session locale valide (< 90 jours) existe,
      // on débloque l'interface IMMÉDIATEMENT (0 ms de spinner, même sur réseau mobile lent ou coupé).
      const hasValidOfflineCache = Boolean(
        cachedOffline && isOfflineSessionWithinWindow(cachedOffline)
      );
      if (hasValidOfflineCache && cachedOffline) {
        const cachedExpired = isOfflineSubscriptionExpired(cachedOffline);
        localStorage.setItem("isTrialExpired", cachedExpired ? "true" : "false");
        applyRoleAndLock(
          cachedOffline.role || "owner",
          cachedExpired,
          Boolean(cachedOffline.isBlocked)
        );
      }

      // Si strictement hors ligne, inutile de tenter un appel réseau Supabase
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        if (!hasValidOfflineCache) {
          setIsAuthorized(true);
        }
        return;
      }

      // 2. Vérification réseau en arrière-plan (avec timeout strict pour ne jamais bloquer sur mobile)
      try {
        const supabase = createClient();
        const { data } = await supabase.auth.getSession();

        if (!data.session) {
          if (hasValidOfflineCache && cachedOffline) {
            const pending = await getPendingSyncCount();
            if (!navigator.onLine || pending > 0) {
              if (navigator.onLine && pending > 0) {
                setNeedsReauthSync(true);
              }
              return;
            }
          }
          if (!navigator.onLine) {
            setIsAuthorized(true);
            return;
          }
          setIsAuthorized(false);
          router.push("/login");
          return;
        }

        const userId = data.session.user.id;
        let role: string = cachedOffline?.role || "owner";
        let isTrialExpired = localStorage.getItem("isTrialExpired") === "true";
        let blocked = false;

        if (!cachedOffline?.role) {
          const member = await db.teamMembers.get(userId);
          if (member?.role) role = member.role;
        }

        try {
          const profilePromise = supabase
            .from("profiles")
            .select(
              `
              role,
              full_name,
              phone,
              location_id,
              organization_id,
              organizations (
                name,
                created_at,
                subscriptions (
                  plan,
                  status,
                  current_period_end
                )
              )
            `
            )
            .eq("id", userId)
            .single();

          const timeoutPromise = new Promise<{ data: null }>((resolve) =>
            setTimeout(() => resolve({ data: null }), 5000)
          );
          const { data: profile } = (await Promise.race([profilePromise, timeoutPromise])) as any;

          if (profile) {
            role = profile.role || role || "owner";
            blocked = profile.role === "blocked";
            const org: any = profile.organizations;
            const nowMs = Date.now();
            let activeSub: any = null;
            let trialEndsAt: string | null = null;

            if (org) {
              activeSub =
                org.subscriptions && Array.isArray(org.subscriptions)
                  ? org.subscriptions.find(
                      (s: any) =>
                        s.status === "active" &&
                        (!s.current_period_end ||
                          new Date(s.current_period_end).getTime() > nowMs)
                    )
                  : null;
              trialEndsAt = org.created_at
                ? new Date(
                    new Date(org.created_at).getTime() + 14 * 24 * 60 * 60 * 1000
                  ).toISOString()
                : null;

              if (activeSub) {
                isTrialExpired = false;
                localStorage.setItem("isTrialExpired", "false");
              } else if (trialEndsAt && new Date(trialEndsAt).getTime() < nowMs) {
                isTrialExpired = true;
                localStorage.setItem("isTrialExpired", "true");
              } else {
                isTrialExpired = false;
                localStorage.setItem("isTrialExpired", "false");
              }
            }

            saveOfflineSession({
              userId,
              organizationId: profile.organization_id || null,
              organizationName: org?.name,
              locationId: profile.location_id || null,
              role,
              fullName: profile.full_name || undefined,
              phone: profile.phone || undefined,
              hasActiveSub: Boolean(activeSub),
              activePlan: activeSub?.plan,
              subscriptionEndsAt: activeSub?.current_period_end || null,
              trialEndsAt,
              isBlocked: blocked,
            });
          }
        } catch (fetchError) {
          // Network hiccup: smoothly keep cached offline session
          if (cachedOffline && isOfflineSessionWithinWindow(cachedOffline)) {
            role = cachedOffline.role || role;
            isTrialExpired = isOfflineSubscriptionExpired(cachedOffline);
            blocked = Boolean(cachedOffline.isBlocked);
          }
        }

        applyRoleAndLock(role, isTrialExpired, blocked);
      } catch (e) {
        console.error("RoleGuard error:", e);
        if (cachedOffline && isOfflineSessionWithinWindow(cachedOffline)) {
          applyRoleAndLock(
            cachedOffline.role || "owner",
            isOfflineSubscriptionExpired(cachedOffline),
            Boolean(cachedOffline.isBlocked)
          );
          return;
        }
        setIsAuthorized(true);
      }
    }

    checkAccess();
  }, [pathname, router]);

  if (isAuthorized === false || isAuthorized === null) {
    return (
      <div className="flex h-screen items-center justify-center bg-brand-light dark:bg-slate-950">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-dark"></div>
      </div>
    );
  }

  if (isBlocked) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-sm border border-slate-200 p-8 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 text-red-600 flex items-center justify-center font-bold text-2xl">
            !
          </div>
          <h2 className="text-xl font-bold text-slate-900">Compte suspendu</h2>
          <p className="text-sm text-slate-500">
            Votre accès à la plateforme Sokoo a été temporairement suspendu par l&apos;administrateur.
            Veuillez contacter le support technique pour plus d&apos;informations.
          </p>
          <button
            type="button"
            onClick={async () => {
              const supabase = createClient();
              await supabase.auth.signOut();
              router.push("/login");
            }}
            className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold transition-colors"
          >
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  return (
    <LocationProvider>
      <div className="flex h-screen overflow-hidden print:h-auto print:overflow-visible print:block bg-slate-50 dark:bg-slate-950">
        {!isLocked && (
          <div className="print:hidden">
            <Sidebar isOpen={isSidebarOpen} setIsOpen={setIsSidebarOpen} />
          </div>
        )}
        <div className="flex flex-col flex-1 overflow-hidden print:overflow-visible print:block w-full relative z-0">
          {!isLocked && (
            <div className="print:hidden">
              <Header setSidebarOpen={setIsSidebarOpen} />
            </div>
          )}
          {needsReauthSync && (
            <div className="print:hidden bg-amber-50 border-b border-amber-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
              <span>
                <strong>Données hors ligne en attente :</strong> votre session a expiré pendant votre
                absence. Reconnectez-vous pour synchroniser automatiquement toutes vos ventes et
                produits sans rien perdre.
              </span>
              <button
                type="button"
                onClick={() => router.push("/login")}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-lg transition-colors"
              >
                Se reconnecter
              </button>
            </div>
          )}
          <main className="flex-1 overflow-y-auto print:overflow-visible bg-white md:rounded-tl-3xl md:border-t md:border-l md:border-slate-200 shadow-sm p-4 md:p-6 lg:p-8 pb-28 md:pb-6 lg:pb-8 print:p-0 print:border-none print:shadow-none">
            {children}
          </main>
        </div>
        {!isLocked && (
          <div className="print:hidden">
            <MobileNavBar />
          </div>
        )}
        {!isLocked && (
          <div className="print:hidden">
            <WhatsAppButton />
          </div>
        )}
      </div>
    </LocationProvider>
  );
}
