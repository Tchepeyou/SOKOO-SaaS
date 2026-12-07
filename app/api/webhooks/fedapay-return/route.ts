import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { FedaPay, Transaction } from "fedapay";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPlanPricing, getPlanAmount } from "@/lib/admin/auth";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const sub_id = searchParams.get("sub_id");

  if (!id || !sub_id) {
    return NextResponse.redirect(
      new URL("/dashboard/settings?tab=Abonnement&error=invalid_return", request.url)
    );
  }

  try {
    if (!process.env.FEDAPAY_SECRET_KEY) {
      return NextResponse.redirect(
        new URL("/dashboard/settings?tab=Abonnement&error=provider_not_configured", request.url)
      );
    }

    FedaPay.setApiKey(process.env.FEDAPAY_SECRET_KEY);
    FedaPay.setEnvironment(process.env.FEDAPAY_ENV === "live" ? "live" : "sandbox");

    const transaction = await Transaction.retrieve(id);

    if (transaction.status === "approved") {
      const supabase = createAdminClient();
      const pricing = await getPlanPricing(supabase);
      const now = new Date();
      const endDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      const { data: existingSub } = await supabase
        .from("subscriptions")
        .select("plan, amount, organization_id")
        .eq("id", sub_id)
        .maybeSingle();

      const amount =
        Number((transaction as any).amount) ||
        existingSub?.amount ||
        getPlanAmount(existingSub?.plan, pricing);

      await supabase
        .from("subscriptions")
        .update({
          status: "active",
          amount,
          payment_provider: "fedapay",
          mobile_money_reference: transaction.id.toString(),
          paid_at: now.toISOString(),
          current_period_end: endDate.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("id", sub_id);

      if (existingSub?.organization_id) {
        await supabase
          .from("subscriptions")
          .delete()
          .eq("organization_id", existingSub.organization_id)
          .eq("status", "pending")
          .neq("id", sub_id);
      }

      revalidatePath("/admin", "layout");
      revalidatePath("/dashboard", "layout");

      return NextResponse.redirect(
        new URL("/dashboard/settings?tab=Abonnement&success=payment_approved", request.url)
      );
    }

    return NextResponse.redirect(
      new URL("/dashboard/settings?tab=Abonnement&error=payment_failed", request.url)
    );
  } catch (error) {
    console.error("Erreur de vérification FedaPay:", error);
    return NextResponse.redirect(
      new URL("/dashboard/settings?tab=Abonnement&error=verification_failed", request.url)
    );
  }
}
