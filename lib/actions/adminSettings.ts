"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePlatformAdmin, DEFAULT_PLAN_PRICING } from "@/lib/admin/auth";

export async function getAdminSettingsData() {
  const { user, adminRow, adminClient } = await requirePlatformAdmin();

  const [settingsRes, adminsRes] = await Promise.all([
    adminClient.from("admin_settings").select("*").eq("id", 1).maybeSingle(),
    adminClient
      .from("platform_admins")
      .select("id, email, created_at")
      .order("created_at", { ascending: true }),
  ]);

  const settings = settingsRes.data || {
    id: 1,
    require_2fa: false,
    notify_new_signups: true,
    notify_payment_alerts: true,
    notify_new_tickets: true,
    trial_days: DEFAULT_PLAN_PRICING.trialDays,
    maintenance_mode: false,
    starter_price: DEFAULT_PLAN_PRICING.starter,
    business_price: DEFAULT_PLAN_PRICING.business,
    enterprise_price: DEFAULT_PLAN_PRICING.enterprise,
    password_updated_at: null,
    updated_at: new Date().toISOString(),
  };

  const integrations = {
    chariowConfigured: Boolean(
      process.env.CHARIOW_API_KEY && !process.env.CHARIOW_API_KEY.startsWith("mock_")
    ),
    chariowWebhookSecured: Boolean(
      process.env.CHARIOW_WEBHOOK_SECRET &&
        process.env.CHARIOW_WEBHOOK_SECRET !== "chariow_wh_secret_placeholder"
    ),
    stripeConfigured: Boolean(
      process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_SECRET_KEY.startsWith("sk_test_mock")
    ),
    fedapayConfigured: Boolean(
      process.env.FEDAPAY_SECRET_KEY && process.env.FEDAPAY_SECRET_KEY !== "sk_sandbox_XXXX"
    ),
    realtimeEnabled: true,
  };

  return {
    currentAdminId: user.id,
    currentAdminEmail: adminRow.email || user.email || "",
    settings,
    admins: adminsRes.data || [],
    integrations,
  };
}

export async function saveAdminSettings(payload: {
  require_2fa: boolean;
  notify_new_signups: boolean;
  notify_payment_alerts: boolean;
  notify_new_tickets: boolean;
  trial_days: number;
  maintenance_mode: boolean;
  starter_price: number;
  business_price: number;
  enterprise_price: number;
}) {
  const { adminClient } = await requirePlatformAdmin();

  const trialDays = Math.max(1, Math.min(90, Math.round(Number(payload.trial_days) || 14)));
  const starterPrice = Math.max(0, Math.round(Number(payload.starter_price) || 5000));
  const businessPrice = Math.max(0, Math.round(Number(payload.business_price) || 15000));
  const enterprisePrice = Math.max(0, Math.round(Number(payload.enterprise_price) || 50000));

  const { error } = await adminClient
    .from("admin_settings")
    .upsert({
      id: 1,
      require_2fa: Boolean(payload.require_2fa),
      notify_new_signups: Boolean(payload.notify_new_signups),
      notify_payment_alerts: Boolean(payload.notify_payment_alerts),
      notify_new_tickets: Boolean(payload.notify_new_tickets),
      trial_days: trialDays,
      maintenance_mode: Boolean(payload.maintenance_mode),
      starter_price: starterPrice,
      business_price: businessPrice,
      enterprise_price: enterprisePrice,
      updated_at: new Date().toISOString(),
    });

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/admin", "layout");
  return { success: true };
}

export async function updateAdminPassword(newPassword: string, confirmPassword: string) {
  const { adminClient } = await requirePlatformAdmin();

  if (!newPassword || newPassword.length < 8) {
    return { success: false, error: "Le nouveau mot de passe doit contenir au moins 8 caractères." };
  }
  if (newPassword !== confirmPassword) {
    return { success: false, error: "Les mots de passe ne correspondent pas." };
  }

  const supabase = createClient();
  const { error } = await supabase.auth.updateUser({ password: newPassword });

  if (error) {
    return { success: false, error: error.message };
  }

  const nowIso = new Date().toISOString();
  await adminClient
    .from("admin_settings")
    .update({ password_updated_at: nowIso, updated_at: nowIso })
    .eq("id", 1);

  revalidatePath("/admin/settings");
  return { success: true, passwordUpdatedAt: nowIso };
}

export async function addPlatformAdmin(identifier: string) {
  const { adminClient } = await requirePlatformAdmin();
  const cleaned = identifier.trim();
  if (!cleaned) {
    return { success: false, error: "Veuillez saisir un numéro de téléphone ou un email." };
  }

  let targetEmail = cleaned;
  if (!cleaned.includes("@")) {
    const digits = cleaned.replace(/\s+/g, "").replace(/^\+/, "");
    const normalized = digits.startsWith("237") ? digits : `237${digits}`;
    targetEmail = `${normalized}@sokoo.app`;
  }

  const { data: usersData, error: listErr } = await adminClient.auth.admin.listUsers();
  if (listErr) return { success: false, error: listErr.message };

  const found = usersData.users.find(
    (u) => u.email?.toLowerCase() === targetEmail.toLowerCase()
  );

  if (!found) {
    return {
      success: false,
      error: `Aucun compte utilisateur trouvé pour ${targetEmail}.`,
    };
  }

  const { error } = await adminClient
    .from("platform_admins")
    .upsert({ id: found.id, email: found.email || targetEmail });

  if (error) return { success: false, error: error.message };

  revalidatePath("/admin/settings");
  return { success: true, admin: { id: found.id, email: found.email || targetEmail, created_at: new Date().toISOString() } };
}

export async function removePlatformAdmin(adminId: string) {
  const { user, adminClient } = await requirePlatformAdmin();

  if (adminId === user.id) {
    return { success: false, error: "Vous ne pouvez pas retirer vos propres droits Super Admin." };
  }

  const { error } = await adminClient
    .from("platform_admins")
    .delete()
    .eq("id", adminId);

  if (error) return { success: false, error: error.message };

  revalidatePath("/admin/settings");
  return { success: true };
}
