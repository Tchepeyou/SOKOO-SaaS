"use server";

import crypto from "crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { checkPlanLimits } from "@/lib/limits";

const ALLOWED_INVITE_ROLES = new Set(["owner", "manager", "employee"]);

export async function createInvite(formData: FormData) {
  const phone = ((formData.get("phone") as string) || "").trim();
  const role = ((formData.get("role") as string) || "").trim();
  const location_id = ((formData.get("location_id") as string) || "").trim();

  if (!phone || !role) {
    return { error: "Le numéro de téléphone et le rôle sont requis." };
  }

  if (!ALLOWED_INVITE_ROLES.has(role)) {
    return { error: "Rôle sélectionné invalide." };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Non autorisé" };
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("organization_id, role")
    .eq("id", user.id)
    .single();

  if (!profile?.organization_id || !["owner", "manager", "Admin"].includes(profile.role || "")) {
    return { error: "Vous n'avez pas les permissions nécessaires." };
  }

  // Seul un propriétaire peut inviter un autre administrateur/propriétaire
  if (role === "owner" && !["owner", "Admin"].includes(profile.role || "")) {
    return { error: "Seul le propriétaire peut attribuer le rôle Administrateur." };
  }

  // Vérifier que la boutique assignée appartient bien à cette organisation
  let safeLocationId: string | null = null;
  if (location_id) {
    const { data: loc } = await adminClient
      .from("locations")
      .select("id")
      .eq("id", location_id)
      .eq("organization_id", profile.organization_id)
      .maybeSingle();
    if (!loc) {
      return { error: "Boutique assignée invalide." };
    }
    safeLocationId = loc.id;
  }

  // Vérification stricte de la limite du forfait (Starter = 1 utilisateur max -> bloque toute invitation)
  const limits = await checkPlanLimits(profile.organization_id, "users", 1);
  if (!limits.allowed) {
    return { error: limits.message };
  }

  // Jeton cryptographiquement sécurisé (256 bits)
  const token = crypto.randomBytes(32).toString("hex");
  const formattedPhone = phone.startsWith("+")
    ? phone.replace(/\s+/g, "")
    : `+237${phone.replace(/\s+/g, "")}`;

  const { error } = await adminClient
    .from("invites")
    .insert({
      organization_id: profile.organization_id,
      phone: formattedPhone,
      role,
      token,
      location_id: safeLocationId,
    })
    .select("id")
    .single();

  if (error) {
    console.error("Erreur création invitation:", error);
    return { error: "Une erreur est survenue lors de la création de l'invitation." };
  }

  revalidatePath("/dashboard/team");

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

  return {
    success: true,
    token,
    inviteUrl: `${appUrl}/invite/${token}`,
  };
}

export async function acceptInvite(token: string) {
  if (!token || typeof token !== "string" || token.length < 10) {
    return { error: "Jeton d'invitation invalide." };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Vous devez être connecté pour accepter cette invitation." };
  }

  const adminClient = createAdminClient();
  const { data: invite, error: inviteError } = await adminClient
    .from("invites")
    .select("*, organizations(name)")
    .eq("token", token)
    .is("accepted_at", null)
    .single();

  if (inviteError || !invite) {
    return { error: "Invitation introuvable ou déjà acceptée." };
  }

  // Vérifier que le forfait de l'organisation cible autorise toujours multi-utilisateurs
  // (0 car cette invitation en attente est déjà comptée, mais on vérifie le plan non-Starter et non-expiré)
  const limits = await checkPlanLimits(invite.organization_id, "users", 0);
  if (!limits.allowed) {
    return { error: limits.message };
  }
  if (limits.plan === "starter") {
    return {
      error:
        "Cette boutique est sur le forfait Starter (1 utilisateur maximum). Le propriétaire doit passer au forfait Business.",
    };
  }

  const safeRole = ALLOWED_INVITE_ROLES.has(invite.role) ? invite.role : "employee";

  const { error: profileError } = await adminClient
    .from("profiles")
    .update({
      organization_id: invite.organization_id,
      role: safeRole,
      location_id: invite.location_id || null,
    })
    .eq("id", user.id);

  if (profileError) {
    return { error: "Erreur lors de la mise à jour du profil." };
  }

  await adminClient
    .from("invites")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", invite.id);

  revalidatePath("/dashboard");
  return { success: true, orgName: (invite as any).organizations?.name };
}
