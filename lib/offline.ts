/**
 * Gestionnaire du mode hors ligne longue durée (30+ jours, jusqu'à 90 jours) pour Sokoo SaaS.
 * - Demande le stockage persistant au navigateur (navigator.storage.persist)
 * - Sauvegarde un instantané sécurisé de session hors ligne (rôle, org, abonnement, essai)
 * - Pré-cache toutes les routes /dashboard/* dans le Cache Storage pour une navigation 100% offline
 */

export const OFFLINE_SESSION_KEY = "sokoo_offline_session_v1";
export const LAST_SYNC_AT_KEY = "sokoo_last_sync_at";
export const MAX_OFFLINE_DAYS = 90; // 90 jours d'autonomie hors ligne (largement > 1 mois)

export interface OfflineSessionSnapshot {
  userId: string;
  organizationId: string | null;
  organizationName?: string;
  locationId?: string | null;
  role: string;
  fullName?: string;
  phone?: string;
  hasActiveSub: boolean;
  activePlan?: string;
  subscriptionEndsAt?: string | null;
  trialEndsAt?: string | null;
  isBlocked?: boolean;
  cachedAt: number;
  lastOnlineAt: number;
}

export function saveOfflineSession(snapshot: Omit<OfflineSessionSnapshot, "cachedAt" | "lastOnlineAt">) {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    const full: OfflineSessionSnapshot = {
      ...snapshot,
      cachedAt: now,
      lastOnlineAt: now,
    };
    localStorage.setItem(OFFLINE_SESSION_KEY, JSON.stringify(full));
    localStorage.setItem("sokoo_last_user_id", snapshot.userId);
  } catch (e) {
    console.warn("[Offline] Impossible de sauvegarder la session locale:", e);
  }
}

export function getOfflineSession(): OfflineSessionSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(OFFLINE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineSessionSnapshot;
    if (!parsed?.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearOfflineSession() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(OFFLINE_SESSION_KEY);
    localStorage.removeItem(LAST_SYNC_AT_KEY);
    localStorage.removeItem("isTrialExpired");
  } catch {}
}

export function isOfflineSessionWithinWindow(session: OfflineSessionSnapshot | null): boolean {
  if (!session) return false;
  const maxAgeMs = MAX_OFFLINE_DAYS * 24 * 60 * 60 * 1000;
  return Date.now() - (session.lastOnlineAt || session.cachedAt) <= maxAgeMs;
}

export function isOfflineSubscriptionExpired(session: OfflineSessionSnapshot | null): boolean {
  if (!session) return false;
  const now = Date.now();
  if (session.hasActiveSub) {
    if (!session.subscriptionEndsAt) return false;
    return new Date(session.subscriptionEndsAt).getTime() < now;
  }
  if (session.trialEndsAt) {
    return new Date(session.trialEndsAt).getTime() < now;
  }
  return false;
}

export function getDaysSinceLastOnline(session: OfflineSessionSnapshot | null): number {
  if (!session?.lastOnlineAt) return 0;
  return Math.max(0, Math.floor((Date.now() - session.lastOnlineAt) / (1000 * 60 * 60 * 24)));
}

export function getLastSyncDate(): Date | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(LAST_SYNC_AT_KEY);
  if (!raw) return null;
  const ts = Number(raw);
  return isNaN(ts) ? null : new Date(ts);
}

export function markSyncSuccessTimestamp() {
  if (typeof window === "undefined") return;
  const now = Date.now();
  localStorage.setItem(LAST_SYNC_AT_KEY, String(now));
  const current = getOfflineSession();
  if (current) {
    current.lastOnlineAt = now;
    localStorage.setItem(OFFLINE_SESSION_KEY, JSON.stringify(current));
  }
}

/**
 * Demande au navigateur de protéger IndexedDB et le cache PWA contre toute suppression automatique.
 */
export async function requestPersistentStorage(): Promise<{
  persisted: boolean;
  usageMB?: number;
  quotaMB?: number;
}> {
  if (typeof window === "undefined" || !navigator.storage) {
    return { persisted: false };
  }
  try {
    let persisted = false;
    if (navigator.storage.persisted) {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && navigator.storage.persist) {
      persisted = await navigator.storage.persist();
    }
    let usageMB: number | undefined;
    let quotaMB: number | undefined;
    if (navigator.storage.estimate) {
      const est = await navigator.storage.estimate();
      if (est.usage !== undefined) usageMB = Math.round((est.usage / (1024 * 1024)) * 10) / 10;
      if (est.quota !== undefined) quotaMB = Math.round(est.quota / (1024 * 1024));
    }
    return { persisted, usageMB, quotaMB };
  } catch {
    return { persisted: false };
  }
}

const DASHBOARD_ROUTES_TO_CACHE = [
  "/dashboard",
  "/dashboard/pos",
  "/dashboard/sales",
  "/dashboard/reports",
  "/dashboard/products",
  "/dashboard/movements",
  "/dashboard/alerts",
  "/dashboard/locations",
  "/dashboard/team",
  "/dashboard/settings",
];

/**
 * Précharge silencieusement toutes les pages de l'espace client dans le cache navigateur
 * pour garantir une navigation fluide même après 30+ jours hors ligne.
 */
export async function warmOfflineRoutesCache(): Promise<boolean> {
  if (typeof window === "undefined" || !navigator.onLine || !("caches" in window)) {
    return false;
  }
  try {
    const cache = await caches.open("sokoo-dashboard-pages-v1");
    await Promise.allSettled(
      DASHBOARD_ROUTES_TO_CACHE.map(async (route) => {
        try {
          const res = await fetch(route, { credentials: "same-origin", redirect: "follow" });
          if (res.ok && !res.redirected && new URL(res.url).pathname.startsWith("/dashboard")) {
            await cache.put(route, res.clone());
          }
        } catch {}
      })
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Date locale au format YYYY-MM-DD (évite le décalage UTC après 23h en Afrique Centrale / Ouest).
 */
export function getLocalDateKey(input: Date | string | number = new Date()): string {
  const d = input instanceof Date ? input : new Date(input);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
