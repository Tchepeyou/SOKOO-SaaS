import { createAdminClient } from "@/lib/supabase/admin";
import { getEffectiveSubscription } from "@/lib/admin/auth";
import ClientTable from "./ClientTable";

export const metadata = {
  title: "Clients | Sokoo Admin",
};

export default async function AdminClientsPage({
  searchParams,
}: {
  searchParams?: { [key: string]: string | string[] | undefined };
}) {
  const supabase = createAdminClient();
  const initialQuery = typeof searchParams?.q === "string" ? searchParams.q : "";

  const [profilesRes, adminsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        `
        id,
        full_name,
        phone,
        role,
        created_at,
        organization_id,
        organizations (
          id,
          name,
          created_at,
          subscriptions (
            id,
            plan,
            status,
            current_period_end,
            created_at
          )
        )
      `
      )
      .order("created_at", { ascending: false }),
    supabase.from("platform_admins").select("id"),
  ]);

  const adminIds = new Set((adminsRes.data || []).map((a: any) => a.id));
  const now = Date.now();

  // Exclude pure Super Admins without an organization so the client list stays 100% real
  const clientProfiles = (profilesRes.data || [])
    .filter((p: any) => p.organization_id !== null || !adminIds.has(p.id))
    .map((p: any) => {
      const org = p.organizations;
      const effectiveSub = getEffectiveSubscription(org?.subscriptions);
      let subStatus = "trialing";
      let subPlan = "Essai";

      if (effectiveSub) {
        const endMs = effectiveSub.current_period_end
          ? new Date(effectiveSub.current_period_end).getTime()
          : null;
        if (effectiveSub.status === "active" && (!endMs || endMs > now)) {
          subStatus = "active";
          subPlan =
            (effectiveSub.plan || "starter").charAt(0).toUpperCase() +
            (effectiveSub.plan || "starter").slice(1);
        } else if (effectiveSub.status === "canceled") {
          subStatus = "canceled";
          subPlan = "Annulé";
        } else if (effectiveSub.status === "active" && endMs && endMs <= now) {
          subStatus = "past_due";
          subPlan = "Expiré";
        }
      }

      return {
        ...p,
        isPlatformAdmin: adminIds.has(p.id),
        subscriptionStatus: subStatus,
        subscriptionPlan: subPlan,
      };
    });

  return (
    <div className="animate-in fade-in duration-500">
      <ClientTable initialProfiles={clientProfiles} initialQuery={initialQuery} />
    </div>
  );
}
