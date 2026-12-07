import { createAdminClient } from "@/lib/supabase/admin";
import { getPlanPricing } from "@/lib/admin/auth";
import SubscriptionsClient from "./SubscriptionsClient";

export const metadata = {
  title: "Abonnements | Sokoo Admin",
};

export default async function AdminSubscriptionsPage() {
  const supabase = createAdminClient();
  const pricing = await getPlanPricing(supabase);

  const [subsRes, orgsRes] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(
        `
        id,
        organization_id,
        plan,
        status,
        amount,
        payment_provider,
        mobile_money_reference,
        paid_at,
        created_at,
        current_period_end,
        organizations (
          id,
          name
        )
      `
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("organizations")
      .select("id, name")
      .order("name", { ascending: true }),
  ]);

  return (
    <SubscriptionsClient
      initialSubscriptions={subsRes.data || []}
      organizations={orgsRes.data || []}
      pricing={pricing}
    />
  );
}
