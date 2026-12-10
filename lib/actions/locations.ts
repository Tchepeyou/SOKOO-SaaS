"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { checkPlanLimits } from "@/lib/limits";

async function getAuthenticatedOwnerProfile() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Non autorisé" as const };
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("organization_id, role")
    .eq("id", user.id)
    .single();

  if (!profile?.organization_id) {
    return { error: "Organisation introuvable" as const };
  }

  if (!["owner", "Admin"].includes(profile.role || "")) {
    return { error: "Seul le propriétaire peut gérer les points de vente." as const };
  }

  return { user, profile, adminClient };
}

export async function saveLocationToSupabase(
  id: string,
  name: string,
  address: string,
  isMain: boolean
) {
  const auth = await getAuthenticatedOwnerProfile();
  if ("error" in auth) return { error: auth.error };

  const cleanName = (name || "").trim();
  const cleanAddress = (address || "").trim();
  if (!cleanName) return { error: "Le nom du point de vente est requis." };

  const { profile, adminClient } = auth;

  // Vérifier si cet ID existe déjà ET appartient bien à CETTE organisation (protection anti-IDOR)
  const { data: existingLoc } = await adminClient
    .from("locations")
    .select("id, organization_id")
    .eq("id", id)
    .maybeSingle();

  if (existingLoc && existingLoc.organization_id !== profile.organization_id) {
    return { error: "Accès refusé à ce point de vente." };
  }

  const isUpdate = Boolean(existingLoc);

  // Vérifier la limite stricte du forfait (Starter = 1 boutique max, Business/Trial = illimité)
  const limits = await checkPlanLimits(profile.organization_id, "locations", isUpdate ? 0 : 1);
  if (!limits.allowed) {
    return { error: limits.message };
  }

  if (isUpdate) {
    const { error } = await adminClient
      .from("locations")
      .update({ name: cleanName, address: cleanAddress })
      .eq("id", id)
      .eq("organization_id", profile.organization_id);

    if (error) {
      console.error("Erreur update location:", error);
      return { error: "Impossible de mettre à jour le point de vente." };
    }
  } else {
    const { error } = await adminClient.from("locations").insert({
      id,
      organization_id: profile.organization_id,
      name: cleanName,
      address: cleanAddress,
    });

    if (error) {
      console.error("Erreur insert location:", error);
      return { error: "Impossible de créer le point de vente." };
    }
  }

  if (isMain) {
    await adminClient
      .from("organizations")
      .update({ name: cleanName })
      .eq("id", profile.organization_id);
  }

  return { success: true };
}

export async function deleteLocationFromSupabase(id: string) {
  const auth = await getAuthenticatedOwnerProfile();
  if ("error" in auth) return { error: auth.error };

  const { profile, adminClient } = auth;

  // Empêcher la suppression d'une boutique appartenant à une autre organisation (anti-IDOR)
  const { data: targetLoc } = await adminClient
    .from("locations")
    .select("id, organization_id")
    .eq("id", id)
    .eq("organization_id", profile.organization_id)
    .maybeSingle();

  if (!targetLoc) {
    return { error: "Point de vente introuvable ou accès refusé." };
  }

  // Empêcher de supprimer l'unique point de vente restant
  const { count } = await adminClient
    .from("locations")
    .select("*", { count: "exact", head: true })
    .eq("organization_id", profile.organization_id);

  if (count !== null && count <= 1) {
    return { error: "Vous devez conserver au moins un point de vente actif." };
  }

  const { error } = await adminClient
    .from("locations")
    .delete()
    .eq("id", id)
    .eq("organization_id", profile.organization_id);

  if (error) {
    console.error("Erreur delete location:", error);
    return { error: "Impossible de supprimer ce point de vente (des données y sont liées)." };
  }
  return { success: true };
}

export async function bulkSaveLocationsToSupabase(locations: any[]) {
  const auth = await getAuthenticatedOwnerProfile();
  if ("error" in auth) return { error: auth.error };

  const { profile, adminClient } = auth;

  const { data: existingLocs } = await adminClient
    .from("locations")
    .select("id")
    .eq("organization_id", profile.organization_id);

  const existingIds = new Set(existingLocs?.map((l: any) => l.id) || []);
  const newLocationsCount = locations.filter((l) => !existingIds.has(l.id)).length;

  const limits = await checkPlanLimits(profile.organization_id, "locations", newLocationsCount);
  if (!limits.allowed) {
    return { error: limits.message };
  }

  // Sécurité anti-IDOR : vérifier qu'aucun ID fourni n'appartient à une autre organisation
  const providedIds = locations.map((l) => l.id).filter(Boolean);
  if (providedIds.length > 0) {
    const { data: foreign } = await adminClient
      .from("locations")
      .select("id")
      .in("id", providedIds)
      .neq("organization_id", profile.organization_id);
    if (foreign && foreign.length > 0) {
      return { error: "Accès refusé : identifiant de boutique invalide." };
    }
  }

  const locationsToUpsert = locations.map((l) => ({
    id: l.id,
    name: String(l.name || "").trim(),
    address: String(l.address || "").trim(),
    organization_id: profile.organization_id,
  }));

  const { error } = await adminClient
    .from("locations")
    .upsert(locationsToUpsert, { onConflict: "id" });

  if (error) {
    console.error("Erreur bulk upsert locations:", error);
    return { error: "Erreur lors de l'enregistrement des points de vente." };
  }

  return { success: true };
}
