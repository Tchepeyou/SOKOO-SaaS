"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, PackagePlus, X, ArrowRight } from "lucide-react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, Product, computeStockStatus, LOW_STOCK_THRESHOLD } from "@/lib/db";
import { getCachedUserDisplayName } from "@/lib/sync";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

import { useLocation } from "@/lib/contexts/LocationContext";

type AlertFilter = "all" | "low" | "out";

function AlertsContent() {
  const searchParams = useSearchParams();
  const urlFilter = searchParams.get("filter");
  const { activeLocationId } = useLocation();

  const resolveFilterParam = (val: string | null): AlertFilter => {
    if (val === "low") return "low";
    if (val === "out") return "out";
    return "all";
  };

  const [activeTab, setActiveTab] = useState<AlertFilter>(() => resolveFilterParam(urlFilter));

  useEffect(() => {
    if (urlFilter) {
      setActiveTab(resolveFilterParam(urlFilter));
    }
  }, [urlFilter]);

  // Compute alert products directly from stock (100% synced with Dashboard cards)
  const allAlertProducts = useLiveQuery(() => {
    if (activeLocationId) {
      return db.products
        .where("locationId")
        .equals(activeLocationId)
        .filter((p) => p.stock <= LOW_STOCK_THRESHOLD)
        .toArray();
    }
    return [];
  }, [activeLocationId]) || [];

  const [ignoredAlertIds, setIgnoredAlertIds] = useState<string[]>([]);
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);

  const visibleAlerts = allAlertProducts.filter((p) => p.id && !ignoredAlertIds.includes(p.id));
  const outOfStockAlerts = visibleAlerts.filter((p) => p.stock <= 0);
  const lowStockAlerts = visibleAlerts.filter((p) => p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD);

  const filteredAlerts =
    activeTab === "out"
      ? outOfStockAlerts
      : activeTab === "low"
      ? lowStockAlerts
      : visibleAlerts;

  const handleIgnore = (id: string) => {
    setIgnoredAlertIds((prev) => [...prev, id]);
  };

  const handleRestockSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!restockProduct || !restockProduct.id) return;

    const formData = new FormData(e.currentTarget);
    const quantity = parseInt(formData.get("quantity") as string, 10);

    if (isNaN(quantity) || quantity <= 0) return;

    const newStock = restockProduct.stock + quantity;
    const newStatus = computeStockStatus(newStock);

    try {
      await db.transaction("rw", db.products, db.movements, async () => {
        await db.products.update(restockProduct.id!, {
          stock: newStock,
          status: newStatus,
          syncStatus: "pending",
        });

        await db.movements.add({
          id: crypto.randomUUID(),
          productId: restockProduct.id!,
          productName: restockProduct.name,
          type: "in",
          quantity: quantity,
          motif: "Réapprovisionnement (Alerte)",
          date: new Date().toISOString(),
          timestamp: Date.now(),
          user: getCachedUserDisplayName(),
          locationId: activeLocationId || undefined,
          syncStatus: "pending",
        });
      });

      toast.success(`Stock mis à jour : +${quantity} unités pour ${restockProduct.name}`);
      setRestockProduct(null);
    } catch (error) {
      console.error("Erreur lors du réapprovisionnement", error);
      toast.error("Une erreur est survenue lors du réapprovisionnement.");
    }
  };

  return (
    <>
      <div className="space-y-6 animate-in fade-in duration-500 relative">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Alertes de Stock</h2>
            <p className="text-slate-500">
              Consultez les produits en rupture ou sous le seuil d&apos;alerte ({LOW_STOCK_THRESHOLD} unités).
            </p>
          </div>
          <Link
            href={
              activeTab === "out"
                ? "/dashboard/products?status=out_of_stock"
                : activeTab === "low"
                ? "/dashboard/products?status=low_stock"
                : "/dashboard/products"
            }
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-blue hover:underline w-fit"
          >
            Voir dans l&apos;inventaire
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("all")}
            className={cn(
              "px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all flex items-center gap-2",
              activeTab === "all"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            )}
          >
            Toutes les alertes
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-xs",
                activeTab === "all" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
              )}
            >
              {visibleAlerts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("low")}
            className={cn(
              "px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all flex items-center gap-2",
              activeTab === "low"
                ? "bg-amber-500 text-white shadow-sm"
                : "bg-white text-amber-700 border border-amber-200 hover:bg-amber-50"
            )}
          >
            Stock Faible
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-xs",
                activeTab === "low" ? "bg-white/25 text-white" : "bg-amber-100 text-amber-800"
              )}
            >
              {lowStockAlerts.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("out")}
            className={cn(
              "px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all flex items-center gap-2",
              activeTab === "out"
                ? "bg-rose-600 text-white shadow-sm"
                : "bg-white text-rose-700 border border-rose-200 hover:bg-rose-50"
            )}
          >
            En Rupture
            <span
              className={cn(
                "px-2 py-0.5 rounded-full text-xs",
                activeTab === "out" ? "bg-white/25 text-white" : "bg-rose-100 text-rose-800"
              )}
            >
              {outOfStockAlerts.length}
            </span>
          </button>
        </div>

        {filteredAlerts.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredAlerts.map((product) => {
              const isOut = product.stock <= 0;
              return (
                <div
                  key={product.id}
                  className={`bg-white rounded-2xl p-5 shadow-sm border flex flex-col gap-4 ${
                    isOut ? "border-red-200" : "border-orange-100"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className={`p-2 rounded-full ${
                          isOut ? "bg-red-100 text-red-600" : "bg-orange-100 text-brand-orange"
                        }`}
                      >
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-semibold text-slate-900">{product.name}</h4>
                        <p className={`text-sm font-medium ${isOut ? "text-red-500" : "text-orange-500"}`}>
                          {isOut ? "Rupture de stock (0)" : `Reste ${product.stock} unités`}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => setRestockProduct(product)}
                      className="flex-1 bg-brand-dark text-white py-2 rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors"
                    >
                      Commander
                    </button>
                    <button
                      onClick={() => handleIgnore(product.id!)}
                      className="flex items-center justify-center gap-1 flex-1 bg-slate-100 text-slate-600 py-2 rounded-xl text-sm font-medium hover:bg-slate-200 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Ignorer
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-20 px-4 bg-white rounded-2xl shadow-sm border border-slate-100 animate-in fade-in zoom-in-95 duration-500">
            <CheckCircle2 className="w-16 h-16 text-green-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-slate-900">Tout va bien !</h3>
            <p className="text-slate-500 mt-1">
              {activeTab === "out"
                ? "Aucun produit n'est en rupture de stock pour le moment."
                : activeTab === "low"
                ? "Aucun produit n'est en stock faible pour le moment."
                : "Vous n'avez aucune alerte de stock pour le moment."}
            </p>
            {activeTab !== "all" && visibleAlerts.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab("all")}
                className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-blue hover:underline"
              >
                Voir toutes les alertes ({visibleAlerts.length})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Restock Modal */}
      {restockProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setRestockProduct(null)}
          ></div>
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <PackagePlus className="w-5 h-5 text-brand-blue" />
                Réapprovisionner
              </h3>
              <button
                onClick={() => setRestockProduct(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRestockSubmit} className="p-6 space-y-4">
              <div className="p-4 bg-blue-50 rounded-xl mb-4">
                <p className="text-sm font-medium text-blue-900">Produit concerné</p>
                <p className="text-lg font-bold text-brand-blue mt-1">{restockProduct.name}</p>
                <p className="text-sm text-blue-700 mt-1">Stock actuel : {restockProduct.stock}</p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Quantité à ajouter</label>
                <input
                  name="quantity"
                  required
                  type="number"
                  min="1"
                  placeholder="Ex: 50"
                  className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none"
                />
              </div>

              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setRestockProduct(null)}
                  className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-3 bg-brand-dark text-white rounded-xl font-medium hover:bg-slate-800 transition-colors shadow-sm"
                >
                  Confirmer l&apos;entrée
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default function AlertsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Chargement des alertes...</div>}>
      <AlertsContent />
    </Suspense>
  );
}
