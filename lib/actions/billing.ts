"use server";

import { chariow } from "@/lib/chariow";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlanPricing, getPlanAmount } from "@/lib/admin/auth";
import { revalidatePath } from "next/cache";

const PLAN_META: Record<string, { name: string; currency: string }> = {
  starter: { name: "Starter", currency: "XOF" },
  business: { name: "Business", currency: "XOF" },
  enterprise: { name: "Enterprise", currency: "XOF" },
};

export async function createSubscriptionPayment(planId: string) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Non autorisé" };
    }

    const normalizedPlan = planId?.toLowerCase();
    const planMeta = PLAN_META[normalizedPlan];
    if (!planMeta) return { error: "Plan invalide" };

    const adminClient = createAdminClient();
    const pricing = await getPlanPricing(adminClient);
    const amount = getPlanAmount(normalizedPlan, pricing);

    const { data: profile } = await adminClient
      .from("profiles")
      .select("organization_id, full_name, phone")
      .eq("id", user.id)
      .single();

    if (!profile?.organization_id) {
      return { error: "Organisation non trouvée" };
    }

    // Remove previous abandoned pending checkouts for this org so admin table stays clean
    await adminClient
      .from("subscriptions")
      .delete()
      .eq("organization_id", profile.organization_id)
      .eq("status", "pending");

    const { data: sub, error: subError } = await adminClient
      .from("subscriptions")
      .insert({
        organization_id: profile.organization_id,
        plan: normalizedPlan,
        status: "pending",
        amount,
        payment_provider: "chariow",
        current_period_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id")
      .single();

    if (subError || !sub) {
      console.error("Erreur création abonnement en attente:", subError);
      return { error: "Impossible d'initialiser l'abonnement." };
    }

    let appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL;
    if (!appUrl && process.env.VERCEL_URL) {
      appUrl = `https://${process.env.VERCEL_URL}`;
    }
    appUrl = appUrl || "http://localhost:3000";

    const checkoutResult = await chariow.createCheckout({
      plan_id: normalizedPlan,
      name: `Abonnement Sokoo - Plan ${planMeta.name}`,
      description: `Mise à niveau SOKOO SaaS (${planMeta.name})`,
      amount,
      currency: planMeta.currency,
      customer: {
        email: user.email || `user_${user.id}@sokoo.app`,
        name: profile.full_name || "Client Sokoo",
        ...(profile.phone
          ? {
              phone: profile.phone.replace(/[^0-9+]/g, ""),
              country_code:
                profile.phone.startsWith("6") ||
                profile.phone.startsWith("237") ||
                profile.phone.startsWith("+237")
                  ? "CM"
                  : "BJ",
            }
          : {}),
      },
      success_url: `${appUrl}/dashboard/settings?checkout=chariow_success&sub_id=${sub.id}`,
      cancel_url: `${appUrl}/dashboard/settings?tab=Abonnement`,
      metadata: {
        subscription_id: sub.id,
        organization_id: profile.organization_id,
        user_id: user.id,
        plan_id: normalizedPlan,
      },
    });

    if (checkoutResult.error) {
      // Clean up failed pending row
      await adminClient.from("subscriptions").delete().eq("id", sub.id);
      return { error: checkoutResult.error };
    }

    if (checkoutResult.id) {
      await adminClient
        .from("subscriptions")
        .update({ mobile_money_reference: checkoutResult.id })
        .eq("id", sub.id);
    }

    return { url: checkoutResult.url };
  } catch (error: any) {
    console.error("Erreur création paiement Chariow:", error);
    return { error: error.message || "Erreur lors de la création du paiement" };
  }
}

/**
 * Vérifie côté serveur si un abonnement en attente a bien été confirmé par Chariow
 * (utile au retour de la page de paiement si le webhook n'est pas encore arrivé).
 */
export async function verifyChariowSubscriptionReturn(subId: string) {
  try {
    if (!subId) return { active: false };
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { active: false, error: "Non autorisé" };

    const adminClient = createAdminClient();
    const { data: profile } = await adminClient
      .from("profiles")
      .select("organization_id")
      .eq("id", user.id)
      .single();

    if (!profile?.organization_id) return { active: false };

    const { data: sub } = await adminClient
      .from("subscriptions")
      .select("*")
      .eq("id", subId)
      .eq("organization_id", profile.organization_id)
      .single();

    if (!sub) return { active: false };
    if (sub.status === "active") return { active: true, subscription: sub };

    // Verify with Chariow API if we have a reference ID
    if (sub.mobile_money_reference) {
      const verification = await chariow.verifyTransaction(sub.mobile_money_reference);
      if (verification.paid) {
        const now = new Date();
        const endDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const pricing = await getPlanPricing(adminClient);
        const amount = sub.amount || getPlanAmount(sub.plan, pricing);

        // Remplacer tout ancien abonnement actif lors d'un changement de forfait (ex: Starter -> Business)
        await adminClient
          .from("subscriptions")
          .update({ status: "canceled", updated_at: now.toISOString() })
          .eq("organization_id", profile.organization_id)
          .eq("status", "active")
          .neq("id", sub.id);

        await adminClient
          .from("subscriptions")
          .update({
            status: "active",
            amount,
            paid_at: now.toISOString(),
            current_period_end: endDate.toISOString(),
            updated_at: now.toISOString(),
          })
          .eq("id", sub.id);

        // Supersede any other older pending rows for this org
        await adminClient
          .from("subscriptions")
          .delete()
          .eq("organization_id", profile.organization_id)
          .eq("status", "pending")
          .neq("id", sub.id);

        revalidatePath("/admin", "layout");
        revalidatePath("/dashboard", "layout");
        return { active: true };
      }
    }

    return { active: false, pending: true };
  } catch (error: any) {
    console.error("Erreur vérification retour paiement:", error);
    return { active: false, error: error.message };
  }
}
