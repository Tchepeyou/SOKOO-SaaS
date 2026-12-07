import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface PlanPricing {
  starter: number;
  business: number;
  enterprise: number;
  trialDays: number;
}

export const DEFAULT_PLAN_PRICING: PlanPricing = {
  starter: 5000,
  business: 15000,
  enterprise: 50000,
  trialDays: 14,
};

export async function requirePlatformAdmin() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Non autorisé : session absente.");
  }

  const adminClient = createAdminClient();
  const { data: adminRow } = await adminClient
    .from("platform_admins")
    .select("id, email, created_at")
    .eq("id", user.id)
    .single();

  if (!adminRow) {
    throw new Error("Accès refusé : privilèges Super Admin requis.");
  }

  return { user, adminRow, adminClient };
}

export async function isPlatformAdminUser(userId: string): Promise<boolean> {
  const adminClient = createAdminClient();
  const { data } = await adminClient
    .from("platform_admins")
    .select("id")
    .eq("id", userId)
    .maybeSingle();
  return !!data;
}

export async function getPlanPricing(adminClient = createAdminClient()): Promise<PlanPricing> {
  try {
    const { data } = await adminClient
      .from("admin_settings")
      .select("starter_price, business_price, enterprise_price, trial_days")
      .eq("id", 1)
      .maybeSingle();

    if (data) {
      return {
        starter: data.starter_price ?? DEFAULT_PLAN_PRICING.starter,
        business: data.business_price ?? DEFAULT_PLAN_PRICING.business,
        enterprise: data.enterprise_price ?? DEFAULT_PLAN_PRICING.enterprise,
        trialDays: data.trial_days ?? DEFAULT_PLAN_PRICING.trialDays,
      };
    }
  } catch (e) {
    console.warn("Could not load pricing from admin_settings, using defaults", e);
  }
  return DEFAULT_PLAN_PRICING;
}

export function getPlanAmount(plan: string | null | undefined, pricing: PlanPricing = DEFAULT_PLAN_PRICING): number {
  const key = (plan || "").toLowerCase();
  if (key === "starter") return pricing.starter;
  if (key === "business") return pricing.business;
  if (key === "enterprise") return pricing.enterprise;
  return 0;
}

export function getEffectiveSubscription(subscriptions: any[] | null | undefined) {
  if (!subscriptions || subscriptions.length === 0) return null;
  const now = Date.now();

  // Sort newest first
  const sorted = [...subscriptions].sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );

  // Prefer active & non-expired subscription
  const active = sorted.find(
    (s) => s.status === "active" && (!s.current_period_end || new Date(s.current_period_end).getTime() > now)
  );
  if (active) return active;

  // Otherwise any active subscription
  const anyActive = sorted.find((s) => s.status === "active");
  if (anyActive) return anyActive;

  // Otherwise latest non-pending subscription
  const nonPending = sorted.find((s) => s.status !== "pending");
  return nonPending || sorted[0];
}
