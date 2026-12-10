"use client";

import { Suspense } from "react";

import { Plus, Search, Filter, X, ArrowUpRight, ArrowDownRight, Package, Calendar, ChevronDown, Check, Edit, Barcode, Trash2, Sparkles } from "lucide-react";
import { useState, useMemo, useEffect } from "react";
import { useSearchParams } from "next/navigation";

import { useLiveQuery } from "dexie-react-hooks";
import { db, Product, computeStockStatus, LOW_STOCK_THRESHOLD, deleteProductOfflineSafe } from "@/lib/db";
import { getCachedUserDisplayName } from "@/lib/sync";
import { useLocation } from "@/lib/contexts/LocationContext";
import {
  CUSTOM_OPTION_VALUE,
  NEW_PRODUCT_OPTION_VALUE,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_MOVEMENT_MOTIFS,
  mergeUniqueOptions,
} from "@/lib/customOptions";
import { toast } from "sonner";

function ProductsContent() {
  const searchParams = useSearchParams();
  const urlSearch = searchParams.get("search");
  const urlStatus = searchParams.get("status");
  const { activeLocationId } = useLocation();

  const resolveStatusParam = (status: string | null) => {
    if (status === "in_stock") return "En stock";
    if (status === "low_stock") return "Stock Faible";
    if (status === "out_of_stock") return "Rupture";
    return "Tous";
  };

  const rawProducts = useLiveQuery(() => {
    if (activeLocationId) {
      return db.products.where('locationId').equals(activeLocationId).toArray().then(arr => arr.sort((a, b) => b.createdAt - a.createdAt));
    }
    return [];
  }, [activeLocationId]);
  
  const products = rawProducts || [];
  const [searchQuery, setSearchQuery] = useState(urlSearch || "");
  const [activeFilter, setActiveFilter] = useState(() => resolveStatusParam(urlStatus));
  const [activeCategoryFilter, setActiveCategoryFilter] = useState("Toutes");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [movementType, setMovementType] = useState<"in" | "out">("in");
  const [isCreatingNewProduct, setIsCreatingNewProduct] = useState(false);

  // États de personnalisation (catégorie, produit inline dans mouvement, motif)
  const [selectedCategory, setSelectedCategory] = useState<string>(DEFAULT_PRODUCT_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState<string>("");

  const [editCategory, setEditCategory] = useState<string>(DEFAULT_PRODUCT_CATEGORIES[0]);
  const [editCustomCategory, setEditCustomCategory] = useState<string>("");

  const [selectedMovementProductId, setSelectedMovementProductId] = useState<string>("");
  const [inlineCategory, setInlineCategory] = useState<string>(DEFAULT_PRODUCT_CATEGORIES[0]);
  const [inlineCustomCategory, setInlineCustomCategory] = useState<string>("");
  const [selectedMotif, setSelectedMotif] = useState<string>("");
  const [customMotif, setCustomMotif] = useState<string>("");

  // Fusionne catégories standards + toutes les catégories personnalisées déjà créées par le client
  const availableCategories = useMemo(
    () => mergeUniqueOptions(DEFAULT_PRODUCT_CATEGORIES, products.map((p) => p.category)),
    [products]
  );

  // Catégories réellement utilisées dans la boutique (pour le filtre)
  const usedCategories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "fr"));
  }, [products]);

  const openNewProductModal = () => {
    setIsCreatingNewProduct(true);
    setMovementType("in");
    setSelectedCategory(availableCategories[0] || DEFAULT_PRODUCT_CATEGORIES[0]);
    setCustomCategory("");
    setIsModalOpen(true);
  };

  const openNewMovementModal = () => {
    setIsCreatingNewProduct(false);
    setMovementType("in");
    setSelectedMovementProductId(products.length === 0 ? NEW_PRODUCT_OPTION_VALUE : "");
    setInlineCategory(availableCategories[0] || DEFAULT_PRODUCT_CATEGORIES[0]);
    setInlineCustomCategory("");
    setSelectedMotif("");
    setCustomMotif("");
    setIsModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    const cat = product.category?.trim() || "";
    if (cat && availableCategories.some((c) => c.toLowerCase() === cat.toLowerCase())) {
      const exact = availableCategories.find((c) => c.toLowerCase() === cat.toLowerCase())!;
      setEditCategory(exact);
      setEditCustomCategory("");
    } else if (cat && cat.toLowerCase() !== "autre") {
      setEditCategory(CUSTOM_OPTION_VALUE);
      setEditCustomCategory(cat);
    } else {
      setEditCategory(CUSTOM_OPTION_VALUE);
      setEditCustomCategory("");
    }
  };

  // Sync URL params on load / navigation
  useEffect(() => {
    if (urlSearch !== null) {
      setSearchQuery(urlSearch);
    }
  }, [urlSearch]);

  useEffect(() => {
    if (urlStatus) {
      setActiveFilter(resolveStatusParam(urlStatus));
    }
  }, [urlStatus]);

  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            p.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            (p.barcode && p.barcode.toLowerCase().includes(searchQuery.toLowerCase()));
      
      const matchesFilter = activeFilter === "Tous" || 
                            (activeFilter === "En stock" && p.stock > 0) ||
                            (activeFilter === "Stock Faible" && p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD) ||
                            (activeFilter === "Rupture" && p.stock <= 0);

      const matchesCategory = activeCategoryFilter === "Toutes" ||
                              p.category.toLowerCase() === activeCategoryFilter.toLowerCase();
                            
      return matchesSearch && matchesFilter && matchesCategory;
    });
  }, [products, searchQuery, activeFilter, activeCategoryFilter]);

  const handleAddMovement = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const qty = parseInt(formData.get("quantity") as string) || 0;
    const resolvedMotif =
      selectedMotif === CUSTOM_OPTION_VALUE
        ? customMotif.trim()
        : selectedMotif.trim();
    const dateInput = formData.get("date") as string || new Date().toISOString().split('T')[0];
    
    if (isCreatingNewProduct) {
      const name = (formData.get("name") as string || "").trim();
      const resolvedCategory =
        selectedCategory === CUSTOM_OPTION_VALUE
          ? customCategory.trim()
          : selectedCategory.trim();

      if (!name) {
        toast.error("Veuillez saisir le nom du produit.");
        return;
      }
      if (!resolvedCategory) {
        toast.error("Veuillez préciser le nom de votre catégorie personnalisée.");
        return;
      }

      const price = parseInt(formData.get("price") as string) || 0;
      const purchasePriceRaw = formData.get("purchasePrice") as string;
      const purchasePrice = purchasePriceRaw ? parseInt(purchasePriceRaw) : undefined;
      const barcode = (formData.get("barcode") as string || "").trim() || undefined;
      const imageUrl = (formData.get("imageUrl") as string || "").trim() || undefined;
      
      const stock = qty;
      const newProduct: Product = {
        id: crypto.randomUUID(),
        name,
        category: resolvedCategory,
        stock,
        price,
        purchasePrice,
        barcode,
        imageUrl,
        status: computeStockStatus(stock),
        createdAt: Date.now(),
        locationId: activeLocationId || undefined,
        syncStatus: "pending",
      };
      
      const newProductId = await db.products.add(newProduct) as string;
      
      await db.movements.add({
        id: crypto.randomUUID(),
        productId: newProductId,
        productName: name,
        type: movementType,
        quantity: qty,
        motif: "Création de produit",
        date: new Date(dateInput).toISOString(),
        timestamp: Date.now(),
        user: getCachedUserDisplayName(),
        locationId: activeLocationId || undefined,
        syncStatus: "pending",
      });
      toast.success(`Produit "${name}" (${resolvedCategory}) ajouté et synchronisé !`);
      
    } else if (selectedMovementProductId === NEW_PRODUCT_OPTION_VALUE) {
      // Création directe d'un produit personnalisé depuis "Nouveau Mouvement" -> "Autre"
      const name = (formData.get("inline_name") as string || "").trim();
      const resolvedCategory =
        inlineCategory === CUSTOM_OPTION_VALUE
          ? inlineCustomCategory.trim()
          : inlineCategory.trim();
      const price = parseInt(formData.get("inline_price") as string) || 0;
      const purchasePriceRaw = formData.get("inline_purchasePrice") as string;
      const purchasePrice = purchasePriceRaw ? parseInt(purchasePriceRaw) : undefined;

      if (!name) {
        toast.error("Veuillez saisir le nom du nouveau produit.");
        return;
      }
      if (!resolvedCategory) {
        toast.error("Veuillez préciser la catégorie personnalisée.");
        return;
      }

      const initialStock = movementType === "in" ? qty : 0;
      const newProductId = crypto.randomUUID();
      await db.products.add({
        id: newProductId,
        name,
        category: resolvedCategory,
        stock: initialStock,
        price,
        purchasePrice,
        status: computeStockStatus(initialStock),
        createdAt: Date.now(),
        locationId: activeLocationId || undefined,
        syncStatus: "pending",
      });

      await db.movements.add({
        id: crypto.randomUUID(),
        productId: newProductId,
        productName: name,
        type: movementType,
        quantity: qty,
        motif: resolvedMotif || (movementType === "in" ? "Création & Entrée de stock" : "Sortie de stock"),
        date: new Date(dateInput).toISOString(),
        timestamp: Date.now(),
        user: getCachedUserDisplayName(),
        locationId: activeLocationId || undefined,
        syncStatus: "pending",
      });
      toast.success(`Nouveau produit "${name}" créé et mouvement enregistré !`);
    } else {
      const productId = selectedMovementProductId;
      const product = products.find(p => p.id === productId);
      if (!product) {
        toast.error("Veuillez sélectionner un produit.");
        return;
      }
      const newStock = movementType === "in" ? product.stock + qty : Math.max(0, product.stock - qty);
      
      await db.products.update(productId, {
        stock: newStock,
        status: computeStockStatus(newStock),
        syncStatus: "pending",
      });
      
      await db.movements.add({
        id: crypto.randomUUID(),
        productId: product.id!,
        productName: product.name,
        type: movementType,
        quantity: qty,
        motif: resolvedMotif || (movementType === "in" ? "Entrée de stock" : "Sortie de stock"),
        date: new Date(dateInput).toISOString(),
        timestamp: Date.now(),
        user: getCachedUserDisplayName(),
        locationId: activeLocationId || undefined,
        syncStatus: "pending",
      });
      toast.success(`Mouvement enregistré pour "${product.name}"`);
    }
    
    setIsModalOpen(false);
  };

  const handleEditProduct = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingProduct || !editingProduct.id) return;
    
    const formData = new FormData(e.currentTarget);
    const name = (formData.get("name") as string || "").trim();
    const resolvedCategory =
      editCategory === CUSTOM_OPTION_VALUE
        ? editCustomCategory.trim()
        : editCategory.trim();

    if (!resolvedCategory) {
      toast.error("Veuillez préciser le nom de votre catégorie personnalisée.");
      return;
    }

    const price = parseInt(formData.get("price") as string) || 0;
    const purchasePriceRaw = formData.get("purchasePrice") as string;
    const purchasePrice = purchasePriceRaw ? parseInt(purchasePriceRaw) : undefined;
    const barcode = (formData.get("barcode") as string || "").trim() || undefined;
    const stock = parseInt(formData.get("stock") as string);
    const newStock = isNaN(stock) ? editingProduct.stock : stock;
    
    await db.products.update(editingProduct.id, {
      name,
      category: resolvedCategory,
      price,
      purchasePrice,
      barcode,
      stock: newStock,
      status: computeStockStatus(newStock),
      syncStatus: "pending",
    });
    
    // Log adjustment if stock changed
    if (newStock !== editingProduct.stock) {
      const diff = newStock - editingProduct.stock;
      await db.movements.add({
        id: crypto.randomUUID(),
        productId: editingProduct.id,
        productName: name,
        type: diff > 0 ? "in" : "out",
        quantity: Math.abs(diff),
        motif: "Ajustement manuel du stock",
        date: new Date().toISOString(),
        timestamp: Date.now(),
        user: getCachedUserDisplayName(),
        locationId: activeLocationId || undefined,
        syncStatus: "pending",
      });
    }
    
    toast.success(`Produit "${name}" mis à jour !`);
    setEditingProduct(null);
  };

  const handleDeleteProduct = async () => {
    if (!editingProduct || !editingProduct.id) return;
    if (confirm("Êtes-vous sûr de vouloir supprimer ce produit ?")) {
      await deleteProductOfflineSafe(editingProduct.id);
      toast.success("Produit supprimé.");
      setEditingProduct(null);
    }
  };

  return (
    <>
      <div className="space-y-6 animate-in fade-in duration-500 relative">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Inventaire & Mouvements</h2>
            <p className="text-slate-500">Gérez vos produits et enregistrez les entrées/sorties de stock.</p>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={openNewProductModal}
              className="flex items-center gap-2 bg-white text-slate-700 border border-slate-200 px-4 py-2.5 rounded-xl font-medium shadow-sm hover:bg-slate-50 transition-all active:scale-95"
            >
              <Plus className="w-5 h-5" />
              <span className="hidden sm:inline">Nouveau Produit</span>
              <span className="sm:hidden">Produit</span>
            </button>
            <button 
              onClick={openNewMovementModal}
              className="flex items-center gap-2 bg-brand-dark text-white px-4 py-2.5 rounded-xl font-medium shadow-sm hover:bg-slate-800 hover:shadow-md transition-all active:scale-95"
            >
              <ArrowDownRight className="w-5 h-5" />
              <span className="hidden sm:inline">Nouveau Mouvement</span>
              <span className="sm:hidden">Mouvement</span>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-visible">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-4 justify-between items-center bg-slate-50/50">
            
            {/* Search */}
            <div className="relative w-full sm:max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400" />
              <input 
                type="text" 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un produit, une catégorie..." 
                className="w-full pl-10 pr-10 py-2 border-0 ring-1 ring-inset ring-slate-200 rounded-xl focus:ring-2 focus:ring-brand-blue bg-white outline-none transition-shadow"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            
            {/* Filter */}
            <div className="relative w-full sm:w-auto">
              <button 
                onClick={() => setIsFilterOpen(!isFilterOpen)}
                className="flex items-center gap-2 text-slate-700 bg-white border border-slate-200 px-4 py-2 rounded-xl hover:bg-slate-50 hover:border-slate-300 transition-all w-full sm:w-auto justify-center font-medium"
              >
                <Filter className="w-4 h-4" />
                {activeFilter !== "Tous" || activeCategoryFilter !== "Toutes"
                  ? `Filtres (${[activeFilter !== "Tous" ? activeFilter : null, activeCategoryFilter !== "Toutes" ? activeCategoryFilter : null].filter(Boolean).join(" · ")})`
                  : "Filtres"}
              </button>

              {isFilterOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 max-h-80 overflow-y-auto bg-white rounded-xl shadow-lg border border-slate-100 py-2 z-20 animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">État du stock</div>
                  {["Tous", "En stock", "Stock Faible", "Rupture"].map((filter) => (
                    <button
                      key={filter}
                      onClick={() => {
                        setActiveFilter(filter);
                        setIsFilterOpen(false);
                      }}
                      className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-50 transition-colors ${
                        activeFilter === filter ? "text-brand-blue font-medium bg-brand-blue/5" : "text-slate-700"
                      }`}
                    >
                      {filter}
                    </button>
                  ))}
                  {usedCategories.length > 0 && (
                    <>
                      <div className="my-1.5 border-t border-slate-100" />
                      <div className="px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">Catégorie</div>
                      <button
                        onClick={() => {
                          setActiveCategoryFilter("Toutes");
                          setIsFilterOpen(false);
                        }}
                        className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-50 transition-colors ${
                          activeCategoryFilter === "Toutes" ? "text-brand-blue font-medium bg-brand-blue/5" : "text-slate-700"
                        }`}
                      >
                        Toutes les catégories
                      </button>
                      {usedCategories.map((cat) => (
                        <button
                          key={cat}
                          onClick={() => {
                            setActiveCategoryFilter(cat);
                            setIsFilterOpen(false);
                          }}
                          className={`w-full text-left px-4 py-2 text-sm hover:bg-slate-50 transition-colors truncate ${
                            activeCategoryFilter === cat ? "text-brand-blue font-medium bg-brand-blue/5" : "text-slate-700"
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Quick Stock Status Pills */}
          <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-2 bg-white">
            {(["Tous", "En stock", "Stock Faible", "Rupture"] as const).map((status) => {
              const count =
                status === "Tous"
                  ? products.length
                  : status === "En stock"
                  ? products.filter((p) => p.stock > 0).length
                  : status === "Stock Faible"
                  ? products.filter((p) => p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD).length
                  : products.filter((p) => p.stock <= 0).length;
              const isActive = activeFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setActiveFilter(status)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-all flex items-center gap-1.5 ${
                    isActive
                      ? "bg-slate-900 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {status}
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                      isActive ? "bg-white/20 text-white" : "bg-white text-slate-700"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
            {activeCategoryFilter !== "Toutes" && (
              <button
                type="button"
                onClick={() => setActiveCategoryFilter("Toutes")}
                className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-brand-blue border border-blue-200 flex items-center gap-1 hover:bg-blue-100 transition-colors"
              >
                {activeCategoryFilter}
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Table */}
          <div className="overflow-x-auto min-h-[300px]">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-100">
                <tr>
                  <th className="px-6 py-4">Produit</th>
                  <th className="px-6 py-4">Catégorie & Code</th>
                  <th className="px-6 py-4 text-right">En Stock</th>
                  <th className="px-6 py-4 text-right">Prix Unitaire</th>
                  <th className="px-6 py-4 text-center">Statut</th>
                  <th className="px-6 py-4"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                      <div className="flex flex-col items-center justify-center">
                        <Package className="w-12 h-12 text-slate-300 mb-3" />
                        <p className="text-base font-medium text-slate-900">Aucun produit trouvé</p>
                        <p className="text-sm mt-1">Modifiez vos filtres ou votre recherche.</p>
                        <button 
                          onClick={() => { setSearchQuery(""); setActiveFilter("Tous"); setActiveCategoryFilter("Toutes"); }}
                          className="mt-4 text-brand-blue hover:underline font-medium"
                        >
                          Réinitialiser
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50 transition-colors group">
                      <td className="px-6 py-4 font-medium text-slate-900">
                        <div className="flex items-center gap-3">
                          <span className="truncate max-w-[150px] sm:max-w-xs block">{item.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col gap-1">
                          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600 w-fit">
                            {item.category}
                          </span>
                          {item.barcode && (
                            <span className="text-xs text-slate-400 flex items-center gap-1">
                              <Barcode className="w-3 h-3" />
                              {item.barcode}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right font-bold text-slate-900">
                        {item.stock}
                      </td>
                      <td className="px-6 py-4 text-right">
                        {item.price.toLocaleString()} FCFA
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${
                          item.stock === 0 
                            ? "bg-red-50 text-red-700 ring-red-600/20" 
                            : item.stock <= 10
                            ? "bg-orange-50 text-orange-700 ring-orange-600/20"
                            : "bg-green-50 text-green-700 ring-green-600/20"
                        }`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <button 
                          onClick={() => openEditModal(item)}
                          className="text-brand-blue bg-brand-blue/10 border border-brand-blue/20 sm:border-transparent sm:bg-transparent hover:bg-brand-blue/10 px-4 py-2 sm:px-3 sm:py-1.5 rounded-lg text-sm font-semibold sm:font-medium transition-colors shadow-sm sm:shadow-none"
                        >
                          Gérer
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="p-4 border-t border-slate-100 bg-slate-50 text-sm text-slate-500 text-center flex items-center justify-between">
            <span>Affichage de {filteredProducts.length} produit(s)</span>
            <span className="hidden sm:inline">Fin de la liste</span>
          </div>
        </div>
      </div>

      {/* Main Form Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setIsModalOpen(false)}></div>
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-6 border-b border-slate-100 bg-white sticky top-0 z-10 shrink-0">
              <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                {isCreatingNewProduct ? (
                  <><Package className="w-5 h-5 text-brand-blue" />
                  Nouveau Produit</>
                ) : (
                  <><ArrowDownRight className="w-5 h-5 text-brand-green" />
                  Nouveau Mouvement</>
                )}
              </h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-2 rounded-full hover:bg-slate-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {/* Modal Body */}
            <div className="p-6 overflow-y-auto">
              <form onSubmit={handleAddMovement} className="space-y-6">
                {isCreatingNewProduct ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    {/* Left Column */}
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700 flex justify-between">
                          Nom du produit <span className="text-red-500">*</span>
                        </label>
                        <input name="name" required type="text" placeholder="Ex: Riz parfumé (Sac 50kg)" className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none" />
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700">Catégorie</label>
                        <div className="relative">
                          <select
                            name="category"
                            value={selectedCategory}
                            onChange={(e) => {
                              setSelectedCategory(e.target.value);
                              if (e.target.value !== CUSTOM_OPTION_VALUE) setCustomCategory("");
                            }}
                            className="w-full px-4 py-3 pr-10 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none appearance-none cursor-pointer"
                          >
                            {availableCategories.map((cat) => (
                              <option key={cat} value={cat}>{cat}</option>
                            ))}
                            <option value={CUSTOM_OPTION_VALUE}>Autre (Personnaliser...)</option>
                          </select>
                          <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none">
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          </div>
                        </div>
                        {selectedCategory === CUSTOM_OPTION_VALUE && (
                          <div className="pt-1 animate-in fade-in slide-in-from-top-1 duration-200">
                            <input
                              name="customCategory"
                              type="text"
                              required
                              autoFocus
                              value={customCategory}
                              onChange={(e) => setCustomCategory(e.target.value)}
                              placeholder="Précisez la catégorie (Ex: Pièces auto, Pressing...)"
                              className="w-full px-4 py-2.5 rounded-xl border-0 ring-2 ring-inset ring-brand-blue/40 focus:ring-2 focus:ring-brand-blue bg-blue-50/30 text-slate-900 placeholder:text-slate-400 outline-none text-sm"
                            />
                          </div>
                        )}
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700">Code-barres</label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Barcode className="w-4 h-4 text-slate-400" />
                          </div>
                          <input name="barcode" type="text" placeholder="Ex: 37000000000" className="w-full pl-9 pr-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none" />
                        </div>
                      </div>
                    </div>

                    {/* Right Column */}
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700 flex justify-between">
                          Prix unitaire (FCFA) <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <input name="price" required type="number" min="0" placeholder="0" className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none pr-12" />
                          <div className="absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none">
                            <span className="text-slate-400 text-sm font-medium">FCFA</span>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700 flex justify-between">
                          Prix d'achat (FCFA)
                          <span className="text-xs text-slate-400 font-normal">Optionnel</span>
                        </label>
                        <div className="relative">
                          <input name="purchasePrice" type="number" min="0" placeholder="0" className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none pr-12" />
                          <div className="absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none">
                            <span className="text-slate-400 text-sm font-medium">FCFA</span>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700 flex justify-between">
                          Quantité initiale <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Plus className="w-4 h-4 text-slate-400" />
                          </div>
                          <input name="quantity" required type="number" min="0" placeholder="0" className="w-full pl-9 pr-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none" />
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-sm font-semibold text-slate-700 flex justify-between">
                        Produit concerné <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <select
                          name="product_id"
                          required
                          value={selectedMovementProductId}
                          onChange={(e) => setSelectedMovementProductId(e.target.value)}
                          className="w-full px-4 py-3 pr-10 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none appearance-none cursor-pointer"
                        >
                          <option value="" disabled>Sélectionnez un produit...</option>
                          {products.map(p => (
                            <option key={p.id} value={p.id}>{p.name} ({p.stock} en stock)</option>
                          ))}
                          <option value={NEW_PRODUCT_OPTION_VALUE}>+ Autre (Ajouter un nouveau produit...)</option>
                        </select>
                        <div className="absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none">
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        </div>
                      </div>
                    </div>

                    {selectedMovementProductId === NEW_PRODUCT_OPTION_VALUE && (
                      <div className="p-4 rounded-xl bg-blue-50/50 border border-brand-blue/20 space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
                        <div className="flex items-center gap-2 text-xs font-semibold text-brand-blue uppercase tracking-wider">
                          <Sparkles className="w-3.5 h-3.5" />
                          Nouveau produit personnalisé
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-slate-700">
                              Nom du produit <span className="text-red-500">*</span>
                            </label>
                            <input
                              name="inline_name"
                              required
                              autoFocus
                              type="text"
                              placeholder="Ex: Savon noir artisanal"
                              className="w-full px-3.5 py-2.5 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none text-sm"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-slate-700">Catégorie</label>
                            <div className="relative">
                              <select
                                value={inlineCategory}
                                onChange={(e) => {
                                  setInlineCategory(e.target.value);
                                  if (e.target.value !== CUSTOM_OPTION_VALUE) setInlineCustomCategory("");
                                }}
                                className="w-full px-3.5 py-2.5 pr-9 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none appearance-none text-sm cursor-pointer"
                              >
                                {availableCategories.map((cat) => (
                                  <option key={cat} value={cat}>{cat}</option>
                                ))}
                                <option value={CUSTOM_OPTION_VALUE}>Autre (Personnaliser...)</option>
                              </select>
                              <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                                <ChevronDown className="w-4 h-4 text-slate-400" />
                              </div>
                            </div>
                          </div>
                        </div>
                        {inlineCategory === CUSTOM_OPTION_VALUE && (
                          <input
                            name="inline_customCategory"
                            required
                            type="text"
                            value={inlineCustomCategory}
                            onChange={(e) => setInlineCustomCategory(e.target.value)}
                            placeholder="Précisez votre catégorie personnalisée..."
                            className="w-full px-3.5 py-2.5 rounded-xl border-0 ring-2 ring-inset ring-brand-blue/40 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none text-sm"
                          />
                        )}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-slate-700">
                              Prix unitaire (FCFA) <span className="text-red-500">*</span>
                            </label>
                            <input
                              name="inline_price"
                              required
                              type="number"
                              min="0"
                              placeholder="Ex: 1500"
                              className="w-full px-3.5 py-2.5 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none text-sm"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-slate-700">Prix d&apos;achat (optionnel)</label>
                            <input
                              name="inline_purchasePrice"
                              type="number"
                              min="0"
                              placeholder="0"
                              className="w-full px-3.5 py-2.5 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700">Type de mouvement</label>
                        <div className="relative">
                          <select
                            value={movementType}
                            onChange={(e) => {
                              const nextType = e.target.value as "in" | "out";
                              setMovementType(nextType);
                              if (selectedMotif !== CUSTOM_OPTION_VALUE) setSelectedMotif("");
                            }}
                            className="w-full px-4 py-3 pr-10 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none appearance-none font-medium cursor-pointer"
                          >
                            <option value="in">Entrée (+)</option>
                            <option value="out">Sortie (-)</option>
                          </select>
                          <div className="absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none">
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          </div>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700 flex justify-between">
                          Quantité <span className="text-red-500">*</span>
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            {movementType === "in" ? <ArrowDownRight className="w-4 h-4 text-brand-green" /> : <ArrowUpRight className="w-4 h-4 text-brand-red" />}
                          </div>
                          <input name="quantity" required type="number" min="1" placeholder="Ex: 50" className="w-full pl-9 pr-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none font-bold" />
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700">Date du mouvement</label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Calendar className="w-4 h-4 text-slate-400" />
                          </div>
                          <input name="date" required type="date" defaultValue={new Date().toISOString().split('T')[0]} className="w-full pl-9 pr-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none" />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <label className="text-sm font-semibold text-slate-700">Motif</label>
                        <div className="relative">
                          <select
                            name="motif"
                            value={selectedMotif}
                            onChange={(e) => {
                              setSelectedMotif(e.target.value);
                              if (e.target.value !== CUSTOM_OPTION_VALUE) setCustomMotif("");
                            }}
                            className="w-full px-4 py-3 pr-10 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none appearance-none cursor-pointer"
                          >
                            <option value="">Sélectionnez un motif (optionnel)...</option>
                            {DEFAULT_MOVEMENT_MOTIFS[movementType].map((m) => (
                              <option key={m} value={m}>{m}</option>
                            ))}
                            <option value={CUSTOM_OPTION_VALUE}>Autre (Personnaliser...)</option>
                          </select>
                          <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none">
                            <ChevronDown className="w-4 h-4 text-slate-400" />
                          </div>
                        </div>
                        {selectedMotif === CUSTOM_OPTION_VALUE && (
                          <input
                            name="customMotif"
                            required
                            autoFocus
                            type="text"
                            value={customMotif}
                            onChange={(e) => setCustomMotif(e.target.value)}
                            placeholder="Précisez votre motif..."
                            className="w-full px-4 py-2.5 rounded-xl border-0 ring-2 ring-inset ring-brand-blue/40 focus:ring-2 focus:ring-brand-blue bg-blue-50/30 text-slate-900 outline-none text-sm animate-in fade-in slide-in-from-top-1 duration-200"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Modal Footer inside form to trigger submit */}
                <div className="pt-6 mt-6 border-t border-slate-100 flex gap-3 sticky bottom-0 bg-white">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 px-4 py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium transition-colors">
                    Annuler
                  </button>
                  <button type="submit" className={`flex-1 px-4 py-3.5 text-white rounded-xl font-medium transition-colors shadow-sm flex justify-center items-center gap-2 ${
                    isCreatingNewProduct ? "bg-brand-dark hover:bg-slate-800" : (movementType === "in" ? "bg-brand-green hover:bg-brand-green/90" : "bg-brand-red hover:bg-brand-red/90")
                  }`}>
                    <Check className="w-5 h-5" />
                    {isCreatingNewProduct ? "Enregistrer le produit" : "Valider le mouvement"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Form Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setEditingProduct(null)}></div>
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between p-6 border-b border-slate-100 bg-white shrink-0">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Edit className="w-5 h-5 text-brand-blue" />
                Modifier: {editingProduct.name}
              </h3>
              <button type="button" onClick={() => setEditingProduct(null)} className="text-slate-400 hover:text-slate-600 p-2 rounded-full hover:bg-slate-100 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleEditProduct} className="p-6 space-y-4 overflow-y-auto">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700">Nom du produit</label>
                <input name="name" defaultValue={editingProduct.name} required type="text" className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700">Catégorie</label>
                <div className="relative">
                  <select
                    name="category"
                    value={editCategory}
                    onChange={(e) => {
                      setEditCategory(e.target.value);
                      if (e.target.value !== CUSTOM_OPTION_VALUE) setEditCustomCategory("");
                    }}
                    className="w-full px-4 py-3 pr-10 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none appearance-none cursor-pointer"
                  >
                    {availableCategories.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                    <option value={CUSTOM_OPTION_VALUE}>Autre (Personnaliser...)</option>
                  </select>
                  <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none">
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </div>
                </div>
                {editCategory === CUSTOM_OPTION_VALUE && (
                  <input
                    name="editCustomCategory"
                    type="text"
                    required
                    autoFocus
                    value={editCustomCategory}
                    onChange={(e) => setEditCustomCategory(e.target.value)}
                    placeholder="Précisez votre catégorie personnalisée..."
                    className="w-full px-4 py-2.5 rounded-xl border-0 ring-2 ring-inset ring-brand-blue/40 focus:ring-2 focus:ring-brand-blue bg-blue-50/30 text-slate-900 outline-none text-sm animate-in fade-in slide-in-from-top-1 duration-200"
                  />
                )}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700">Prix unitaire (FCFA)</label>
                <div className="relative">
                  <input name="price" defaultValue={editingProduct.price} required type="number" min="0" className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none pr-12" />
                  <div className="absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none">
                    <span className="text-slate-400 text-sm font-medium">FCFA</span>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700 flex justify-between">
                  Prix d'achat (FCFA)
                </label>
                <div className="relative">
                  <input name="purchasePrice" defaultValue={editingProduct.purchasePrice || ""} type="number" min="0" placeholder="0" className="w-full px-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none pr-12" />
                  <div className="absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none">
                    <span className="text-slate-400 text-sm font-medium">FCFA</span>
                  </div>
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700">Code-barres</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Barcode className="w-4 h-4 text-slate-400" />
                  </div>
                  <input name="barcode" defaultValue={editingProduct.barcode || ""} type="text" placeholder="Ex: 37000000000" className="w-full pl-9 pr-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none" />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-slate-700">Quantité en stock</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Plus className="w-4 h-4 text-slate-400" />
                  </div>
                  <input name="stock" defaultValue={editingProduct.stock} type="number" min="0" placeholder="0" className="w-full pl-9 pr-4 py-3 rounded-xl border-0 ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue bg-white text-slate-900 outline-none" />
                </div>
              </div>

              <div className="pt-4 flex flex-col sm:flex-row gap-3">
                <button type="button" onClick={handleDeleteProduct} className="flex items-center justify-center gap-2 px-4 py-3 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl font-medium transition-colors">
                  <Trash2 className="w-4 h-4" />
                  <span className="sm:hidden">Supprimer</span>
                </button>
                <div className="flex gap-3 flex-1">
                  <button type="button" onClick={() => setEditingProduct(null)} className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-medium transition-colors">
                    Annuler
                  </button>
                  <button type="submit" className="flex-1 px-4 py-3 bg-brand-dark text-white rounded-xl font-medium hover:bg-slate-800 transition-colors shadow-sm flex justify-center items-center">
                    Mettre à jour
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Chargement...</div>}>
      <ProductsContent />
    </Suspense>
  );
}
