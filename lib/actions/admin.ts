"use server";

import { revalidatePath } from "next/cache";
import {
  requirePlatformAdmin,
  getPlanPricing,
  getPlanAmount,
  getEffectiveSubscription,
} from "@/lib/admin/auth";

function calcPercentChange(current: number, previous: number): number {
  if (previous === 0) {
    return current > 0 ? 100 : 0;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export async function getAdminMetrics(
  cacManual: number = 0,
  startDateStr?: string,
  endDateStr?: string
) {
  const { adminClient: supabase } = await requirePlatformAdmin();
  const pricing = await getPlanPricing(supabase);

  const [orgsRes, subsRes, profilesRes, salesRes, productsRes, adminsRes] =
    await Promise.all([
      supabase.from("organizations").select("id, name, created_at"),
      supabase.from("subscriptions").select("*"),
      supabase.from("profiles").select("id, organization_id, role, created_at"),
      supabase.from("sales").select("id, total, created_at"),
      supabase.from("products").select("id, is_active, created_at"),
      supabase.from("platform_admins").select("id"),
    ]);

  const allOrgs = orgsRes.data || [];
  const subs = subsRes.data || [];
  const allProfiles = profilesRes.data || [];
  const allSales = salesRes.data || [];
  const allProducts = productsRes.data || [];
  const adminIds = new Set((adminsRes.data || []).map((a: any) => a.id));

  // Client profiles exclude pure platform admins who have no organization
  const clientProfiles = allProfiles.filter(
    (p: any) => p.organization_id !== null || !adminIds.has(p.id)
  );

  const now = new Date();
  const periodStart = startDateStr
    ? new Date(startDateStr)
    : new Date(now.getFullYear(), now.getMonth(), 1);
  const periodEnd = endDateStr ? new Date(endDateStr) : now;

  // Previous equivalent period for real growth percentage
  const periodMs = Math.max(
    periodEnd.getTime() - periodStart.getTime(),
    24 * 60 * 60 * 1000
  );
  const prevPeriodStart = new Date(periodStart.getTime() - periodMs);
  const prevPeriodEnd = new Date(periodStart.getTime() - 1);

  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const endOfPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

  // Filter orgs in selected period
  const filteredOrgs = allOrgs.filter((org: any) => {
    const d = new Date(org.created_at);
    const afterStart = !startDateStr || d >= periodStart;
    const beforeEnd = !endDateStr || d <= periodEnd;
    return afterStart && beforeEnd;
  });

  // Compute MRR & Active Subs strictly from real active non-expired subscriptions
  let mrr = 0;
  let totalRevenueCollected = 0;
  let activeSubs = 0;
  let canceledThisMonth = 0;
  let activeStartOfMonth = 0;

  const activeByPlan: Record<string, { count: number; revenue: number }> = {
    starter: { count: 0, revenue: 0 },
    business: { count: 0, revenue: 0 },
    enterprise: { count: 0, revenue: 0 },
  };
  const allByPlan: Record<string, { count: number; revenue: number }> = {
    starter: { count: 0, revenue: 0 },
    business: { count: 0, revenue: 0 },
    enterprise: { count: 0, revenue: 0 },
  };

  subs.forEach((sub: any) => {
    const planKey = (sub.plan || "starter").toLowerCase();
    const amount = Number(sub.amount) || getPlanAmount(planKey, pricing);
    const createdDate = new Date(sub.created_at);
    const periodEndDate = sub.current_period_end ? new Date(sub.current_period_end) : null;
    const isCurrentlyActive =
      sub.status === "active" && (!periodEndDate || periodEndDate.getTime() > now.getTime());

    if (allByPlan[planKey]) {
      allByPlan[planKey].count += 1;
      allByPlan[planKey].revenue += amount;
    }

    if (sub.status === "active") {
      totalRevenueCollected += amount;
    }

    if (isCurrentlyActive) {
      activeSubs++;
      mrr += amount;
      if (activeByPlan[planKey]) {
        activeByPlan[planKey].count += 1;
        activeByPlan[planKey].revenue += amount;
      }
    }

    if (sub.status === "canceled") {
      if (
        (periodEndDate && periodEndDate >= startOfMonth) ||
        createdDate >= startOfMonth
      ) {
        canceledThisMonth++;
      }
    }

    if (createdDate < startOfMonth && sub.status !== "canceled" && sub.status !== "pending") {
      activeStartOfMonth++;
    }
  });

  // Previous month MRR for real MRR growth percentage
  let prevMonthMrr = 0;
  subs.forEach((sub: any) => {
    const createdDate = new Date(sub.created_at);
    const periodEndDate = sub.current_period_end ? new Date(sub.current_period_end) : null;
    const planKey = (sub.plan || "starter").toLowerCase();
    const amount = Number(sub.amount) || getPlanAmount(planKey, pricing);
    if (
      createdDate <= endOfPrevMonth &&
      (sub.status === "active" ||
        (sub.status === "canceled" && periodEndDate && periodEndDate > endOfPrevMonth))
    ) {
      prevMonthMrr += amount;
    }
  });

  // New orgs this period vs previous period
  const newOrgsInPeriod = allOrgs.filter((o: any) => {
    const d = new Date(o.created_at);
    return d >= periodStart && d <= periodEnd;
  }).length;
  const newOrgsPrevPeriod = allOrgs.filter((o: any) => {
    const d = new Date(o.created_at);
    return d >= prevPeriodStart && d <= prevPeriodEnd;
  }).length;

  // New active paying subscriptions in period vs previous period
  const newPaidInPeriod = subs.filter((s: any) => {
    const d = new Date(s.paid_at || s.created_at);
    return s.status === "active" && d >= periodStart && d <= periodEnd;
  }).length;
  const newPaidPrevPeriod = subs.filter((s: any) => {
    const d = new Date(s.paid_at || s.created_at);
    return s.status === "active" && d >= prevPeriodStart && d <= prevPeriodEnd;
  }).length;

  // Orgs this month vs prev month (for Analytics global growth)
  const orgsThisMonth = allOrgs.filter(
    (o: any) => new Date(o.created_at) >= startOfMonth
  ).length;
  const orgsPrevMonth = allOrgs.filter((o: any) => {
    const d = new Date(o.created_at);
    return d >= startOfPrevMonth && d <= endOfPrevMonth;
  }).length;

  const orgsGrowthPct = calcPercentChange(newOrgsInPeriod, newOrgsPrevPeriod);
  const newCustomersGrowthPct = calcPercentChange(newPaidInPeriod, newPaidPrevPeriod);
  const mrrGrowthPct = calcPercentChange(mrr, prevMonthMrr);
  const globalGrowthPct = calcPercentChange(orgsThisMonth, orgsPrevMonth);

  const churnRate =
    activeStartOfMonth > 0
      ? Math.round((canceledThisMonth / activeStartOfMonth) * 1000) / 10
      : 0;
  const cac = newPaidInPeriod > 0 ? cacManual / newPaidInPeriod : 0;
  const arpu = activeSubs > 0 ? Math.round(mrr / activeSubs) : 0;
  const churnDecimal = churnRate / 100;
  const ltv =
    churnDecimal > 0 ? Math.round(arpu / churnDecimal) : activeSubs > 0 ? arpu * 12 : 0;
  const ltvCacRatio = cac > 0 ? Math.round((ltv / cac) * 10) / 10 : 0;
  const conversionRate =
    allOrgs.length > 0 ? Math.round((activeSubs / allOrgs.length) * 1000) / 10 : 0;

  const totalPosVolume = allSales.reduce(
    (sum: number, s: any) => sum + (Number(s.total) || 0),
    0
  );

  // Real 6-month chart data — ZERO simulation!
  const monthNames = [
    "Jan", "Fév", "Mar", "Avr", "Mai", "Juin",
    "Juil", "Août", "Sep", "Oct", "Nov", "Déc",
  ];
  const chartData = [];

  for (let i = 5; i >= 0; i--) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59, 999);
    const monthStr = `${monthNames[monthStart.getMonth()]} ${monthStart.getFullYear()}`;

    let monthMrr = 0;
    let monthActiveSubs = 0;

    subs.forEach((sub: any) => {
      const createdDate = new Date(sub.paid_at || sub.created_at);
      const periodEndDate = sub.current_period_end ? new Date(sub.current_period_end) : null;
      const planKey = (sub.plan || "starter").toLowerCase();
      const amount = Number(sub.amount) || getPlanAmount(planKey, pricing);

      if (createdDate <= monthEnd) {
        const wasActiveAtMonthEnd =
          (sub.status === "active" && (!periodEndDate || periodEndDate >= monthStart)) ||
          (sub.status === "canceled" && periodEndDate && periodEndDate > monthEnd);
        if (wasActiveAtMonthEnd) {
          monthActiveSubs++;
          monthMrr += amount;
        }
      }
    });

    const cumulativeOrgs = allOrgs.filter(
      (o: any) => new Date(o.created_at) <= monthEnd
    ).length;

    const newOrgsMonth = allOrgs.filter((o: any) => {
      const d = new Date(o.created_at);
      return d >= monthStart && d <= monthEnd;
    }).length;

    chartData.push({
      name: monthStr,
      MRR: monthMrr,
      activeSubs: monthActiveSubs,
      boutiques: cumulativeOrgs,
      newBoutiques: newOrgsMonth,
    });
  }

  // Real 7-day POS activity data — ZERO simulation!
  const activityData = [];
  const dayNames = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const dayStr = dayNames[d.getDay()];

    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
    const dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

    const daySales = allSales.filter((sale: any) => {
      const saleDate = new Date(sale.created_at);
      return saleDate >= dayStart && saleDate <= dayEnd;
    });

    activityData.push({
      day: dayStr,
      active: daySales.length,
      volume: daySales.reduce((acc: number, s: any) => acc + (Number(s.total) || 0), 0),
    });
  }

  // Count trial orgs (orgs without an active subscription)
  const activeOrgIds = new Set(
    subs
      .filter((s: any) => {
        const end = s.current_period_end ? new Date(s.current_period_end) : null;
        return s.status === "active" && (!end || end.getTime() > now.getTime());
      })
      .map((s: any) => s.organization_id)
  );
  const trialingOrgsCount = allOrgs.filter((o: any) => !activeOrgIds.has(o.id)).length;

  return {
    mrr,
    totalRevenueCollected,
    churnRate,
    cac,
    ltv,
    ltvCacRatio,
    arpu,
    conversionRate,
    activeSubs,
    totalOrgs: startDateStr || endDateStr ? filteredOrgs.length : allOrgs.length,
    totalOrgsGlobal: allOrgs.length,
    totalUsers: clientProfiles.length,
    totalProducts: allProducts.length,
    totalSales: allSales.length,
    totalPosVolume,
    newCustomersThisMonth: newPaidInPeriod,
    newOrgsThisPeriod: newOrgsInPeriod,
    orgsGrowthPct,
    newCustomersGrowthPct,
    mrrGrowthPct,
    globalGrowthPct,
    planBreakdown: {
      active: {
        starter: activeByPlan.starter,
        business: activeByPlan.business,
        enterprise: activeByPlan.enterprise,
        trialing: { count: trialingOrgsCount, revenue: 0 },
      },
      all: {
        starter: allByPlan.starter,
        business: allByPlan.business,
        enterprise: allByPlan.enterprise,
        trialing: { count: trialingOrgsCount, revenue: 0 },
      },
    },
    pricing,
    chartData,
    activityData,
  };
}

export async function getAdminOrganizations(startDateStr?: string, endDateStr?: string) {
  const { adminClient: supabase } = await requirePlatformAdmin();
  const pricing = await getPlanPricing(supabase);

  let query = supabase
    .from("organizations")
    .select(
      `
      id, name, created_at,
      profiles (count),
      products (count),
      subscriptions (*)
    `
    )
    .order("created_at", { ascending: false });

  if (startDateStr) query = query.gte("created_at", startDateStr);
  if (endDateStr) query = query.lte("created_at", endDateStr);

  const { data: orgs } = await query;
  const now = Date.now();

  return (orgs || []).map((org: any) => {
    const effectiveSub = getEffectiveSubscription(org.subscriptions);
    let subscription_status = "trialing";
    let plan = "trial";

    if (effectiveSub) {
      const endMs = effectiveSub.current_period_end
        ? new Date(effectiveSub.current_period_end).getTime()
        : null;
      if (effectiveSub.status === "active" && (!endMs || endMs > now)) {
        subscription_status = "active";
        plan = effectiveSub.plan || "starter";
      } else if (effectiveSub.status === "active" && endMs && endMs <= now) {
        subscription_status = "past_due";
        plan = effectiveSub.plan || "starter";
      } else if (effectiveSub.status === "canceled" || effectiveSub.status === "past_due") {
        subscription_status = effectiveSub.status;
        plan = effectiveSub.plan || "starter";
      }
    } else {
      const trialEnd =
        new Date(org.created_at).getTime() + pricing.trialDays * 24 * 60 * 60 * 1000;
      if (trialEnd < now) {
        subscription_status = "expired";
      }
    }

    return {
      ...org,
      subscription_status,
      plan,
      effective_subscription: effectiveSub,
    };
  });
}

export async function getAdminPayments() {
  const { adminClient: supabase } = await requirePlatformAdmin();
  const { data: subs } = await supabase
    .from("subscriptions")
    .select("*, organizations(name)")
    .order("created_at", { ascending: false })
    .limit(200);

  return subs || [];
}

export async function getHealthRisks() {
  const { adminClient: supabase } = await requirePlatformAdmin();
  const pricing = await getPlanPricing(supabase);

  const { data: orgs } = await supabase
    .from("organizations")
    .select("id, name, created_at, subscriptions(*)");

  if (!orgs || orgs.length === 0) return [];

  const now = new Date();
  const risks: any[] = [];

  for (const org of orgs) {
    const effectiveSub = getEffectiveSubscription(org.subscriptions);
    const isActive =
      effectiveSub &&
      effectiveSub.status === "active" &&
      (!effectiveSub.current_period_end ||
        new Date(effectiveSub.current_period_end).getTime() > now.getTime());

    if (!isActive) {
      const created = new Date(org.created_at);
      const elapsedDays = Math.floor(
        (now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24)
      );
      const daysLeft = pricing.trialDays - elapsedDays;

      if (daysLeft <= 0) {
        risks.push({
          orgId: org.id,
          type: "TRIAL_EXPIRED",
          orgName: org.name,
          daysLeft: 0,
        });
      } else if (daysLeft <= 3) {
        risks.push({
          orgId: org.id,
          type: "TRIAL_ENDING",
          orgName: org.name,
          daysLeft,
        });
      }
    } else {
      const { data: movements } = await supabase
        .from("stock_movements")
        .select("created_at")
        .eq("organization_id", org.id)
        .order("created_at", { ascending: false })
        .limit(1);

      if (movements && movements.length > 0) {
        const lastMove = new Date(movements[0].created_at);
        const diffDays = Math.floor(
          (now.getTime() - lastMove.getTime()) / (1000 * 60 * 60 * 24)
        );

        if (diffDays >= 7) {
          risks.push({
            orgId: org.id,
            type: "INACTIVE_CLIENT",
            orgName: org.name,
            daysInactive: diffDays,
          });
        }
      } else {
        risks.push({
          orgId: org.id,
          type: "NO_ACTIVITY_YET",
          orgName: org.name,
          daysInactive: -1,
        });
      }
    }
  }

  return risks;
}

export async function getAdminHeaderData() {
  const { user, adminRow, adminClient } = await requirePlatformAdmin();

  const [profileRes, notificationsRes, ticketsRes] = await Promise.all([
    adminClient
      .from("profiles")
      .select("full_name, phone")
      .eq("id", user.id)
      .maybeSingle(),
    adminClient
      .from("admin_notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20),
    adminClient
      .from("support_tickets")
      .select("id, ticket_number, subject, status, updated_at, organizations(name)")
      .in("status", ["Nouveau", "En cours"])
      .order("updated_at", { ascending: false })
      .limit(10),
  ]);

  const rawEmail = adminRow.email || user.email || "Admin";
  const displayPhone = rawEmail.endsWith("@sokoo.app")
    ? "+" + rawEmail.replace("@sokoo.app", "")
    : rawEmail;
  const adminName = profileRes.data?.full_name || "Admin Sokoo";

  return {
    adminName,
    adminContact: profileRes.data?.phone || displayPhone,
    adminEmail: rawEmail,
    notifications: notificationsRes.data || [],
    openTickets: ticketsRes.data || [],
  };
}

export async function markNotificationRead(notificationId: string) {
  const { adminClient } = await requirePlatformAdmin();
  const { error } = await adminClient
    .from("admin_notifications")
    .update({ is_read: true })
    .eq("id", notificationId);

  if (error) return { success: false, error: error.message };
  revalidatePath("/admin", "layout");
  return { success: true };
}

export async function markAllNotificationsRead() {
  const { adminClient } = await requirePlatformAdmin();
  const { error } = await adminClient
    .from("admin_notifications")
    .update({ is_read: true })
    .eq("is_read", false);

  if (error) return { success: false, error: error.message };
  revalidatePath("/admin", "layout");
  return { success: true };
}

export async function searchAdminGlobal(query: string) {
  const { adminClient } = await requirePlatformAdmin();
  const term = query.trim();
  if (!term) return { organizations: [], clients: [], products: [] };

  const pattern = `%${term}%`;

  const [orgsRes, profilesRes, productsRes] = await Promise.all([
    adminClient
      .from("organizations")
      .select("id, name, created_at")
      .ilike("name", pattern)
      .limit(5),
    adminClient
      .from("profiles")
      .select("id, full_name, phone, organization_id, organizations(name)")
      .or(`full_name.ilike.${pattern},phone.ilike.${pattern}`)
      .limit(5),
    adminClient
      .from("products")
      .select("id, name, category, unit_price, organizations(name)")
      .or(`name.ilike.${pattern},category.ilike.${pattern}`)
      .limit(5),
  ]);

  return {
    organizations: orgsRes.data || [],
    clients: (profilesRes.data || []).filter((p: any) => p.organization_id !== null),
    products: productsRes.data || [],
  };
}

export async function adminUpdateSubscriptionStatus(
  subscriptionId: string,
  newStatus: "active" | "canceled" | "past_due"
) {
  const { adminClient } = await requirePlatformAdmin();
  const now = new Date();
  const updates: Record<string, any> = {
    status: newStatus,
    updated_at: now.toISOString(),
  };

  if (newStatus === "active") {
    updates.paid_at = now.toISOString();
    updates.current_period_end = new Date(
      now.getTime() + 30 * 24 * 60 * 60 * 1000
    ).toISOString();
  }

  const { error } = await adminClient
    .from("subscriptions")
    .update(updates)
    .eq("id", subscriptionId);

  if (error) return { success: false, error: error.message };

  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard", "layout");
  return { success: true };
}

export async function adminCreateManualSubscription(input: {
  organizationId: string;
  plan: "starter" | "business" | "enterprise";
  durationDays?: number;
  reference?: string;
}) {
  const { adminClient } = await requirePlatformAdmin();
  const pricing = await getPlanPricing(adminClient);
  const amount = getPlanAmount(input.plan, pricing);
  const days = Math.max(1, Math.min(365, input.durationDays || 30));
  const now = new Date();
  const endDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  // Remplacer tout ancien abonnement actif (ex: passage manuel Starter -> Business) et nettoyer les pending
  await adminClient
    .from("subscriptions")
    .update({ status: "canceled", updated_at: now.toISOString() })
    .eq("organization_id", input.organizationId)
    .eq("status", "active");

  await adminClient
    .from("subscriptions")
    .delete()
    .eq("organization_id", input.organizationId)
    .eq("status", "pending");

  const { data, error } = await adminClient
    .from("subscriptions")
    .insert({
      organization_id: input.organizationId,
      plan: input.plan,
      status: "active",
      amount,
      payment_provider: "manual_admin",
      mobile_money_reference: input.reference || `ADMIN-${Date.now()}`,
      paid_at: now.toISOString(),
      current_period_end: endDate.toISOString(),
      updated_at: now.toISOString(),
    })
    .select("id")
    .single();

  if (error) return { success: false, error: error.message };

  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard", "layout");
  return { success: true, id: data?.id };
}

export async function adminToggleProductActive(productId: string, currentActive: boolean) {
  const { adminClient } = await requirePlatformAdmin();
  const { error } = await adminClient
    .from("products")
    .update({ is_active: !currentActive })
    .eq("id", productId);

  if (error) return { success: false, error: error.message };

  revalidatePath("/admin/products");
  return { success: true };
}
