import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { chariow } from "@/lib/chariow";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlanPricing, getPlanAmount } from "@/lib/admin/auth";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature =
      request.headers.get("x-chariow-signature") ||
      request.headers.get("chariow-signature") ||
      "";

    const hasRealWebhookSecret = Boolean(
      process.env.CHARIOW_WEBHOOK_SECRET &&
        process.env.CHARIOW_WEBHOOK_SECRET !== "chariow_wh_secret_placeholder"
    );

    const event = JSON.parse(rawBody);
    const eventType = (event.type || event.event || "").toLowerCase();
    const data = event.data || event.payload || event;

    if (hasRealWebhookSecret) {
      const isValid = chariow.verifyWebhookSignature(rawBody, signature);
      if (!isValid) {
        console.error("[Webhook Chariow] Signature invalide");
        return NextResponse.json({ error: "Signature webhook invalide" }, { status: 401 });
      }
    } else if (process.env.NODE_ENV === "production") {
      // Fallback sécurisé : vérifier la transaction directement auprès de l'API Chariow
      const refToCheck = data.id || data.sale?.id || data.purchase?.id || event.id;
      const verified = refToCheck ? await chariow.verifyTransaction(String(refToCheck)) : { paid: false };
      if (!verified.paid) {
        console.error("[Webhook Chariow] Transaction non vérifiée auprès de l'API Chariow et secret webhook non configuré.");
        return NextResponse.json({ error: "Webhook non vérifié" }, { status: 401 });
      }
    }

    // Extract metadata from all known Chariow payload shapes (custom_metadata & metadata)
    const metadata = {
      ...(event.metadata || {}),
      ...(event.custom_metadata || {}),
      ...(data.metadata || {}),
      ...(data.custom_metadata || {}),
      ...(data.purchase?.custom_metadata || {}),
      ...(data.purchase?.metadata || {}),
      ...(data.sale?.custom_metadata || {}),
      ...(data.sale?.metadata || {}),
    };

    const subId: string | undefined = metadata.subscription_id;
    let orgId: string | undefined = metadata.organization_id;
    const productId: string | undefined =
      data.product_id || data.product?.id || data.sale?.product_id || data.purchase?.product_id;
    const referenceId: string | undefined =
      data.id || data.sale?.id || data.purchase?.id || event.id;
    const customerEmail: string | undefined =
      data.customer?.email || data.email || data.buyer?.email || event.customer?.email;

    const rawPlan =
      metadata.plan_id ||
      metadata.plan ||
      chariow.resolvePlanFromProductId(productId) ||
      "starter";
    const planId = String(rawPlan).toLowerCase();

    const supabase = createAdminClient();
    const pricing = await getPlanPricing(supabase);
    const computedAmount =
      Number(data.amount?.value ?? data.amount ?? metadata.expected_amount) ||
      getPlanAmount(planId, pricing);

    // Fallback: resolve organization_id from customer email if missing from metadata
    if (!orgId && !subId && customerEmail) {
      const { data: usersPage } = await supabase.auth.admin.listUsers();
      const matchedUser = usersPage?.users?.find(
        (u) => u.email?.toLowerCase() === customerEmail.toLowerCase()
      );
      if (matchedUser) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("organization_id")
          .eq("id", matchedUser.id)
          .maybeSingle();
        if (prof?.organization_id) orgId = prof.organization_id;
      }
    }

    const successEvents = [
      "payment.succeeded",
      "checkout.completed",
      "order.paid",
      "sale.completed",
      "successful.sale",
      "purchase.completed",
      "subscription.created",
      "subscription.renewed",
      "licence.activated",
    ];
    const cancelEvents = [
      "payment.failed",
      "sale.refunded",
      "order.refunded",
      "subscription.canceled",
      "subscription.cancelled",
      "subscription.expired",
    ];

    const rawStatus = (data.status || event.status || "").toLowerCase();
    const isSuccess =
      successEvents.includes(eventType) ||
      ["succeeded", "paid", "completed", "approved"].includes(rawStatus);
    const isCancel =
      cancelEvents.includes(eventType) ||
      ["canceled", "cancelled", "refunded", "failed", "expired"].includes(rawStatus);

    if (isSuccess) {
      const now = new Date();
      const endDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      let activatedOrgId = orgId;
      let activatedSubId = subId;

      if (subId) {
        const { data: updated, error: updateError } = await supabase
          .from("subscriptions")
          .update({
            status: "active",
            plan: planId,
            amount: computedAmount,
            payment_provider: "chariow",
            mobile_money_reference: referenceId || undefined,
            paid_at: now.toISOString(),
            current_period_end: endDate.toISOString(),
            updated_at: now.toISOString(),
          })
          .eq("id", subId)
          .select("id, organization_id")
          .maybeSingle();

        if (updateError) {
          console.error("[Webhook Chariow] Erreur update subscription par ID:", updateError);
        } else if (updated) {
          activatedOrgId = updated.organization_id;
          activatedSubId = updated.id;
        }
      }

      if (!activatedSubId && activatedOrgId) {
        // Check if there is a pending subscription for this org
        const { data: pendingSub } = await supabase
          .from("subscriptions")
          .select("id")
          .eq("organization_id", activatedOrgId)
          .in("status", ["pending", "trialing"])
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (pendingSub) {
          await supabase
            .from("subscriptions")
            .update({
              status: "active",
              plan: planId,
              amount: computedAmount,
              payment_provider: "chariow",
              mobile_money_reference: referenceId || undefined,
              paid_at: now.toISOString(),
              current_period_end: endDate.toISOString(),
              updated_at: now.toISOString(),
            })
            .eq("id", pendingSub.id);
          activatedSubId = pendingSub.id;
        } else {
          const { data: inserted } = await supabase
            .from("subscriptions")
            .insert({
              organization_id: activatedOrgId,
              plan: planId,
              status: "active",
              amount: computedAmount,
              payment_provider: "chariow",
              mobile_money_reference: referenceId || null,
              paid_at: now.toISOString(),
              current_period_end: endDate.toISOString(),
              updated_at: now.toISOString(),
            })
            .select("id")
            .single();
          activatedSubId = inserted?.id;
        }
      }

      // Clean up any other stale pending rows and supersede previous active plan (ex: Starter -> Business)
      if (activatedOrgId && activatedSubId) {
        await supabase
          .from("subscriptions")
          .update({ status: "canceled", updated_at: now.toISOString() })
          .eq("organization_id", activatedOrgId)
          .eq("status", "active")
          .neq("id", activatedSubId);

        await supabase
          .from("subscriptions")
          .delete()
          .eq("organization_id", activatedOrgId)
          .eq("status", "pending")
          .neq("id", activatedSubId);
      }

      revalidatePath("/admin", "layout");
      revalidatePath("/dashboard", "layout");
      return NextResponse.json({
        received: true,
        success: true,
        subscription_id: activatedSubId || null,
        organization_id: activatedOrgId || null,
      });
    }

    if (isCancel) {
      const targetStatus =
        eventType.includes("expired") || rawStatus === "expired" ? "past_due" : "canceled";
      if (subId) {
        await supabase
          .from("subscriptions")
          .update({ status: targetStatus, updated_at: new Date().toISOString() })
          .eq("id", subId);
      } else if (orgId) {
        await supabase
          .from("subscriptions")
          .update({ status: targetStatus, updated_at: new Date().toISOString() })
          .eq("organization_id", orgId)
          .eq("status", "active");
      }
      revalidatePath("/admin", "layout");
      revalidatePath("/dashboard", "layout");
    }

    return NextResponse.json({ received: true, success: true });
  } catch (error: any) {
    console.error("[Webhook Chariow] Erreur de traitement :", error);
    return NextResponse.json(
      { error: error.message || "Erreur interne webhook" },
      { status: 500 }
    );
  }
}
