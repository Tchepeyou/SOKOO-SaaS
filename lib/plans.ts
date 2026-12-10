import type { OfflineSessionSnapshot } from "./offline";

export type EffectivePlan = "trial" | "starter" | "business" | "enterprise" | "expired";

export interface PlanEntitlements {
  plan: EffectivePlan;
  label: string;
  isPaid: boolean;
  isTrial: boolean;
  isExpired: boolean;
  maxLocations: number; // 1 for starter, Infinity for trial/business/enterprise
  maxUsers: number;     // 1 for starter, Infinity for trial/business/enterprise
  unlimitedProducts: boolean;
  stockAlerts: boolean;
  canUseMultiLocations: boolean;
  canUseMultiUsers: boolean;
  canUseRemoteSupervision: boolean;
  canUseAdvancedReports: boolean;
}

export const PLAN_ENTITLEMENTS_MAP: Record<EffectivePlan, PlanEntitlements> = {
  trial: {
    plan: "trial",
    label: "Essai Gratuit (14j)",
    isPaid: false,
    isTrial: true,
    isExpired: false,
    maxLocations: Infinity,
    maxUsers: Infinity,
    unlimitedProducts: true,
    stockAlerts: true,
    canUseMultiLocations: true,
    canUseMultiUsers: true,
    canUseRemoteSupervision: true,
    canUseAdvancedReports: true,
  },
  starter: {
    plan: "starter",
    label: "Starter",
    isPaid: true,
    isTrial: false,
    isExpired: false,
    maxLocations: 1,
    maxUsers: 1,
    unlimitedProducts: true,
    stockAlerts: true,
    canUseMultiLocations: false,
    canUseMultiUsers: false,
    canUseRemoteSupervision: false,
    canUseAdvancedReports: false,
  },
  business: {
    plan: "business",
    label: "Business",
    isPaid: true,
    isTrial: false,
    isExpired: false,
    maxLocations: Infinity,
    maxUsers: Infinity,
    unlimitedProducts: true,
    stockAlerts: true,
    canUseMultiLocations: true,
    canUseMultiUsers: true,
    canUseRemoteSupervision: true,
    canUseAdvancedReports: true,
  },
  enterprise: {
    plan: "enterprise",
    label: "Enterprise",
    isPaid: true,
    isTrial: false,
    isExpired: false,
    maxLocations: Infinity,
    maxUsers: Infinity,
    unlimitedProducts: true,
    stockAlerts: true,
    canUseMultiLocations: true,
    canUseMultiUsers: true,
    canUseRemoteSupervision: true,
    canUseAdvancedReports: true,
  },
  expired: {
    plan: "expired",
    label: "Expiré",
    isPaid: false,
    isTrial: false,
    isExpired: true,
    maxLocations: 0,
    maxUsers: 0,
    unlimitedProducts: false,
    stockAlerts: false,
    canUseMultiLocations: false,
    canUseMultiUsers: false,
    canUseRemoteSupervision: false,
    canUseAdvancedReports: false,
  },
};

export function normalizePaidPlanKey(raw?: string | null): "starter" | "business" | "enterprise" {
  const key = (raw || "").trim().toLowerCase();
  if (key === "enterprise") return "enterprise";
  if (key === "business" || key === "premium" || key === "pro") return "business";
  return "starter";
}

/**
 * Calcule le plan effectif à partir des données d'organisation et de ses abonnements.
 * Priorité :
 * 1) Abonnement payé actif et non expiré (le plus récent) -> starter / business / enterprise
 * 2) Période d'essai gratuite toujours en cours -> trial (accès complet)
 * 3) Sinon -> expired
 */
export function resolvePlanFromOrgData(
  orgCreatedAt?: string | null,
  subscriptions?: Array<{
    plan?: string | null;
    status?: string | null;
    current_period_end?: string | null;
    created_at?: string | null;
  }> | null,
  trialDays: number = 14
): {
  entitlements: PlanEntitlements;
  activeSub: any | null;
  trialEndsAt: string | null;
  daysRemaining: number;
} {
  const nowMs = Date.now();
  const sorted = [...(subscriptions || [])].sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  const activeSub =
    sorted.find(
      (s) =>
        s.status === "active" &&
        (!s.current_period_end || new Date(s.current_period_end).getTime() > nowMs)
    ) || null;

  const trialEndsAt = orgCreatedAt
    ? new Date(new Date(orgCreatedAt).getTime() + trialDays * 24 * 60 * 60 * 1000).toISOString()
    : null;

  if (activeSub) {
    const planKey = normalizePaidPlanKey(activeSub.plan);
    const endMs = activeSub.current_period_end
      ? new Date(activeSub.current_period_end).getTime()
      : nowMs + 30 * 24 * 60 * 60 * 1000;
    const daysRemaining = Math.max(0, Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24)));
    return {
      entitlements: PLAN_ENTITLEMENTS_MAP[planKey],
      activeSub,
      trialEndsAt,
      daysRemaining,
    };
  }

  if (trialEndsAt) {
    const trialEndMs = new Date(trialEndsAt).getTime();
    if (trialEndMs > nowMs) {
      const daysRemaining = Math.max(0, Math.ceil((trialEndMs - nowMs) / (1000 * 60 * 60 * 24)));
      return {
        entitlements: PLAN_ENTITLEMENTS_MAP.trial,
        activeSub: null,
        trialEndsAt,
        daysRemaining,
      };
    }
    return {
      entitlements: PLAN_ENTITLEMENTS_MAP.expired,
      activeSub: null,
      trialEndsAt,
      daysRemaining: 0,
    };
  }

  // Fallback sûr pour un compte tout juste créé sans date chargée
  return {
    entitlements: PLAN_ENTITLEMENTS_MAP.trial,
    activeSub: null,
    trialEndsAt: null,
    daysRemaining: trialDays,
  };
}

/**
 * Calcule le plan effectif côté client (fonctionne 100% hors ligne depuis OfflineSessionSnapshot).
 */
export function resolvePlanFromOfflineSession(
  session: OfflineSessionSnapshot | null
): PlanEntitlements {
  if (!session) return PLAN_ENTITLEMENTS_MAP.trial;
  const nowMs = Date.now();

  if (session.hasActiveSub) {
    const isSubExpired =
      session.subscriptionEndsAt && new Date(session.subscriptionEndsAt).getTime() <= nowMs;
    if (!isSubExpired) {
      const planKey = normalizePaidPlanKey(session.activePlan);
      return PLAN_ENTITLEMENTS_MAP[planKey];
    }
    return PLAN_ENTITLEMENTS_MAP.expired;
  }

  if (session.trialEndsAt) {
    if (new Date(session.trialEndsAt).getTime() > nowMs) {
      return PLAN_ENTITLEMENTS_MAP.trial;
    }
    return PLAN_ENTITLEMENTS_MAP.expired;
  }

  return PLAN_ENTITLEMENTS_MAP.trial;
}
