import { createAdminClient } from "./supabase/admin";
import { getPlanPricing } from "./admin/auth";
import { resolvePlanFromOrgData, type PlanEntitlements } from "./plans";

export async function getOrganizationEntitlements(
  organizationId: string
): Promise<{ entitlements: PlanEntitlements; daysRemaining: number } | null> {
  const supabase = createAdminClient();
  const [pricing, orgRes] = await Promise.all([
    getPlanPricing(supabase),
    supabase
      .from("organizations")
      .select(
        `
        created_at,
        subscriptions (
          plan,
          status,
          current_period_end,
          created_at
        )
      `
      )
      .eq("id", organizationId)
      .single(),
  ]);

  if (!orgRes.data) return null;

  const resolved = resolvePlanFromOrgData(
    orgRes.data.created_at,
    orgRes.data.subscriptions,
    pricing.trialDays
  );

  return {
    entitlements: resolved.entitlements,
    daysRemaining: resolved.daysRemaining,
  };
}

export async function checkPlanLimits(
  organizationId: string,
  resource: "locations" | "users" | "reports" | "remote_supervision",
  newItemsCount: number = 1
): Promise<{ allowed: boolean; plan?: string; message?: string }> {
  const supabase = createAdminClient();
  const state = await getOrganizationEntitlements(organizationId);

  if (!state) {
    return { allowed: false, message: "Organisation introuvable." };
  }

  const { entitlements } = state;

  if (entitlements.isExpired) {
    return {
      allowed: false,
      plan: entitlements.plan,
      message:
        "Votre période d'essai ou abonnement a expiré. Veuillez souscrire à un forfait dans Paramètres > Abonnement.",
    };
  }

  if (resource === "reports") {
    if (!entitlements.canUseAdvancedReports) {
      return {
        allowed: false,
        plan: entitlements.plan,
        message:
          "Les rapports avancés et exports PDF/CSV sont réservés au forfait Business (15 000 FCFA/mois).",
      };
    }
    return { allowed: true, plan: entitlements.plan };
  }

  if (resource === "remote_supervision") {
    if (!entitlements.canUseRemoteSupervision) {
      return {
        allowed: false,
        plan: entitlements.plan,
        message:
          "La supervision à distance multi-boutiques est réservée au forfait Business (15 000 FCFA/mois).",
      };
    }
    return { allowed: true, plan: entitlements.plan };
  }

  if (resource === "locations") {
    if (Number.isFinite(entitlements.maxLocations) && newItemsCount > 0) {
      const { count } = await supabase
        .from("locations")
        .select("*", { count: "exact", head: true })
        .eq("organization_id", organizationId);

      if (count !== null && count + newItemsCount > entitlements.maxLocations) {
        return {
          allowed: false,
          plan: entitlements.plan,
          message:
            "Votre forfait Starter (5 000 FCFA/mois) est limité à 1 seul point de vente. Passez au forfait Business pour gérer plusieurs boutiques.",
        };
      }
    }
    return { allowed: true, plan: entitlements.plan };
  }

  if (resource === "users") {
    if (Number.isFinite(entitlements.maxUsers) && newItemsCount > 0) {
      const [{ count: memberCount }, { count: pendingInvitesCount }] = await Promise.all([
        supabase
          .from("profiles")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", organizationId),
        supabase
          .from("invites")
          .select("*", { count: "exact", head: true })
          .eq("organization_id", organizationId)
          .is("accepted_at", null),
      ]);

      const totalUsers = (memberCount || 0) + (pendingInvitesCount || 0);
      if (totalUsers + newItemsCount > entitlements.maxUsers) {
        return {
          allowed: false,
          plan: entitlements.plan,
          message:
            "Votre forfait Starter (5 000 FCFA/mois) est limité à 1 seul utilisateur (le propriétaire). Passez au forfait Business pour ajouter des vendeurs et superviseurs.",
        };
      }
    }
    return { allowed: true, plan: entitlements.plan };
  }

  return { allowed: true, plan: entitlements.plan };
}
