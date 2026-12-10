"use client";

import {
  Store,
  MapPin,
  Plus,
  X,
  Edit,
  Trash2,
  Lock,
  Crown,
  ArrowRight,
  Eye,
  TrendingUp,
  Package,
  AlertTriangle,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { db, Location, LOW_STOCK_THRESHOLD } from "@/lib/db";
import { saveLocationToSupabase, deleteLocationFromSupabase } from "@/lib/actions/locations";
import { usePlan } from "@/lib/contexts/PlanContext";
import { useLocation } from "@/lib/contexts/LocationContext";
import { getLocalDateKey } from "@/lib/offline";
import { toast } from "sonner";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

export default function LocationsPage() {
  const router = useRouter();
  const { entitlements } = usePlan();
  const { activeLocationId, setActiveLocationId } = useLocation();

  const locations = useLiveQuery(() => db.locations.reverse().toArray()) || [];
  const allProducts = useLiveQuery(() => db.products.toArray()) || [];
  const allSales = useLiveQuery(() => db.sales.toArray()) || [];

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLoc, setEditingLoc] = useState<Location | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [deleteLocId, setDeleteLocId] = useState<string | null>(null);

  const isStarterLocationLimitReached =
    !entitlements.canUseMultiLocations && locations.length >= entitlements.maxLocations;

  // Données de Supervision à distance en temps réel par boutique (Business / Enterprise / Essai)
  const supervisionByLoc = useMemo(() => {
    const todayKey = getLocalDateKey(new Date());
    const map = new Map<
      string,
      { todayRevenue: number; todaySales: number; productCount: number; alertCount: number }
    >();

    locations.forEach((loc) => {
      const locProducts = allProducts.filter((p) => p.locationId === loc.id);
      const locTodaySales = allSales.filter(
        (s) => s.locationId === loc.id && getLocalDateKey(s.timestamp || s.date) === todayKey
      );
      map.set(loc.id, {
        todayRevenue: locTodaySales.reduce((sum, s) => sum + (s.total || 0), 0),
        todaySales: locTodaySales.length,
        productCount: locProducts.length,
        alertCount: locProducts.filter((p) => p.stock <= LOW_STOCK_THRESHOLD).length,
      });
    });

    return map;
  }, [locations, allProducts, allSales]);

  const globalSupervision = useMemo(() => {
    let totalRevenue = 0;
    let totalSales = 0;
    let totalProducts = 0;
    let totalAlerts = 0;
    supervisionByLoc.forEach((v) => {
      totalRevenue += v.todayRevenue;
      totalSales += v.todaySales;
      totalProducts += v.productCount;
      totalAlerts += v.alertCount;
    });
    return { totalRevenue, totalSales, totalProducts, totalAlerts };
  }, [supervisionByLoc]);

  const handleOpenCreate = () => {
    if (isStarterLocationLimitReached) {
      toast.info(
        "Votre forfait Starter est limité à 1 point de vente. Passez au forfait Business pour ajouter d'autres boutiques."
      );
      router.push("/dashboard/settings?tab=Abonnement");
      return;
    }
    setEditingLoc(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const name = (formData.get("name") as string || "").trim();
    const address = (formData.get("address") as string || "").trim();
    const isMain = formData.get("isMain") === "on";

    if (!editingLoc && isStarterLocationLimitReached) {
      toast.error("Forfait Starter limité à 1 boutique. Passez au forfait Business.");
      return;
    }

    setIsLoading(true);
    try {
      const id = editingLoc?.id || crypto.randomUUID();

      // Enregistrer directement dans Supabase via Server Action (contrôle strict du forfait côté serveur)
      const res = await saveLocationToSupabase(id, name, address, isMain);
      if (res?.error) throw new Error(res.error);

      if (isMain) {
        const allLocs = await db.locations.toArray();
        for (const loc of allLocs) {
          if (loc.isMain && loc.id !== id) {
            await db.locations.update(loc.id!, { isMain: false });
          }
        }
      }

      if (editingLoc?.id) {
        await db.locations.update(editingLoc.id, { name, address, isMain });
        toast.success("Point de vente mis à jour !");
      } else {
        const isFirst = (await db.locations.count()) === 0;
        await db.locations.add({
          id,
          name,
          address,
          isMain: isMain || isFirst,
          createdAt: Date.now(),
        });
        toast.success("Nouveau point de vente créé !");
      }
      setIsModalOpen(false);
      setEditingLoc(null);
    } catch (error) {
      console.error("Erreur d'enregistrement:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Une erreur est survenue lors de l'enregistrement de la boutique."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteClick = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (locations.length <= 1) {
      toast.error("Vous devez conserver au moins un point de vente actif.");
      return;
    }
    setDeleteLocId(id);
  };

  const executeDelete = async () => {
    if (!deleteLocId) return;
    try {
      const res = await deleteLocationFromSupabase(deleteLocId);
      if (res?.error) throw new Error(res.error);

      await db.locations.delete(deleteLocId);

      const remaining = await db.locations.toArray();
      const hasMain = remaining.some((loc) => loc.isMain);
      if (remaining.length > 0 && !hasMain) {
        await db.locations.update(remaining[0].id!, { isMain: true });
      }
      toast.success("Point de vente supprimé avec succès.");
    } catch (error) {
      console.error("Erreur de suppression:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Impossible de supprimer la boutique pour le moment."
      );
    } finally {
      setDeleteLocId(null);
    }
  };

  const handleEdit = (loc: Location, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingLoc(loc);
    setIsModalOpen(true);
  };

  const handleSuperviseLocation = (locId: string) => {
    setActiveLocationId(locId);
    toast.success("Point de vente actif changé — supervision en cours.");
    router.push("/dashboard");
  };

  return (
    <>
      <div className="space-y-6 animate-in fade-in duration-500 relative">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {entitlements.canUseRemoteSupervision
                ? "Points de Vente & Supervision à Distance"
                : "Mon Point de Vente"}
            </h2>
            <p className="text-slate-500">
              {entitlements.canUseRemoteSupervision
                ? "Supervisez en temps réel les ventes, stocks et alertes de toutes vos boutiques."
                : "Gérez les informations de votre boutique (Forfait Starter : 1 point de vente)."}
            </p>
          </div>
          <button
            onClick={handleOpenCreate}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium shadow-sm transition-colors ${
              isStarterLocationLimitReached
                ? "bg-blue-50 text-brand-blue border border-blue-200 hover:bg-blue-100"
                : "bg-brand-dark text-white hover:bg-slate-800"
            }`}
          >
            {isStarterLocationLimitReached ? (
              <>
                <Lock className="w-4 h-4" />
                Multi-boutiques (Business)
              </>
            ) : (
              <>
                <Plus className="w-5 h-5" />
                Ajouter un point de vente
              </>
            )}
          </button>
        </div>

        {/* Starter Plan Limit Banner */}
        {isStarterLocationLimitReached && (
          <div className="rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50/90 to-slate-50 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-blue/10 text-brand-blue flex items-center justify-center shrink-0">
                <Crown className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Forfait Starter : limité à 1 boutique individuelle
                </p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Passez au forfait <strong>Business (15 000 FCFA/mois)</strong> pour ouvrir
                  plusieurs boutiques, activer la <strong>supervision à distance</strong> et gérer
                  une équipe multi-utilisateurs.
                </p>
              </div>
            </div>
            <Link
              href="/dashboard/settings?tab=Abonnement"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-brand-blue hover:bg-blue-600 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors whitespace-nowrap"
            >
              Passer en Business
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        {/* Business Remote Supervision Consolidated Bar */}
        {entitlements.canUseRemoteSupervision && locations.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">CA Global Aujourd&apos;hui</p>
                <p className="text-lg font-bold text-slate-900">
                  {globalSupervision.totalRevenue.toLocaleString("fr-FR")} FCFA
                </p>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-blue-50 text-brand-blue">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Ventes (Toutes boutiques)</p>
                <p className="text-lg font-bold text-slate-900">{globalSupervision.totalSales}</p>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-slate-100 text-slate-700">
                <Package className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Produits suivis</p>
                <p className="text-lg font-bold text-slate-900">{globalSupervision.totalProducts}</p>
              </div>
            </div>
            <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-sm flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500">Alertes Stock Globales</p>
                <p className="text-lg font-bold text-slate-900">{globalSupervision.totalAlerts}</p>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {locations.map((loc) => {
            const stats = supervisionByLoc.get(loc.id) || {
              todayRevenue: 0,
              todaySales: 0,
              productCount: 0,
              alertCount: 0,
            };
            const isActive = activeLocationId === loc.id;

            return (
              <div
                key={loc.id}
                className={`bg-white rounded-2xl p-6 shadow-sm border flex flex-col gap-4 group transition-all relative overflow-hidden ${
                  isActive
                    ? "border-brand-blue/50 ring-1 ring-brand-blue/20"
                    : "border-slate-100 hover:border-brand-blue/30"
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="w-12 h-12 rounded-full bg-brand-blue/10 flex items-center justify-center text-brand-blue group-hover:scale-105 transition-transform">
                    <Store className="w-6 h-6" />
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <div className="flex items-center gap-1.5">
                      {isActive && (
                        <span className="bg-emerald-50 text-emerald-700 text-[11px] px-2.5 py-0.5 rounded-full font-semibold">
                          Active
                        </span>
                      )}
                      {loc.isMain && (
                        <span className="bg-brand-blue/10 text-brand-blue text-[11px] px-2.5 py-0.5 rounded-full font-semibold">
                          Principal
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={(e) => handleEdit(loc, e)}
                        className="p-2 text-slate-400 hover:text-brand-dark bg-slate-50 hover:bg-slate-100 rounded-lg transition-colors"
                        title="Modifier"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      {locations.length > 1 && (
                        <button
                          onClick={(e) => handleDeleteClick(loc.id!, e)}
                          className="p-2 text-red-400 hover:text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                          title="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-lg font-bold text-slate-900">{loc.name}</h3>
                  <p className="text-slate-500 text-sm flex items-center gap-1.5 mt-1">
                    <MapPin className="w-4 h-4" />
                    {loc.address || "Adresse non renseignée"}
                  </p>
                </div>

                {/* Live Remote Supervision metrics per store (Business / Enterprise / Trial) */}
                {entitlements.canUseRemoteSupervision && (
                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-xl p-2.5">
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">CA Jour</p>
                        <p className="text-xs font-bold text-slate-900 mt-0.5">
                          {stats.todayRevenue.toLocaleString("fr-FR")} F
                        </p>
                      </div>
                      <div className="border-x border-slate-200/80">
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Ventes</p>
                        <p className="text-xs font-bold text-slate-900 mt-0.5">{stats.todaySales}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Alertes</p>
                        <p
                          className={`text-xs font-bold mt-0.5 ${
                            stats.alertCount > 0 ? "text-amber-600" : "text-emerald-600"
                          }`}
                        >
                          {stats.alertCount}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSuperviseLocation(loc.id)}
                      className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                        isActive
                          ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {isActive ? "Boutique affichée" : "Superviser cette boutique"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {locations.length === 0 && (
            <div className="md:col-span-2 lg:col-span-3 p-8 text-center text-slate-500">
              Aucun point de vente pour le moment.
            </div>
          )}
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setIsModalOpen(false)}
          ></div>
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between p-6 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Store className="w-5 h-5 text-brand-blue" />
                {editingLoc ? "Modifier le point de vente" : "Ajouter un point de vente"}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Nom du point de vente</label>
                <input
                  name="name"
                  defaultValue={editingLoc?.name}
                  required
                  type="text"
                  placeholder="Ex: Dépôt Akwa"
                  className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-slate-700">Adresse / Localisation</label>
                <input
                  name="address"
                  defaultValue={editingLoc?.address}
                  required
                  type="text"
                  placeholder="Ex: Akwa, Douala"
                  className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none"
                />
              </div>
              <div className="flex items-center gap-3 pt-2">
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    name="isMain"
                    defaultChecked={editingLoc?.isMain}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-brand-blue"></div>
                </label>
                <span className="text-sm font-medium text-slate-700">
                  Définir comme point de vente principal
                </span>
              </div>

              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isLoading}
                  className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex-1 px-4 py-3 bg-brand-dark text-white rounded-xl font-medium hover:bg-slate-800 transition-colors shadow-sm disabled:opacity-60"
                >
                  {isLoading ? "Enregistrement..." : "Enregistrer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!deleteLocId}
        title="Supprimer la boutique"
        description="Voulez-vous vraiment supprimer ce point de vente ? Cette action est irréversible et supprimera également les données associées à cette boutique."
        confirmText="Supprimer"
        isDestructive={true}
        onConfirm={executeDelete}
        onCancel={() => setDeleteLocId(null)}
      />
    </>
  );
}
