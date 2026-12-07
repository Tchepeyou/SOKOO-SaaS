"use client";

import { useState, useEffect, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Package, Search, Filter, Store, CheckCircle, PauseCircle, X } from "lucide-react";
import { toast } from "sonner";
import { adminToggleProductActive } from "@/lib/actions/admin";

export default function ProductsTableClient({
  initialProducts,
  initialQuery = "",
}: {
  initialProducts: any[];
  initialQuery?: string;
}) {
  const router = useRouter();
  const [products, setProducts] = useState(initialProducts);
  const [search, setSearch] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [selectedOrg, setSelectedOrg] = useState("all");
  const [showFilters, setShowFilters] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setProducts(initialProducts);
  }, [initialProducts]);

  useEffect(() => {
    if (initialQuery) setSearch(initialQuery);
  }, [initialQuery]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => set.add(p.category || "Général"));
    return Array.from(set).sort();
  }, [products]);

  const orgs = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => {
      if (p.organizations?.name) {
        map.set(p.organization_id || p.organizations.name, p.organizations.name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((p) => {
      const cat = p.category || "Général";
      const matchesCat = selectedCategory === "all" || cat === selectedCategory;
      const matchesStatus =
        selectedStatus === "all" ||
        (selectedStatus === "active" ? p.is_active : !p.is_active);
      const matchesOrg =
        selectedOrg === "all" ||
        p.organization_id === selectedOrg ||
        p.organizations?.name === selectedOrg;
      const matchesSearch =
        !term ||
        p.name?.toLowerCase().includes(term) ||
        cat.toLowerCase().includes(term) ||
        p.organizations?.name?.toLowerCase().includes(term) ||
        p.barcode?.toLowerCase().includes(term);

      return matchesCat && matchesStatus && matchesOrg && matchesSearch;
    });
  }, [products, search, selectedCategory, selectedStatus, selectedOrg]);

  const activeCount = products.filter((p) => p.is_active).length;
  const avgPrice =
    products.length > 0
      ? Math.round(
          products.reduce((acc, p) => acc + (Number(p.unit_price) || 0), 0) /
            products.length
        )
      : 0;

  const activeFiltersCount =
    (selectedCategory !== "all" ? 1 : 0) +
    (selectedStatus !== "all" ? 1 : 0) +
    (selectedOrg !== "all" ? 1 : 0);

  const handleToggleActive = (product: any) => {
    startTransition(async () => {
      const res = await adminToggleProductActive(product.id, product.is_active);
      if (res.success) {
        setProducts((prev) =>
          prev.map((p) => (p.id === product.id ? { ...p, is_active: !p.is_active } : p))
        );
        toast.success(
          product.is_active ? "Produit désactivé." : "Produit réactivé."
        );
        router.refresh();
      } else {
        toast.error(res.error || "Erreur lors de la modification.");
      }
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Catalogue Global
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Supervisez les produits créés par toutes les boutiques en temps réel.
          </p>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Rechercher un produit..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 w-full"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            className={`flex items-center gap-2 px-3.5 py-2 border rounded-xl text-sm font-medium transition-colors ${
              showFilters || activeFiltersCount > 0
                ? "bg-blue-50 border-blue-200 text-blue-700"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Filter className="w-4 h-4" />
            <span className="hidden sm:inline">Filtrer</span>
            {activeFiltersCount > 0 && (
              <span className="bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Real KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total Produits</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{products.length}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Produits Actifs</p>
          <p className="text-2xl font-bold text-emerald-600 mt-1">{activeCount}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Boutiques avec Catalogue</p>
          <p className="text-2xl font-bold text-blue-600 mt-1">{orgs.length}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Prix Moyen</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {avgPrice.toLocaleString("fr-FR")} FCFA
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      {showFilters && (
        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center gap-3">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="all">Toutes les catégories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={selectedOrg}
            onChange={(e) => setSelectedOrg(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="all">Toutes les boutiques</option>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="all">Tous les statuts</option>
            <option value="active">Actifs uniquement</option>
            <option value="inactive">Inactifs uniquement</option>
          </select>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory("all");
                setSelectedOrg("all");
                setSelectedStatus("all");
              }}
              className="flex items-center gap-1 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-xl transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              Réinitialiser
            </button>
          )}
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50/50 border-b border-slate-100">
              <tr>
                <th className="px-6 py-4 font-semibold text-slate-600">Produit</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Catégorie</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Boutique</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Prix Unitaire</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Statut</th>
                <th className="px-6 py-4 font-semibold text-slate-600 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.length > 0 ? (
                filteredProducts.map((product: any) => (
                  <tr key={product.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500">
                          <Package className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="font-medium text-slate-900">{product.name}</p>
                          <p className="text-xs text-slate-500">
                            Ajouté le {new Date(product.created_at).toLocaleDateString("fr-FR")}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-600">
                      {product.category || "Général"}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <Store className="w-3.5 h-3.5 text-slate-400" />
                        <p className="font-medium text-slate-700">
                          {product.organizations?.name || "Inconnue"}
                        </p>
                      </div>
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-900">
                      {product.unit_price
                        ? `${Number(product.unit_price).toLocaleString("fr-FR")} FCFA`
                        : "0 FCFA"}
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border ${
                          product.is_active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-100"
                            : "bg-amber-50 text-amber-700 border-amber-100"
                        }`}
                      >
                        {product.is_active ? "Actif" : "Inactif"}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleActive(product)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
                      >
                        {product.is_active ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                            Désactiver
                          </>
                        ) : (
                          <>
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                            Activer
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                    Aucun produit trouvé sur la plateforme.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
