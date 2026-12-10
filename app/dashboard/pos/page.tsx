"use client";

import { useState, useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, Product, SaleItem, Sale, computeStockStatus, setSuppressSyncTracking } from "@/lib/db";
import { getCachedUserDisplayName } from "@/lib/sync";
import { Receipt } from "@/components/dashboard/Receipt";
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  CheckCircle2,
  ReceiptText,
  Printer,
  ArrowRight,
  ArrowLeft,
  X,
  Wallet,
  CreditCard,
  Smartphone,
  Banknote,
  ChevronRight,
} from "lucide-react";
import { useLocation } from "@/lib/contexts/LocationContext";
import { CUSTOM_OPTION_VALUE } from "@/lib/customOptions";
import { toast } from "sonner";

export default function POSPage() {
  const { activeLocationId } = useLocation();

  const allProducts =
    useLiveQuery(() => {
      if (activeLocationId) {
        return db.products.where("locationId").equals(activeLocationId).toArray();
      }
      return [];
    }, [activeLocationId]) || [];

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Toutes");
  const [cart, setCart] = useState<SaleItem[]>([]);
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [showSuccess, setShowSuccess] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>("Espèces");
  const [customPaymentMethod, setCustomPaymentMethod] = useState<string>("");
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [lastSale, setLastSale] = useState<Sale | null>(null);

  // Catégories disponibles pour filtrage rapide
  const categories = useMemo(() => {
    const set = new Set<string>();
    allProducts.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    return ["Toutes", ...Array.from(set).sort((a, b) => a.localeCompare(b, "fr"))];
  }, [allProducts]);

  // Map produit -> quantité déjà dans le panier (pour badge instantané sur les cartes)
  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    cart.forEach((item) => map.set(item.productId, item.quantity));
    return map;
  }, [cart]);

  // Filtrage recherche + catégorie
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allProducts.filter((p) => {
      const matchesCategory =
        selectedCategory === "Toutes" ||
        (p.category || "").toLowerCase() === selectedCategory.toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q));
      return matchesCategory && matchesSearch;
    });
  }, [allProducts, searchQuery, selectedCategory]);

  // Totaux panier
  const totalItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.total, 0);
  const discountAmount = Math.round((subtotal * discountPercent) / 100);
  const total = Math.max(0, subtotal - discountAmount);

  const handleAddToCart = (product: Product) => {
    if (product.stock <= 0 || showSuccess) return;

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        if (existing.quantity >= product.stock) {
          toast.info(`Stock maximum atteint pour "${product.name}" (${product.stock} dispo).`);
          return prev;
        }
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1, total: (item.quantity + 1) * item.price }
            : item
        );
      }

      return [
        ...prev,
        {
          productId: product.id!,
          productName: product.name,
          price: product.price,
          purchasePrice: product.purchasePrice,
          quantity: 1,
          total: product.price,
        },
      ];
    });
  };

  const handleUpdateQuantity = (productId: string, delta: number) => {
    const product = allProducts.find((p) => p.id === productId);
    if (!product) return;

    setCart((prev) => {
      return prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const newQty = item.quantity + delta;
          if (newQty <= 0) return null;
          if (newQty > product.stock) {
            toast.info(`Maximum disponible : ${product.stock}`);
            return item;
          }
          return { ...item, quantity: newQty, total: newQty * item.price };
        })
        .filter((x): x is SaleItem => x !== null);
    });
  };

  const handleSetQuantity = (productId: string, qty: number) => {
    const product = allProducts.find((p) => p.id === productId);
    if (!product || isNaN(qty) || qty < 1) return;

    setCart((prev) =>
      prev.map((item) => {
        if (item.productId !== productId) return item;
        const newQty = Math.min(qty, product.stock);
        return { ...item, quantity: newQty, total: newQty * item.price };
      })
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || isProcessing) return;
    const resolvedPaymentMethod =
      paymentMethod === CUSTOM_OPTION_VALUE
        ? customPaymentMethod.trim()
        : paymentMethod;

    if (!resolvedPaymentMethod) {
      toast.error("Veuillez préciser le mode de paiement personnalisé.");
      return;
    }

    setIsProcessing(true);

    try {
      const now = Date.now();
      const isoDate = new Date(now).toISOString();
      const saleId = crypto.randomUUID();

      let currentUserName = getCachedUserDisplayName();
      if (currentUserName === "Vendeur") {
        const members = await db.teamMembers.toArray();
        if (members.length > 0) currentUserName = members[0].name;
      }

      const newSale: Sale = {
        id: saleId,
        items: cart,
        subtotal,
        discount: discountAmount,
        total,
        date: isoDate,
        timestamp: now,
        user: currentUserName,
        locationId: activeLocationId || undefined,
        paymentMethod: resolvedPaymentMethod,
        syncStatus: "pending",
      };

      await db.transaction("rw", db.products, db.movements, db.sales, async () => {
        await db.sales.add(newSale);

        for (const item of cart) {
          const product = await db.products.get(item.productId);
          if (product) {
            const newStock = Math.max(0, product.stock - item.quantity);
            const newStatus = computeStockStatus(newStock);

            setSuppressSyncTracking(true);
            try {
              await db.products.update(item.productId, {
                stock: newStock,
                status: newStatus,
              });
            } finally {
              setSuppressSyncTracking(false);
            }

            await db.movements.add({
              id: crypto.randomUUID(),
              productId: item.productId,
              productName: item.productName,
              type: "out",
              quantity: item.quantity,
              motif: `Vente (Ticket #${saleId.split("-")[0].toUpperCase()})`,
              date: isoDate,
              timestamp: now,
              user: currentUserName,
              locationId: activeLocationId || undefined,
              syncStatus: "pending",
            });
          }
        }
      });

      setLastSale(newSale);
      setShowSuccess(true);
      setIsMobileCartOpen(true);
    } catch (error) {
      console.error("Failed to complete sale", error);
      toast.error("Une erreur est survenue lors de l'enregistrement de la vente.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleNewSale = () => {
    setCart([]);
    setDiscountPercent(0);
    setShowSuccess(false);
    setLastSale(null);
    setIsMobileCartOpen(false);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="flex flex-col lg:h-[calc(100vh-7.5rem)] lg:overflow-hidden print:h-auto print:overflow-visible -m-4 p-4 md:-m-6 md:p-6 lg:-m-8 lg:p-8">
      {/* Receipt Component (Hidden by default, shown when printing) */}
      {lastSale && (
        <Receipt
          saleId={lastSale.id}
          cart={lastSale.items}
          subtotal={lastSale.subtotal}
          discount={lastSale.discount}
          total={lastSale.total}
          date={lastSale.date}
          user={lastSale.user}
          paymentMethod={lastSale.paymentMethod}
        />
      )}

      {/* Header bar */}
      <div className="mb-3 lg:mb-4 shrink-0 print:hidden flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl lg:text-2xl font-bold tracking-tight text-slate-900">Caisse</h2>
          <p className="text-xs sm:text-sm text-slate-500">
            Sélectionnez vos produits et encaissez rapidement.
          </p>
        </div>

        {/* Mobile quick button to open Ticket directly */}
        <button
          type="button"
          onClick={() => setIsMobileCartOpen(true)}
          className={`lg:hidden inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold shadow-sm transition-all ${
            cart.length > 0
              ? "bg-brand-dark text-white hover:bg-slate-800"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          <ReceiptText className="w-4 h-4" />
          <span>Ticket</span>
          {totalItemsCount > 0 && (
            <span className="bg-brand-blue text-white text-[11px] font-extrabold px-1.5 py-0.5 rounded-full min-w-[20px] text-center">
              {totalItemsCount}
            </span>
          )}
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 lg:gap-6 flex-1 min-h-0 print:hidden">
        {/* ============================================================
            LEFT SIDE: PRODUCTS CATALOG (100% full screen on mobile!)
           ============================================================ */}
        <div className="flex-1 flex flex-col bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden min-h-[60vh] lg:min-h-0">
          {/* Search + Category pills */}
          <div className="p-3 sm:p-4 border-b border-slate-100 shrink-0 space-y-2.5 bg-white">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 sm:h-5 sm:w-5 text-slate-400" />
              <input
                type="text"
                placeholder="Rechercher un produit ou scanner un code-barres..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-9 py-2.5 sm:py-3 bg-slate-50 border-0 ring-1 ring-inset ring-slate-200 rounded-xl focus:ring-2 focus:ring-brand-blue text-sm text-slate-900 placeholder:text-slate-400 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                  aria-label="Effacer la recherche"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {categories.length > 2 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 hide-scrollbar">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                      selectedCategory === cat
                        ? "bg-slate-900 text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Grid */}
          <div
            className={`flex-1 overflow-y-auto p-3 sm:p-4 bg-slate-50/60 ${
              cart.length > 0 ? "pb-24 lg:pb-4" : "pb-6 lg:pb-4"
            }`}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3 sm:gap-4">
              {filteredProducts.map((product) => {
                const qtyInCart = cartQtyMap.get(product.id) || 0;
                const isSelected = qtyInCart > 0;
                const isOutOfStock = product.stock <= 0;

                return (
                  <div
                    key={product.id}
                    onClick={() => !isOutOfStock && handleAddToCart(product)}
                    role="button"
                    tabIndex={isOutOfStock ? -1 : 0}
                    onKeyDown={(e) => {
                      if ((e.key === "Enter" || e.key === " ") && !isOutOfStock) {
                        e.preventDefault();
                        handleAddToCart(product);
                      }
                    }}
                    className={`flex flex-col rounded-2xl text-left border transition-all overflow-hidden select-none ${
                      isOutOfStock || showSuccess
                        ? "bg-slate-50 border-slate-100 opacity-60 cursor-not-allowed"
                        : isSelected
                        ? "bg-white border-brand-blue ring-2 ring-brand-blue/15 shadow-sm cursor-pointer"
                        : "bg-white border-slate-200/90 hover:border-brand-blue hover:shadow-md cursor-pointer group active:scale-[0.98]"
                    }`}
                  >
                    <div className="p-3.5 sm:p-4 flex flex-col flex-1 w-full relative gap-2">
                      {/* Top row: Category + Selected Qty or Out-of-stock badge */}
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider line-clamp-1">
                          {product.category}
                        </span>
                        {isOutOfStock ? (
                          <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0">
                            Épuisé
                          </span>
                        ) : isSelected ? (
                          <span className="bg-brand-blue text-white px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 shadow-sm">
                            ×{qtyInCart}
                          </span>
                        ) : null}
                      </div>

                      {/* Product Name */}
                      <h3 className="font-bold text-sm sm:text-[15px] text-slate-900 leading-snug group-hover:text-brand-blue transition-colors line-clamp-2 min-h-[2.4rem]">
                        {product.name}
                      </h3>

                      {/* Price & Stock */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 w-full mt-auto pt-1">
                        <div className="font-black text-base sm:text-lg text-brand-dark leading-tight whitespace-nowrap">
                          {product.price.toLocaleString("fr-FR")}{" "}
                          <span className="text-[11px] font-bold text-slate-500">FCFA</span>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap ${
                            product.stock > 5
                              ? "bg-emerald-50 text-emerald-700"
                              : product.stock > 0
                              ? "bg-orange-50 text-orange-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {product.stock} dispo
                        </span>
                      </div>

                      {/* Inline quick +/- stepper directly on card when already selected */}
                      {isSelected && !showSuccess && (
                        <div
                          className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(product.id, -1)}
                            className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-red-50 hover:text-red-600 text-slate-700 flex items-center justify-center transition-colors"
                            aria-label="Réduire la quantité"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <span className="text-xs font-bold text-brand-blue">
                            {qtyInCart} dans le ticket
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(product.id, 1)}
                            disabled={qtyInCart >= product.stock}
                            className="w-8 h-8 rounded-lg bg-brand-blue/10 hover:bg-brand-blue hover:text-white text-brand-blue flex items-center justify-center transition-colors disabled:opacity-30"
                            aria-label="Augmenter la quantité"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredProducts.length === 0 && (
              <div className="flex flex-col items-center justify-center py-14 text-slate-500 text-center">
                <ShoppingCart className="w-12 h-12 mb-3 text-slate-300" />
                <p className="font-medium text-slate-700">Aucun produit trouvé</p>
                <p className="text-xs text-slate-400 mt-1">
                  Modifiez votre recherche ou ajoutez des produits dans l&apos;inventaire.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* ============================================================
            MOBILE FLOATING CART BAR (clean bottom sticky bar, no MobileNavBar!)
           ============================================================ */}
        {cart.length > 0 && !isMobileCartOpen && !showSuccess && (
          <div className="lg:hidden fixed left-4 right-4 md:left-[17rem] bottom-4 z-40 animate-in fade-in slide-in-from-bottom-3 duration-200">
            <button
              type="button"
              onClick={() => setIsMobileCartOpen(true)}
              className="w-full bg-brand-dark hover:bg-slate-800 text-white rounded-2xl px-4 py-3.5 shadow-xl shadow-slate-900/25 flex items-center justify-between gap-3 active:scale-[0.98] transition-all border border-slate-700/60"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-brand-blue text-white flex items-center justify-center font-extrabold text-sm shrink-0">
                  {totalItemsCount}
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[11px] text-slate-300 font-medium leading-tight">
                    {cart.length} produit{cart.length > 1 ? "s" : ""} sélectionné
                    {cart.length > 1 ? "s" : ""}
                  </p>
                  <p className="text-base font-black tracking-tight leading-tight">
                    {total.toLocaleString("fr-FR")} FCFA
                  </p>
                </div>
              </div>
              <div className="inline-flex items-center gap-1 bg-white/10 px-3 py-1.5 rounded-xl text-xs font-bold shrink-0">
                <span>Voir le ticket</span>
                <ChevronRight className="w-4 h-4" />
              </div>
            </button>
          </div>
        )}

        {/* ============================================================
            RIGHT SIDE (Desktop) / FULL-SCREEN SHEET (Mobile): TICKET DE CAISSE
           ============================================================ */}
        <div
          className={`${
            isMobileCartOpen
              ? "fixed inset-0 z-[60] flex flex-col bg-white animate-in slide-in-from-bottom-4 duration-200"
              : "hidden"
          } lg:static lg:z-10 lg:flex lg:w-[420px] xl:w-[450px] lg:flex-col lg:bg-white lg:rounded-2xl lg:shadow-sm lg:border lg:border-slate-200/80 lg:overflow-hidden lg:shrink-0 lg:min-h-0`}
        >
          {/* Ticket Header */}
          <div className="px-4 py-3.5 lg:px-5 lg:py-4 border-b border-slate-800/10 bg-brand-dark text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              {!showSuccess && (
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(false)}
                  className="lg:hidden p-1.5 -ml-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label="Retour aux produits"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              )}
              <ReceiptText className="w-5 h-5 text-blue-300" />
              <h3 className="font-bold text-base lg:text-lg">
                Ticket de caisse
                {totalItemsCount > 0 && !showSuccess && (
                  <span className="ml-2 text-xs font-bold px-2 py-0.5 rounded-full bg-white/15 text-blue-100">
                    {totalItemsCount}
                  </span>
                )}
              </h3>
            </div>

            <div className="flex items-center gap-2">
              {cart.length > 0 && !showSuccess && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs font-semibold px-2.5 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                >
                  Vider
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsMobileCartOpen(false)}
                className="lg:hidden p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Fermer le ticket"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Ticket Items Body — ALWAYS spacious & crystal-clear */}
          <div className="flex-1 overflow-y-auto p-4 bg-slate-50/40 min-h-0">
            {showSuccess ? (
              <div className="flex flex-col items-center justify-center h-full min-h-[320px] text-center animate-in fade-in zoom-in duration-300 px-4">
                <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-4">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <h4 className="text-2xl font-bold text-slate-900 mb-1">Vente validée !</h4>
                <p className="text-sm text-slate-500 mb-2">
                  Encaissement de{" "}
                  <strong className="text-slate-900">
                    {(lastSale?.total || 0).toLocaleString("fr-FR")} FCFA
                  </strong>{" "}
                  enregistré.
                </p>
                <p className="text-xs text-slate-400 mb-8">
                  Mode : {lastSale?.paymentMethod || "Espèces"}
                </p>

                <div className="w-full max-w-xs space-y-3">
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="w-full py-3.5 bg-slate-900 text-white rounded-xl font-semibold flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors shadow-sm"
                  >
                    <Printer className="w-5 h-5" />
                    Imprimer le ticket
                  </button>
                  <button
                    type="button"
                    onClick={handleNewSale}
                    className="w-full py-3.5 bg-brand-blue text-white rounded-xl font-semibold flex items-center justify-center gap-2 hover:bg-blue-600 transition-colors shadow-sm"
                  >
                    Nouvelle Vente
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ) : cart.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full min-h-[260px] text-slate-400 text-center px-6">
                <ShoppingCart className="w-14 h-14 mb-3 opacity-25" />
                <p className="font-semibold text-slate-600">Le panier est vide</p>
                <p className="text-xs mt-1 text-slate-400">
                  Touchez un produit dans la liste pour l&apos;ajouter au ticket.
                </p>
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(false)}
                  className="lg:hidden mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-blue text-white text-sm font-semibold"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Choisir des produits
                </button>
              </div>
            ) : (
              <div className="space-y-3 pb-2">
                {cart.map((item) => {
                  const prod = allProducts.find((p) => p.id === item.productId);
                  const maxStock = prod?.stock ?? item.quantity;

                  return (
                    <div
                      key={item.productId}
                      className="flex flex-col gap-3 p-3.5 bg-white rounded-2xl border border-slate-200/80 shadow-xs"
                    >
                      {/* Row 1: Full legible product name + unit price + remove button */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900 text-sm sm:text-[15px] leading-snug">
                            {item.productName}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {item.price.toLocaleString("fr-FR")} FCFA / unité
                            {prod ? ` • ${prod.stock} en stock` : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.productId)}
                          className="text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors p-1.5 rounded-lg shrink-0"
                          aria-label={`Retirer ${item.productName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Row 2: Large touch-friendly stepper + clear line subtotal */}
                      <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
                        <div className="inline-flex items-center bg-slate-50 rounded-xl border border-slate-200 p-0.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.productId, -1)}
                            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-white hover:text-red-600 transition-colors"
                            aria-label="Diminuer la quantité"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            max={maxStock}
                            value={item.quantity || ""}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === "") {
                                setCart((prev) =>
                                  prev.map((i) =>
                                    i.productId === item.productId ? { ...i, quantity: 0 } : i
                                  )
                                );
                              } else {
                                handleSetQuantity(item.productId, parseInt(val, 10));
                              }
                            }}
                            onBlur={() => {
                              if (item.quantity <= 0) handleSetQuantity(item.productId, 1);
                            }}
                            className="w-12 text-center font-bold text-slate-900 text-sm sm:text-base border-0 focus:ring-0 p-0 bg-transparent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.productId, 1)}
                            disabled={item.quantity >= maxStock}
                            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:bg-white hover:text-brand-blue disabled:opacity-30 transition-colors"
                            aria-label="Augmenter la quantité"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="text-right">
                          <p className="font-black text-slate-900 text-base">
                            {item.total.toLocaleString("fr-FR")} FCFA
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Mobile quick link to add more items */}
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(false)}
                  className="lg:hidden w-full py-2.5 border border-dashed border-slate-300 rounded-xl text-xs font-semibold text-slate-600 hover:bg-white hover:border-brand-blue hover:text-brand-blue transition-colors flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Ajouter d&apos;autres produits
                </button>
              </div>
            )}
          </div>

          {/* Ticket Footer: Compact & Clear Totals + Payment + Encaisser */}
          {!showSuccess && (
            <div className="p-4 lg:p-4 bg-white border-t border-slate-200/80 shrink-0 shadow-[0_-4px_16px_rgba(15,23,42,0.04)] z-10 space-y-3">
              {/* Totals + Remise */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs sm:text-sm text-slate-500">
                  <span>Sous-total</span>
                  <span className="font-semibold text-slate-700">
                    {subtotal.toLocaleString("fr-FR")} FCFA
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs sm:text-sm">
                  <span className="text-slate-500">Remise (%)</span>
                  <div className="flex items-center gap-2">
                    {discountPercent > 0 && (
                      <span className="text-xs font-semibold text-orange-600">
                        -{discountAmount.toLocaleString("fr-FR")} F
                      </span>
                    )}
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={discountPercent}
                      onChange={(e) =>
                        setDiscountPercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                      }
                      className="w-16 px-2.5 py-1 text-right border-0 rounded-lg ring-1 ring-inset ring-slate-200 focus:ring-2 focus:ring-brand-blue font-semibold text-slate-900 bg-slate-50 outline-none"
                    />
                  </div>
                </div>
                <div className="pt-2 border-t border-dashed border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-sm sm:text-base text-slate-900">Total à payer</span>
                  <span className="text-xl sm:text-2xl font-black text-brand-dark">
                    {total.toLocaleString("fr-FR")} FCFA
                  </span>
                </div>
              </div>

              {/* Payment Methods */}
              <div>
                <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5 block">
                  Mode de paiement
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("Espèces");
                      setCustomPaymentMethod("");
                    }}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-[11px] font-semibold transition-colors ${
                      paymentMethod === "Espèces"
                        ? "bg-brand-blue/10 border-brand-blue text-brand-blue"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <Banknote className="w-4 h-4 mb-0.5" />
                    Espèces
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("Mobile Money");
                      setCustomPaymentMethod("");
                    }}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-[11px] font-semibold transition-colors ${
                      paymentMethod === "Mobile Money"
                        ? "bg-brand-blue/10 border-brand-blue text-brand-blue"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <Smartphone className="w-4 h-4 mb-0.5" />
                    Mobile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod("Carte");
                      setCustomPaymentMethod("");
                    }}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-[11px] font-semibold transition-colors ${
                      paymentMethod === "Carte"
                        ? "bg-brand-blue/10 border-brand-blue text-brand-blue"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <CreditCard className="w-4 h-4 mb-0.5" />
                    Carte
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod(CUSTOM_OPTION_VALUE)}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-[11px] font-semibold transition-colors ${
                      paymentMethod === CUSTOM_OPTION_VALUE
                        ? "bg-brand-blue/10 border-brand-blue text-brand-blue"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <Wallet className="w-4 h-4 mb-0.5" />
                    Autre
                  </button>
                </div>
                {paymentMethod === CUSTOM_OPTION_VALUE && (
                  <input
                    type="text"
                    autoFocus
                    value={customPaymentMethod}
                    onChange={(e) => setCustomPaymentMethod(e.target.value)}
                    placeholder="Ex: Virement, Chèque, Crédit client..."
                    className="mt-2 w-full px-3 py-2 rounded-xl border-0 ring-2 ring-inset ring-brand-blue/40 focus:ring-2 focus:ring-brand-blue bg-blue-50/30 text-slate-900 text-xs outline-none animate-in fade-in slide-in-from-top-1 duration-200"
                  />
                )}
              </div>

              {/* Encaisser CTA */}
              <button
                type="button"
                onClick={handleCheckout}
                disabled={cart.length === 0 || isProcessing || showSuccess}
                className="w-full py-3.5 bg-brand-blue text-white rounded-xl font-bold text-sm sm:text-base hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-brand-blue/25 flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                {isProcessing
                  ? "Validation en cours..."
                  : cart.length > 0
                  ? `Encaisser • ${total.toLocaleString("fr-FR")} FCFA`
                  : "Encaisser"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
