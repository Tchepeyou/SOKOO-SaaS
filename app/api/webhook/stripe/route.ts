import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlanPricing, getPlanAmount } from "@/lib/admin/auth";

export async function POST(req: Request) {
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeSecret || !endpointSecret) {
    return NextResponse.json(
      { error: "Stripe webhook non configuré" },
      { status: 503 }
    );
  }

  const stripe = new Stripe(stripeSecret, {
    apiVersion: "2024-04-10" as any,
  });

  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig) {
    return NextResponse.json({ error: "Signature manquante" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, endpointSecret);
  } catch (err: any) {
    console.error(`[Webhook Stripe] Erreur de signature: ${err.message}`);
    return NextResponse.json({ error: `Webhook Error: ${err.message}` }, { status: 400 });
  }

  const supabaseAdmin = createAdminClient();
  const pricing = await getPlanPricing(supabaseAdmin);

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const orgId = session.client_reference_id || session.metadata?.organization_id;
        const plan = (session.metadata?.plan || session.metadata?.plan_id || "business").toLowerCase();
        const amount = session.amount_total ?? getPlanAmount(plan, pricing);

        if (orgId) {
          const now = new Date();
          const endDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

          await supabaseAdmin
            .from("subscriptions")
            .update({ status: "canceled", updated_at: now.toISOString() })
            .eq("organization_id", orgId)
            .eq("status", "active");

          await supabaseAdmin
            .from("subscriptions")
            .delete()
            .eq("organization_id", orgId)
            .eq("status", "pending");

          await supabaseAdmin.from("subscriptions").insert({
            organization_id: orgId,
            plan,
            status: "active",
            amount,
            payment_provider: "stripe",
            mobile_money_reference: session.id,
            paid_at: now.toISOString(),
            current_period_end: endDate.toISOString(),
            updated_at: now.toISOString(),
          });

          revalidatePath("/admin", "layout");
          revalidatePath("/dashboard", "layout");
        }
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const orgId = subscription.metadata?.organization_id;
        if (orgId) {
          await supabaseAdmin
            .from("subscriptions")
            .update({ status: "canceled", updated_at: new Date().toISOString() })
            .eq("organization_id", orgId)
            .eq("status", "active");

          revalidatePath("/admin", "layout");
          revalidatePath("/dashboard", "layout");
        }
        break;
      }
    }

    return NextResponse.json({ received: true });
  } catch (error: any) {
    console.error("[Webhook Stripe] Processing error:", error);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
