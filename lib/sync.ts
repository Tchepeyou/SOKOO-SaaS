import {
  db,
  Product,
  Movement,
  Location,
  TeamMember,
  Sale,
  computeStockStatus,
  setSuppressSyncTracking,
} from "./db";
import { createClient } from "@/lib/supabase/client";
import { markSyncSuccessTimestamp, saveOfflineSession, getOfflineSession } from "./offline";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabase = createClient();

export let isSyncingBackground = false;
let activeSyncPromise: Promise<SyncResult> | null = null;
let syncTimeout: ReturnType<typeof setTimeout> | null = null;

export interface SyncResult {
  success: boolean;
  needsReauth?: boolean;
  offline?: boolean;
  pushedCount?: number;
  remainingPending?: number;
  error?: string;
}

const CHUNK_SIZE = 100;

function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export async function getPendingSyncCount(): Promise<number> {
  try {
    const [pCount, mCount, sCount, dCount] = await Promise.all([
      db.products.filter((p) => p.syncStatus === "pending").count(),
      db.movements.filter((m) => m.syncStatus === "pending").count(),
      db.sales.filter((s) => s.syncStatus === "pending").count(),
      db.pendingDeletes.count(),
    ]);
    return pCount + mCount + sCount + dCount;
  } catch {
    return 0;
  }
}

export function triggerAutoSync() {
  if (isSyncingBackground || activeSyncPromise) return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;

  if (syncTimeout) clearTimeout(syncTimeout);
  syncTimeout = setTimeout(() => {
    syncTimeout = null;
    syncWithSupabase().catch((e) => console.error("Auto-sync failed:", e));
  }, 2000);
}

async function runWithoutSyncTracking<T>(fn: () => Promise<T>): Promise<T> {
  setSuppressSyncTracking(true);
  try {
    return await fn();
  } finally {
    setSuppressSyncTracking(false);
  }
}

export async function pullFromSupabase(orgId: string) {
  try {
    isSyncingBackground = true;

    // Preserve any locally pending mutations so a pull NEVER overwrites unsynced offline work
    const [existingProducts, pendingMovements, pendingSales, pendingDeletes] = await Promise.all([
      db.products.toArray(),
      db.movements.filter((m) => m.syncStatus === "pending").toArray(),
      db.sales.filter((s) => s.syncStatus === "pending").toArray(),
      db.pendingDeletes.toArray(),
    ]);

    const pendingProductMap = new Map(
      existingProducts.filter((p) => p.syncStatus === "pending").map((p) => [p.id, p])
    );
    const existingProductMap = new Map(existingProducts.map((p) => [p.id, p]));
    const deletedProductIds = new Set(
      pendingDeletes.filter((d) => d.table === "products").map((d) => d.recordId)
    );
    const pendingMovementIds = new Set(pendingMovements.map((m) => m.id));
    const pendingSaleIds = new Set(pendingSales.map((s) => s.id));

    // 1. Pull Profiles first so we can map user UUIDs to clean display names
    const profileNameMap = new Map<string, string>();
    const { data: profilesData } = await supabase
      .from("profiles")
      .select("*")
      .eq("organization_id", orgId);

    if (profilesData) {
      const teamToPut: TeamMember[] = profilesData.map((p: any) => {
        const displayName = p.full_name || p.phone || "Utilisateur";
        profileNameMap.set(p.id, displayName);
        return {
          id: p.id,
          name: displayName,
          role: p.role,
          phone: p.phone,
          location: p.location_id,
          status: p.role === "blocked" ? "Suspendu" : "Actif",
          createdAt: new Date(p.created_at).getTime(),
        };
      });
      if (teamToPut.length > 0) {
        await runWithoutSyncTracking(() => db.teamMembers.bulkPut(teamToPut));
      }
    }

    // 2. Pull Locations
    const { data: locationsData } = await supabase
      .from("locations")
      .select("*")
      .eq("organization_id", orgId);

    if (locationsData) {
      const existingLocs = await db.locations.toArray();
      const locationsToPut: Location[] = locationsData.map((l: any) => {
        const existing = existingLocs.find((el) => el.id === l.id);
        return {
          id: l.id,
          name: l.name,
          address: l.address || "",
          isMain: existing ? existing.isMain : false,
          createdAt: new Date(l.created_at).getTime(),
        };
      });

      if (locationsToPut.length > 0 && !locationsToPut.some((l) => l.isMain)) {
        locationsToPut.sort((a, b) => a.createdAt - b.createdAt);
        locationsToPut[0].isMain = true;
      }

      if (locationsToPut.length > 0) {
        await runWithoutSyncTracking(() => db.locations.bulkPut(locationsToPut));
      }
    }

    // 3. Pull Products (including purchase_price, barcode, image_url)
    const { data: productsData } = await supabase
      .from("products")
      .select("*")
      .eq("organization_id", orgId);

    if (productsData) {
      const productsToPut: Product[] = [];
      for (const p of productsData) {
        if (deletedProductIds.has(p.id)) continue;
        if (pendingProductMap.has(p.id)) continue; // Keep local unsynced version

        const existing = existingProductMap.get(p.id);
        productsToPut.push({
          id: p.id,
          name: p.name,
          category: p.category || "Général",
          stock: existing?.stock ?? 0,
          price: p.unit_price || 0,
          purchasePrice:
            p.purchase_price !== null && p.purchase_price !== undefined
              ? Number(p.purchase_price)
              : existing?.purchasePrice,
          barcode: p.barcode ?? existing?.barcode ?? undefined,
          imageUrl: p.image_url ?? existing?.imageUrl ?? undefined,
          status: p.is_active === false ? "Suspendu" : "En stock",
          locationId: p.location_id || "",
          createdAt: new Date(p.created_at).getTime(),
          syncStatus: "synced",
        });
      }

      const { data: stockData } = await supabase
        .from("current_stock")
        .select("product_id, quantity_on_hand")
        .eq("organization_id", orgId);

      if (stockData) {
        stockData.forEach((s: any) => {
          const prod = productsToPut.find((p) => p.id === s.product_id);
          if (prod && prod.status !== "Suspendu") {
            prod.stock = Number(s.quantity_on_hand) || 0;
            prod.status = computeStockStatus(prod.stock);
          }
        });
      }

      if (productsToPut.length > 0) {
        await runWithoutSyncTracking(() => db.products.bulkPut(productsToPut));
      }
    }

    // 4. Pull Movements
    const { data: movementsData } = await supabase
      .from("stock_movements")
      .select("*, products(name, location_id)")
      .eq("organization_id", orgId);

    if (movementsData) {
      const movementsToPut: Movement[] = movementsData
        .filter((m: any) => !pendingMovementIds.has(m.client_generated_id || m.id))
        .map((m: any) => ({
          id: m.client_generated_id || m.id,
          productId: m.product_id,
          productName: m.products?.name || "Produit",
          type: m.type as "in" | "out",
          quantity: m.quantity,
          motif: m.note || undefined,
          date: m.created_at,
          timestamp: new Date(m.created_at).getTime(),
          user: (m.created_by && profileNameMap.get(m.created_by)) || "Utilisateur",
          locationId: m.location_id || m.products?.location_id || "",
          syncStatus: "synced" as const,
        }));
      if (movementsToPut.length > 0) {
        await runWithoutSyncTracking(() => db.movements.bulkPut(movementsToPut));
      }
    }

    // 5. Pull Sales
    const { data: salesData } = await supabase
      .from("sales")
      .select("*")
      .eq("organization_id", orgId);

    if (salesData) {
      const salesToPut: Sale[] = salesData
        .filter((s: any) => !pendingSaleIds.has(s.client_generated_id || s.id))
        .map((s: any) => ({
          id: s.client_generated_id || s.id,
          items: s.items || [],
          subtotal: Number(s.subtotal) || 0,
          discount: Number(s.discount) || 0,
          total: Number(s.total) || 0,
          date: s.created_at,
          timestamp: new Date(s.created_at).getTime(),
          user: (s.created_by && profileNameMap.get(s.created_by)) || "Utilisateur",
          locationId: s.location_id || "",
          paymentMethod: s.payment_method || "Espèces",
          syncStatus: "synced" as const,
        }));
      if (salesToPut.length > 0) {
        await runWithoutSyncTracking(() => db.sales.bulkPut(salesToPut));
      }
    }
  } catch (error) {
    console.error("❌ Erreur lors du Pull Supabase:", error);
  } finally {
    isSyncingBackground = false;
  }
}

export async function syncWithSupabase(): Promise<boolean> {
  const res = await syncWithSupabaseDetailed();
  return res.success;
}

export async function syncWithSupabaseDetailed(): Promise<SyncResult> {
  if (!supabaseUrl || supabaseUrl.includes("abcdefghijklmnopqrst")) {
    return { success: false, error: "Supabase non configuré" };
  }

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { success: false, offline: true };
  }

  // Annule un éventuel timer auto-sync en attente pour éviter un doublon immédiat
  if (syncTimeout) {
    clearTimeout(syncTimeout);
    syncTimeout = null;
  }

  // Déduplication : si une synchro est déjà en cours, attendre son résultat au lieu d'échouer !
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = executeSyncInternal().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

async function executeSyncInternal(): Promise<SyncResult> {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sokoo:sync-start"));
  }

  try {
    isSyncingBackground = true;

    // 1. Verify / refresh session cleanly (essential after 30+ days offline!)
    let {
      data: { session },
      error: authError,
    } = await supabase.auth.getSession();

    if (authError || !session) {
      const refreshed = await supabase.auth.refreshSession().catch(() => null);
      if (refreshed?.data?.session) {
        session = refreshed.data.session;
      } else {
        return { success: false, needsReauth: true };
      }
    }

    // 2. Security check: prevent cross-account data leakage ONLY if different account logs in
    const currentUserId = session.user.id;
    if (typeof window !== "undefined") {
      const storedUserId = localStorage.getItem("sokoo_last_user_id");
      if (storedUserId && storedUserId !== currentUserId) {
        await Promise.all([
          db.products.clear(),
          db.sales.clear(),
          db.movements.clear(),
          db.locations.clear(),
          db.teamMembers.clear(),
          db.pendingDeletes.clear(),
        ]);
        localStorage.removeItem("sokoo_active_location");
      }
      localStorage.setItem("sokoo_last_user_id", currentUserId);
    }

    // 3. Fetch profile + org + subscription to refresh offline snapshot
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select(
        `
        organization_id,
        role,
        full_name,
        phone,
        location_id,
        organizations (
          name,
          created_at,
          subscriptions (
            plan,
            status,
            current_period_end
          )
        )
      `
      )
      .eq("id", session.user.id)
      .single();

    if (profileError || !profile?.organization_id) {
      return { success: false, error: "Organisation introuvable" };
    }

    const orgId = profile.organization_id;
    const org: any = profile.organizations;
    const nowMs = Date.now();
    const activeSub =
      org?.subscriptions && Array.isArray(org.subscriptions)
        ? org.subscriptions.find(
            (s: any) =>
              s.status === "active" &&
              (!s.current_period_end || new Date(s.current_period_end).getTime() > nowMs)
          )
        : null;
    const trialEndsAt = org?.created_at
      ? new Date(new Date(org.created_at).getTime() + 14 * 24 * 60 * 60 * 1000).toISOString()
      : null;

    saveOfflineSession({
      userId: session.user.id,
      organizationId: orgId,
      organizationName: org?.name,
      locationId: profile.location_id,
      role: profile.role || "owner",
      fullName: profile.full_name || undefined,
      phone: profile.phone || undefined,
      hasActiveSub: Boolean(activeSub),
      activePlan: activeSub?.plan,
      subscriptionEndsAt: activeSub?.current_period_end || null,
      trialEndsAt,
      isBlocked: profile.role === "blocked",
    });

    const isExpired =
      !activeSub && trialEndsAt !== null && new Date(trialEndsAt).getTime() < nowMs;
    if (typeof window !== "undefined") {
      localStorage.setItem("isTrialExpired", isExpired ? "true" : "false");
    }

    if (isExpired || profile.role === "blocked") {
      const remainingPending = await getPendingSyncCount();
      return {
        success: false,
        remainingPending,
        error:
          profile.role === "blocked"
            ? "Compte suspendu : synchronisation bloquée."
            : "Abonnement expiré : renouvelez votre forfait pour synchroniser vos données locales.",
      };
    }

    let pushedCount = 0;

    // 4. PUSH all pending local data in chunks
    // 4a. Pending Deletes first
    const pendingDeletes = await db.pendingDeletes.toArray();
    const deletedProductIds = new Set<string>();
    for (const del of pendingDeletes) {
      if (del.table === "products") {
        deletedProductIds.add(del.recordId);
        const { error: delErr } = await supabase
          .from("products")
          .delete()
          .eq("id", del.recordId)
          .eq("organization_id", orgId);
        if (!delErr) {
          await db.pendingDeletes.delete(del.id);
          pushedCount++;
        } else {
          console.error("Erreur sync suppression produit:", delErr);
          return {
            success: false,
            error: `Impossible de synchroniser une suppression : ${delErr.message}`,
          };
        }
      } else {
        await db.pendingDeletes.delete(del.id);
      }
    }

    // 4b. Products (with purchase_price, barcode, image_url)
    const localProducts = await db.products.toArray();
    const validProductIds = new Set(localProducts.map((p) => p.id));
    const productsToPush = localProducts.filter((p) => p.syncStatus !== "synced");
    for (const batch of chunkArray(productsToPush, CHUNK_SIZE)) {
      const { error: productsError } = await supabase.from("products").upsert(
        batch.map((p) => ({
          id: p.id,
          organization_id: orgId,
          location_id: p.locationId || null,
          name: p.name,
          category: p.category,
          unit_price: p.price,
          purchase_price: p.purchasePrice ?? null,
          barcode: p.barcode ?? null,
          image_url: p.imageUrl ?? null,
          alert_threshold: 5,
          is_active: p.status !== "Suspendu",
        })),
        { onConflict: "id" }
      );
      if (productsError) {
        console.error("Erreur sync Produits:", productsError);
        return { success: false, error: productsError.message };
      }
      await runWithoutSyncTracking(() =>
        db.products.bulkPut(batch.map((p) => ({ ...p, syncStatus: "synced" as const })))
      );
      pushedCount += batch.length;
    }

    // 4c. Stock Movements (chunked, en ignorant les mouvements orphelins de produits supprimés)
    const localMovements = await db.movements.toArray();
    const pendingMovements = localMovements.filter((m) => m.syncStatus !== "synced");
    const orphanMovementIds: string[] = [];
    const movementsToPush: Movement[] = [];

    for (const m of pendingMovements) {
      if (deletedProductIds.has(m.productId) || !validProductIds.has(m.productId)) {
        orphanMovementIds.push(m.id);
      } else {
        movementsToPush.push(m);
      }
    }
    if (orphanMovementIds.length > 0) {
      await runWithoutSyncTracking(() => db.movements.bulkDelete(orphanMovementIds));
    }

    for (const batch of chunkArray(movementsToPush, CHUNK_SIZE)) {
      const { error: movementsError } = await supabase.from("stock_movements").upsert(
        batch.map((m) => ({
          client_generated_id: m.id,
          organization_id: orgId,
          location_id: m.locationId || null,
          product_id: m.productId,
          type: m.type,
          quantity: m.quantity,
          note: m.motif || null,
          created_by: session!.user.id,
          created_at: m.date,
        })),
        { onConflict: "client_generated_id" }
      );
      if (movementsError) {
        console.error("Erreur sync Mouvements:", movementsError);
        return { success: false, error: movementsError.message };
      }
      await runWithoutSyncTracking(() =>
        db.movements.bulkPut(batch.map((m) => ({ ...m, syncStatus: "synced" as const })))
      );
      pushedCount += batch.length;
    }

    // 4d. Sales (chunked)
    const localSales = await db.sales.toArray();
    const salesToPush = localSales.filter((s) => s.syncStatus !== "synced");
    for (const batch of chunkArray(salesToPush, CHUNK_SIZE)) {
      const { error: salesError } = await supabase.from("sales").upsert(
        batch.map((s) => ({
          client_generated_id: s.id,
          organization_id: orgId,
          location_id: s.locationId || null,
          subtotal: s.subtotal,
          discount: s.discount,
          total: s.total,
          items: s.items,
          payment_method: s.paymentMethod || "Espèces",
          created_by: session!.user.id,
          created_at: s.date,
        })),
        { onConflict: "client_generated_id" }
      );
      if (salesError) {
        console.error("Erreur sync Ventes:", salesError);
        return { success: false, error: salesError.message };
      }
      await runWithoutSyncTracking(() =>
        db.sales.bulkPut(batch.map((s) => ({ ...s, syncStatus: "synced" as const })))
      );
      pushedCount += batch.length;
    }

    // 5. PULL latest cloud state cleanly (sans réactiver les hooks de tracking)
    await pullFromSupabase(orgId);
    markSyncSuccessTimestamp();

    const remainingPending = await getPendingSyncCount();

    // Broadcast sync completion for UI badges
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("sokoo:synced", { detail: { pushedCount, remainingPending } })
      );
    }

    return { success: true, pushedCount, remainingPending };
  } catch (error: any) {
    console.error("❌ Erreur critique lors de la synchronisation :", error);
    return { success: false, error: error?.message || "Erreur réseau" };
  } finally {
    isSyncingBackground = false;
  }
}

export function getCachedUserDisplayName(): string {
  const cached = getOfflineSession();
  return cached?.fullName || cached?.phone || "Vendeur";
}
