import { NextResponse } from "next/server";
import { chariow } from "@/lib/chariow";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlanPricing, getPlanAmount } from "@/lib/admin/auth";

const PLAN_META: Record<string, { name: string; currency: string }> = {
  starter: { name: "Starter", currency: "XOF" },
  business: { name: "Business", currency: "XOF" },
  enterprise: { name: "Enterprise", currency: "XOF" },
};

export async function POST(req: Request) {
  try {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
    }

    const adminClient = createAdminClient();
    const { data: profile } = await adminClient
      .from("profiles")
      .select("organization_id, full_name, phone")
      .eq("id", user.id)
      .single();

    if (!profile?.organization_id) {
      return NextResponse.json({ error: "Organisation introuvable" }, { status: 400 });
    }

    const body = await req.json();
    const planKey = (body?.plan || "starter").toLowerCase();
    const selectedPlan = PLAN_META[planKey] || PLAN_META.starter;
    const pricing = await getPlanPricing(adminClient);
    const amount = getPlanAmount(planKey, pricing);

    await adminClient
      .from("subscriptions")
      .delete()
      .eq("organization_id", profile.organization_id)
      .eq("status", "pending");

    const { data: sub, error: subErr } = await adminClient
      .from("subscriptions")
      .insert({
        organization_id: profile.organization_id,
        plan: planKey,
        status: "pending",
        amount,
        payment_provider: "chariow",
        current_period_end: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select("id")
      .single();

    if (subErr || !sub) {
      return NextResponse.json({ error: "Impossible de créer la session d'abonnement" }, { status: 500 });
    }

    let appUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL;
    if (!appUrl && process.env.VERCEL_URL) {
      appUrl = `https://${process.env.VERCEL_URL}`;
    }
    appUrl = appUrl || "http://localhost:3000";

    const checkoutResult = await chariow.createCheckout({
      plan_id: planKey,
      name: `Abonnement Sokoo - Plan ${selectedPlan.name}`,
      description: `Licence mensuelle SOKOO SaaS (${selectedPlan.name}) pour votre organisation.`,
      amount,
      currency: selectedPlan.currency,
      customer: {
        email: user.email || `user_${user.id}@sokoo.app`,
        name: profile.full_name || "Client Sokoo",
        phone: profile.phone || undefined,
      },
      success_url: `${appUrl}/dashboard/settings?checkout=chariow_success&sub_id=${sub.id}`,
      cancel_url: `${appUrl}/tarifs`,
      metadata: {
        organization_id: profile.organization_id,
        user_id: user.id,
        subscription_id: sub.id,
        plan_id: planKey,
        plan: planKey,
      },
    });

    if (checkoutResult.error) {
      await adminClient.from("subscriptions").delete().eq("id", sub.id);
      return NextResponse.json({ error: checkoutResult.error }, { status: 400 });
    }

    if (checkoutResult.id) {
      await adminClient
        .from("subscriptions")
        .update({ mobile_money_reference: checkoutResult.id })
        .eq("id", sub.id);
    }

    return NextResponse.json({ url: checkoutResult.url });
  } catch (error: any) {
    console.error("Erreur Checkout Chariow:", error);
    return NextResponse.json({ error: error.message || "Erreur interne" }, { status: 500 });
  }
}
