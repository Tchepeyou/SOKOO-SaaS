import Dexie, { type EntityTable } from 'dexie';

export type SyncStatus = 'pending' | 'synced';

export interface Product {
  id: string; // UUID
  name: string;
  category: string;
  stock: number;
  price: number;
  purchasePrice?: number;
  barcode?: string;
  imageUrl?: string;
  status: string; // "En stock", "Stock Faible", "Rupture", "Suspendu"
  createdAt: number;
  updatedAt?: number;
  locationId?: string;
  syncStatus?: SyncStatus;
}

export interface Movement {
  id: string;
  productId: string;
  productName: string;
  type: "in" | "out";
  quantity: number;
  motif?: string;
  date: string; // ISO String
  timestamp: number;
  user: string;
  locationId?: string;
  syncStatus?: SyncStatus;
}

export interface SaleItem {
  productId: string;
  productName: string;
  quantity: number;
  price: number;
  purchasePrice?: number;
  total: number;
}

export interface Sale {
  id: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  total: number;
  date: string;
  timestamp: number;
  user: string;
  locationId?: string;
  paymentMethod?: string;
  syncStatus?: SyncStatus;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string; // "owner", "manager", "employee", "Admin", "Superviseur", "Vendeur"
  phone: string;
  location?: string;
  status: "Actif" | "Suspendu";
  createdAt: number;
}

export interface Location {
  id: string;
  name: string;
  address: string;
  isMain: boolean;
  createdAt: number;
}

export interface PendingDelete {
  id: string; // UUID
  table: 'products' | 'movements' | 'sales' | 'locations';
  recordId: string;
  createdAt: number;
}

class SokooDB extends Dexie {
  products!: EntityTable<Product, 'id'>;
  movements!: EntityTable<Movement, 'id'>;
  sales!: EntityTable<Sale, 'id'>;
  teamMembers!: EntityTable<TeamMember, 'id'>;
  locations!: EntityTable<Location, 'id'>;
  pendingDeletes!: EntityTable<PendingDelete, 'id'>;

  constructor() {
    super('SokooDB_v2');

    this.version(9).stores({
      products: 'id, name, category, status, locationId, barcode',
      movements: 'id, productId, type, timestamp, date, locationId',
      sales: 'id, timestamp, date, locationId',
      teamMembers: 'id, name, role, status',
      locations: 'id, name, isMain',
    });

    // Version 10: suivi précis de synchronisation hors ligne longue durée + file de suppressions
    this.version(10).stores({
      products: 'id, name, category, status, locationId, barcode, syncStatus',
      movements: 'id, productId, type, timestamp, date, locationId, syncStatus',
      sales: 'id, timestamp, date, locationId, syncStatus',
      teamMembers: 'id, name, role, status',
      locations: 'id, name, isMain',
      pendingDeletes: 'id, table, recordId, createdAt',
    });
  }
}

export const db = new SokooDB();

export const LOW_STOCK_THRESHOLD = 5;

export function computeStockStatus(stock: number): string {
  if (stock <= 0) return "Rupture";
  if (stock <= LOW_STOCK_THRESHOLD) return "Stock Faible";
  return "En stock";
}

// Drapeau synchrone pour empêcher les écritures internes de synchronisation
// (push confirmation / pull Supabase) de re-marquer les données comme 'pending'
// ou de déclencher une boucle infinie d'auto-synchronisation.
let _suppressSyncTracking = false;

export function setSuppressSyncTracking(val: boolean) {
  _suppressSyncTracking = val;
}

export function isSuppressingSyncTracking(): boolean {
  return _suppressSyncTracking;
}

// Attach hooks to automatically mark user mutations as 'pending' and trigger background sync
if (typeof window !== 'undefined') {
  const syncTrackedTables = ['products', 'movements', 'sales'] as const;

  syncTrackedTables.forEach((tableName) => {
    db.table(tableName).hook('creating', function (_primKey, obj) {
      if (_suppressSyncTracking) return;
      if (!obj.syncStatus) {
        obj.syncStatus = 'pending';
      }
      if (tableName === 'products' && !obj.updatedAt) {
        obj.updatedAt = Date.now();
      }
      import('./sync').then((m) => {
        if (!_suppressSyncTracking && !m.isSyncingBackground) {
          m.triggerAutoSync();
        }
      });
    });

    db.table(tableName).hook('updating', function (modifications: any) {
      if (_suppressSyncTracking) return undefined;
      import('./sync').then((m) => {
        if (!_suppressSyncTracking && !m.isSyncingBackground) {
          m.triggerAutoSync();
        }
      });
      if (modifications.syncStatus === undefined) {
        const extra: any = { syncStatus: 'pending' };
        if (tableName === 'products') extra.updatedAt = Date.now();
        return extra;
      }
      return undefined;
    });

    db.table(tableName).hook('deleting', () => {
      if (_suppressSyncTracking) return;
      import('./sync').then((m) => {
        if (!_suppressSyncTracking && !m.isSyncingBackground) {
          m.triggerAutoSync();
        }
      });
    });
  });
}

/**
 * Supprime un produit localement ET met sa suppression en file d'attente pour Supabase
 * afin qu'il ne réapparaisse jamais lors de la prochaine synchronisation.
 * Nettoie également ses mouvements locaux encore 'pending' pour éviter toute erreur FK.
 */
export async function deleteProductOfflineSafe(productId: string) {
  await db.transaction('rw', db.products, db.movements, db.pendingDeletes, async () => {
    await db.products.delete(productId);
    const orphanPendingMovements = await db.movements
      .where('productId')
      .equals(productId)
      .filter((m) => m.syncStatus !== 'synced')
      .primaryKeys();
    if (orphanPendingMovements.length > 0) {
      await db.movements.bulkDelete(orphanPendingMovements as string[]);
    }
    await db.pendingDeletes.add({
      id: crypto.randomUUID(),
      table: 'products',
      recordId: productId,
      createdAt: Date.now(),
    });
  });
}

export async function initMockData() {
  // Désactivé : uniquement des données réelles.
}
