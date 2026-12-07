"use server";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePlatformAdmin } from "@/lib/admin/auth";
import { revalidatePath } from "next/cache";

export async function createTicket(formData: FormData) {
  const subject = formData.get("subject") as string;
  const message = formData.get("message") as string;
  const location_id = formData.get("location_id") as string;

  if (!subject || !message) {
    return { error: "Sujet et message requis." };
  }

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Non autorisé." };
  }

  const adminClient = createAdminClient();

  try {
    const { data: profile } = await adminClient
      .from("profiles")
      .select("organization_id")
      .eq("id", user.id)
      .single();

    if (!profile?.organization_id) {
      return { error: "Profil ou organisation introuvable." };
    }

    const ticketData: any = {
      organization_id: profile.organization_id,
      created_by: user.id,
      subject,
      status: "Nouveau",
    };
    if (location_id) {
      ticketData.location_id = location_id;
    }

    const { data: ticket, error: ticketError } = await adminClient
      .from("support_tickets")
      .insert(ticketData)
      .select()
      .single();

    if (ticketError) throw ticketError;

    const { error: msgError } = await adminClient
      .from("ticket_messages")
      .insert({
        ticket_id: ticket.id,
        sender_id: user.id,
        message,
        is_admin: false,
      });

    if (msgError) throw msgError;

    revalidatePath("/dashboard/settings");
    revalidatePath("/admin/support");
    revalidatePath("/admin", "layout");

    return { success: true, ticketId: ticket.id };
  } catch (error: any) {
    console.error("Erreur createTicket:", error);
    return { error: "Une erreur est survenue lors de la création du ticket." };
  }
}

export async function replyToTicket(formData: FormData) {
  const ticketId = formData.get("ticketId") as string;
  const message = formData.get("message") as string;
  const isAdmin = formData.get("isAdmin") === "true";

  if (!ticketId || !message?.trim()) {
    return { error: "Ticket ID et message requis." };
  }

  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Non autorisé." };
  }

  let adminClient;
  if (isAdmin) {
    try {
      const check = await requirePlatformAdmin();
      adminClient = check.adminClient;
    } catch {
      return { error: "Accès refusé : privilèges Super Admin requis." };
    }
  } else {
    adminClient = createAdminClient();
  }

  try {
    if (!isAdmin) {
      const { data: ticket } = await adminClient
        .from("support_tickets")
        .select("organization_id")
        .eq("id", ticketId)
        .single();

      const { data: profile } = await adminClient
        .from("profiles")
        .select("organization_id")
        .eq("id", user.id)
        .single();

      if (ticket?.organization_id !== profile?.organization_id) {
        return { error: "Accès refusé au ticket." };
      }
    }

    const { error: msgError } = await adminClient
      .from("ticket_messages")
      .insert({
        ticket_id: ticketId,
        sender_id: isAdmin ? null : user.id,
        message: message.trim(),
        is_admin: isAdmin,
      });

    if (msgError) throw msgError;

    if (isAdmin) {
      await adminClient
        .from("support_tickets")
        .update({ status: "En cours", updated_at: new Date().toISOString() })
        .eq("id", ticketId)
        .eq("status", "Nouveau");
    } else {
      await adminClient
        .from("support_tickets")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", ticketId);
    }

    revalidatePath("/dashboard/settings");
    revalidatePath("/admin/support");
    revalidatePath("/admin", "layout");

    return { success: true };
  } catch (error: any) {
    console.error("Erreur replyToTicket:", error);
    return { error: "Une erreur est survenue lors de l'envoi du message." };
  }
}

export async function updateTicketStatus(formData: FormData) {
  const ticketId = formData.get("ticketId") as string;
  const status = formData.get("status") as string;

  if (!ticketId || !status) {
    return { error: "Données manquantes." };
  }

  try {
    const { adminClient } = await requirePlatformAdmin();
    const { error } = await adminClient
      .from("support_tickets")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", ticketId);

    if (error) throw error;

    revalidatePath("/admin/support");
    revalidatePath("/admin", "layout");
    return { success: true };
  } catch (error: any) {
    console.error("Erreur updateTicketStatus:", error);
    return { error: error.message || "Une erreur est survenue." };
  }
}

export async function fetchAdminTickets() {
  try {
    const { adminClient } = await requirePlatformAdmin();
    const { data, error } = await adminClient
      .from("support_tickets")
      .select(
        `
        *,
        organizations(name),
        locations(name)
      `
      )
      .order("updated_at", { ascending: false });

    if (error) throw error;
    return { success: true, tickets: data || [] };
  } catch (error: any) {
    console.error("Erreur fetchAdminTickets:", error);
    return { error: error.message || "Erreur lors de la récupération." };
  }
}

export async function fetchAdminMessages(ticketId: string) {
  try {
    const { adminClient } = await requirePlatformAdmin();
    const { data, error } = await adminClient
      .from("ticket_messages")
      .select("*")
      .eq("ticket_id", ticketId)
      .order("created_at", { ascending: true });

    if (error) throw error;
    return { success: true, messages: data || [] };
  } catch (error: any) {
    console.error("Erreur fetchAdminMessages:", error);
    return { error: error.message || "Erreur lors de la récupération." };
  }
}
