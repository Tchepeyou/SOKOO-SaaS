"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/admin/auth";

export async function deleteClient(userId: string, orgId?: string) {
  const { user, adminClient: supabase } = await requirePlatformAdmin();

  if (userId === user.id) {
    return { success: false, error: "Vous ne pouvez pas supprimer votre propre compte administrateur." };
  }

  // Prevent deleting another platform admin
  const { data: targetAdmin } = await supabase
    .from("platform_admins")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (targetAdmin) {
    return {
      success: false,
      error: "Impossible de supprimer un Super Administrateur depuis la liste clients. Retirez d'abord ses privilèges dans Paramètres.",
    };
  }

  if (orgId) {
    // Delete all dependent resources cleanly
    const { data: tickets } = await supabase
      .from("support_tickets")
      .select("id")
      .eq("organization_id", orgId);

    if (tickets && tickets.length > 0) {
      const ticketIds = tickets.map((t: any) => t.id);
      await supabase.from("ticket_messages").delete().in("ticket_id", ticketIds);
      await supabase.from("support_tickets").delete().eq("organization_id", orgId);
    }

    await supabase.from("alerts").delete().eq("organization_id", orgId);
    await supabase.from("invites").delete().eq("organization_id", orgId);
    await supabase.from("stock_movements").delete().eq("organization_id", orgId);
    await supabase.from("sales").delete().eq("organization_id", orgId);
    await supabase.from("products").delete().eq("organization_id", orgId);
    await supabase.from("subscriptions").delete().eq("organization_id", orgId);

    // Fetch non-admin users belonging to this org
    const { data: orgProfiles } = await supabase
      .from("profiles")
      .select("id")
      .eq("organization_id", orgId);

    await supabase.from("profiles").delete().eq("organization_id", orgId);
    await supabase.from("locations").delete().eq("organization_id", orgId);

    const { error: orgError } = await supabase.from("organizations").delete().eq("id", orgId);
    if (orgError) {
      console.error("Error deleting organization:", orgError);
      return { success: false, error: orgError.message };
    }

    if (orgProfiles) {
      for (const p of orgProfiles) {
        if (p.id === user.id) continue;
        const { data: isAdm } = await supabase
          .from("platform_admins")
          .select("id")
          .eq("id", p.id)
          .maybeSingle();
        if (!isAdm) {
          await supabase.auth.admin.deleteUser(p.id);
        }
      }
    }

    revalidatePath("/admin", "layout");
    return { success: true };
  }

  await supabase.from("profiles").delete().eq("id", userId);
  const { error } = await supabase.auth.admin.deleteUser(userId);
  if (error) {
    console.error("Error deleting user:", error);
    return { success: false, error: error.message };
  }

  revalidatePath("/admin", "layout");
  return { success: true };
}

export async function toggleClientStatus(userId: string, currentStatus: string) {
  const { user, adminClient: supabase } = await requirePlatformAdmin();

  if (userId === user.id) {
    return { success: false, error: "Vous ne pouvez pas bloquer votre propre compte." };
  }

  const newRole = currentStatus === "blocked" ? "owner" : "blocked";

  const { error } = await supabase
    .from("profiles")
    .update({ role: newRole })
    .eq("id", userId);

  if (error) {
    console.error("Error toggling user status:", error);
    return { success: false, error: error.message };
  }

  revalidatePath("/admin", "layout");
  return { success: true, newRole };
}
