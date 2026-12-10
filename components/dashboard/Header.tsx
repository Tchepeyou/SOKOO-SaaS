"use client";

import {
  Bell,
  Search,
  Command,
  X,
  Check,
  Package,
  LogOut,
  Settings,
  Trash2,
  Store,
  Plus,
  ChevronDown,
  Cloud,
  CloudOff,
  RefreshCw,
  HardDrive,
  CheckCircle2,
  Menu,
} from "lucide-react";
import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/actions/sign-out";
import { useLiveQuery } from "dexie-react-hooks";
import { db, LOW_STOCK_THRESHOLD } from "@/lib/db";
import { syncWithSupabaseDetailed } from "@/lib/sync";
import {
  getOfflineSession,
  clearOfflineSession,
  getLastSyncDate,
  requestPersistentStorage,
  MAX_OFFLINE_DAYS,
} from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { useLocation } from "@/lib/contexts/LocationContext";
import { usePlan } from "@/lib/contexts/PlanContext";
import { toast } from "sonner";

interface HeaderProps {
  setSidebarOpen: (value: boolean) => void;
}

export default function Header({ setSidebarOpen }: HeaderProps) {
  const router = useRouter();

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isSyncPopoverOpen, setIsSyncPopoverOpen] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [storagePersisted, setStoragePersisted] = useState<boolean>(false);
  const [role, setRole] = useState<string | null>(null);
  const [userLocationId, setUserLocationId] = useState<string | null>(null);

  const localLocations = useLiveQuery(() => db.locations.toArray()) || [];
  const { activeLocationId, setActiveLocationId } = useLocation();
  const { entitlements } = usePlan();

  // Live count of offline operations waiting to sync
  const pendingCount =
    useLiveQuery(async () => {
      const [p, m, s, d] = await Promise.all([
        db.products.filter((x) => x.syncStatus === "pending").count(),
        db.movements.filter((x) => x.syncStatus === "pending").count(),
        db.sales.filter((x) => x.syncStatus === "pending").count(),
        db.pendingDeletes.count(),
      ]);
      return p + m + s + d;
    }, []) ?? 0;

  // Live local products for instant offline search + real stock alerts
  const locationProducts =
    useLiveQuery(() => {
      if (activeLocationId) {
        return db.products.where("locationId").equals(activeLocationId).toArray();
      }
      return db.products.toArray();
    }, [activeLocationId]) || [];

  const quickSearchProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return locationProducts
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .slice(0, 5);
  }, [locationProducts, searchQuery]);

  const shops = localLocations.map((l) => ({
    id: l.id,
    name: l.name,
    role: "Boutique",
    initials: l.name.substring(0, 2).toUpperCase(),
  }));

  const activeShop = useMemo(() => {
    if (!activeLocationId) return shops[0] || null;
    return shops.find((s) => s.id === activeLocationId) || shops[0] || null;
  }, [shops, activeLocationId]);

  // 100% real stock alerts (zero fake hardcoded notifications!)
  const lowStockProducts = useMemo(
    () => locationProducts.filter((p) => p.stock <= LOW_STOCK_THRESHOLD),
    [locationProducts]
  );

  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const notifications = useMemo(() => {
    return lowStockProducts
      .filter((p) => !dismissedIds.has(p.id))
      .map((p) => ({
        id: `stock-${p.id}`,
        title: p.stock === 0 ? `Rupture : ${p.name}` : `Stock faible : ${p.name}`,
        message:
          p.stock === 0
            ? "Ce produit est épuisé. Réapprovisionnez-le."
            : `Il ne reste que ${p.stock} unité(s) en stock.`,
        isCritical: p.stock === 0,
      }));
  }, [lowStockProducts, dismissedIds]);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const syncRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setIsSearchOpen((open) => !open);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
      if (syncRef.current && !syncRef.current.contains(event.target as Node)) {
        setIsSyncPopoverOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    setLastSync(getLastSyncDate());
    requestPersistentStorage().then((res) => setStoragePersisted(res.persisted));

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleSyncStart = () => setIsSyncing(true);
    const handleSynced = () => {
      setIsSyncing(false);
      setLastSync(getLastSyncDate() || new Date());
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("sokoo:sync-start", handleSyncStart);
    window.addEventListener("sokoo:synced", handleSynced);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("sokoo:sync-start", handleSyncStart);
      window.removeEventListener("sokoo:synced", handleSynced);
    };
  }, []);

  useEffect(() => {
    const cached = getOfflineSession();
    if (cached) {
      setRole(cached.role);
      if (cached.locationId) setUserLocationId(cached.locationId);
    }

    async function fetchRole() {
      if (!navigator.onLine) return;
      try {
        const supabase = createClient();
        const { data } = await supabase.auth.getSession();
        if (data.session) {
          const userId = data.session.user.id;
          const member = await db.teamMembers.get(userId);
          if (member) {
            setRole(member.role);
            if (member.location) setUserLocationId(member.location);
          } else {
            const { data: profile } = await supabase
              .from("profiles")
              .select("role, location_id")
              .eq("id", userId)
              .single();
            if (profile) {
              setRole(profile.role);
              if (profile.location_id) setUserLocationId(profile.location_id);
            }
          }
        }
      } catch {}
    }
    fetchRole();
  }, []);

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/dashboard/products?search=${encodeURIComponent(searchQuery.trim())}`);
      setIsSearchOpen(false);
      setSearchQuery("");
    }
  };

  const handleManualSync = async () => {
    if (!isOnline) {
      toast.info("Mode hors ligne actif : vos données sont sauvegardées localement et se synchroniseront dès le retour d'internet.");
      return;
    }
    setIsSyncing(true);
    try {
      const res = await syncWithSupabaseDetailed();
      if (res.success) {
        setLastSync(new Date());
        toast.success(
          res.pushedCount && res.pushedCount > 0
            ? `Synchronisation réussie (${res.pushedCount} élément(s) synchronisé(s) — compteur à 0).`
            : "Toutes vos données sont synchronisées (0 en attente)."
        );
      } else if (res.needsReauth) {
        toast.error("Session expirée : reconnectez-vous pour synchroniser vos données hors ligne.");
      } else {
        toast.error(res.error || "Synchronisation impossible pour le moment.");
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const removeNotification = (id: string) => {
    if (id.startsWith("stock-")) {
      const productId = id.replace("stock-", "");
      setDismissedIds((prev) => new Set(prev).add(productId));
    }
  };

  const clearAllNotifications = () => {
    const newDismissed = new Set(dismissedIds);
    lowStockProducts.forEach((p) => newDismissed.add(p.id));
    setDismissedIds(newDismissed);
  };

  const executeLogout = async () => {
    setShowLogoutConfirm(false);
    try {
      await Promise.all([
        db.products.clear(),
        db.sales.clear(),
        db.movements.clear(),
        db.locations.clear(),
        db.teamMembers.clear(),
        db.pendingDeletes.clear(),
      ]);
      clearOfflineSession();
    } catch (e) {
      console.error("Erreur lors de la suppression locale", e);
    }
    signOut();
  };

  const handleLogoutClick = async () => {
    setIsProfileOpen(false);
    if (!isOnline || pendingCount > 0) {
      if (isOnline) {
        setIsSyncing(true);
        const res = await syncWithSupabaseDetailed();
        setIsSyncing(false);
        if (res.success) {
          await executeLogout();
          return;
        }
      }
      setShowLogoutConfirm(true);
      return;
    }
    await executeLogout();
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 flex-shrink-0 items-center justify-between border-b-0 bg-slate-50 px-3 sm:px-6 lg:px-8 print:hidden">
      {/* Mobile Search Overlay */}
      {isSearchOpen && (
        <div
          className="absolute inset-0 z-50 bg-white px-4 flex items-center sm:hidden animate-in fade-in duration-200"
          ref={searchContainerRef}
        >
          <form className="relative w-full flex items-center" onSubmit={handleSearchSubmit}>
            <Search className="absolute left-3 w-5 h-5 text-slate-400" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-10 py-3 bg-slate-50 border-0 rounded-xl outline-none focus:ring-2 focus:ring-brand-blue"
              placeholder="Rechercher un produit..."
            />
            <button
              type="button"
              onClick={() => setIsSearchOpen(false)}
              className="absolute right-3 p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="w-5 h-5" />
            </button>

            {searchQuery.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-lg border border-slate-100 py-2">
                {quickSearchProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setIsSearchOpen(false);
                      setSearchQuery("");
                      router.push(`/dashboard/products?search=${encodeURIComponent(p.name)}`);
                    }}
                    className="w-full flex items-center justify-between px-4 py-2.5 text-sm hover:bg-slate-50 text-left"
                  >
                    <span className="font-medium text-slate-800 truncate">{p.name}</span>
                    <span className="text-xs font-semibold text-slate-500">
                      {p.price.toLocaleString("fr-FR")} FCFA
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleSearchSubmit()}
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-brand-blue hover:bg-slate-50 text-left border-t border-slate-100"
                >
                  <Search className="w-4 h-4" />
                  <span>Voir tous les résultats pour &laquo; {searchQuery} &raquo;</span>
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      <div className="flex items-center flex-1 min-w-0">
        {/* Mobile & Small Tablet Menu Button */}
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          aria-label="Ouvrir le menu de navigation"
          className="md:hidden mr-2 flex h-9 w-9 items-center justify-center rounded-xl bg-white border border-slate-200/80 text-slate-700 shadow-sm hover:bg-slate-100 hover:text-slate-900 active:scale-95 transition-all shrink-0"
        >
          <Menu className="h-5 w-5" />
        </button>

        <Link href="/dashboard" className="sm:hidden flex items-center gap-1.5 mr-2 min-w-0">
          <img
            src="/sokoo_logo_s_only_perfect.png"
            alt="Sokoo"
            className="h-7 w-auto object-contain drop-shadow-sm py-0.5 shrink-0"
          />
          <span className="font-bold text-lg text-slate-900 tracking-tight truncate">Sokoo</span>
        </Link>

        {/* Search Bar Desktop (Instant Offline Dexie Search) */}
        <div className="hidden sm:flex flex-1 max-w-md" ref={searchContainerRef}>
          <form className="relative w-full group" onSubmit={handleSearchSubmit}>
            <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none z-10">
              <Search className="h-4 w-4 text-slate-400 group-focus-within:text-brand-blue transition-colors" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setIsSearchOpen(true)}
              className="block w-full rounded-full border-0 py-2 pl-10 pr-10 text-sm text-slate-900 ring-1 ring-inset ring-slate-200/80 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-brand-blue bg-white shadow-sm hover:bg-slate-50 transition-all outline-none"
              placeholder="Rechercher un produit, code-barres..."
            />
            {!isSearchOpen && (
              <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                <div className="hidden lg:flex items-center gap-1 text-xs text-slate-400 font-medium bg-white border border-slate-200 px-1.5 py-0.5 rounded-md">
                  <Command className="w-3 h-3" />
                  <span>K</span>
                </div>
              </div>
            )}
            {isSearchOpen && searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setIsSearchOpen(false);
                }}
                className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            {isSearchOpen && searchQuery.length > 0 && (
              <div className="absolute top-full mt-2 w-full bg-white rounded-2xl shadow-xl border border-slate-100 py-2 animate-in fade-in slide-in-from-top-2 duration-200 z-50">
                {quickSearchProducts.length > 0 ? (
                  <div className="px-2 space-y-0.5">
                    <div className="text-[11px] font-semibold text-slate-400 px-2 py-1 uppercase tracking-wider">
                      Produits ({quickSearchProducts.length})
                    </div>
                    {quickSearchProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setIsSearchOpen(false);
                          setSearchQuery("");
                          router.push(`/dashboard/products?search=${encodeURIComponent(p.name)}`);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-slate-50 rounded-xl text-left"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Package className="w-4 h-4 text-brand-blue shrink-0" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-800 truncate">{p.name}</p>
                            <p className="text-xs text-slate-400">
                              {p.category} • Stock : {p.stock}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-slate-700 shrink-0 ml-2">
                          {p.price.toLocaleString("fr-FR")} FCFA
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="px-4 py-3 text-sm text-slate-500 text-center">
                    Aucun produit trouvé pour &laquo; {searchQuery} &raquo;
                  </div>
                )}
              </div>
            )}
          </form>
        </div>
      </div>

      <div className="flex items-center gap-x-1.5 sm:gap-x-4 shrink-0">
        {/* Mobile Search Icon */}
        <button
          className="sm:hidden p-2 text-slate-400 hover:text-slate-500 rounded-full hover:bg-slate-100 transition-colors"
          onClick={() => setIsSearchOpen(true)}
        >
          <Search className="h-5 w-5" />
        </button>

        {/* Live Offline / Sync Status Pill + Popover */}
        <div className="relative" ref={syncRef}>
          <button
            type="button"
            onClick={() => setIsSyncPopoverOpen(!isSyncPopoverOpen)}
            className={`flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-xl border transition-colors shadow-sm ${
              !isOnline
                ? "text-amber-700 bg-amber-50 border-amber-200 hover:bg-amber-100/70"
                : pendingCount > 0
                ? "text-blue-700 bg-blue-50 border-blue-200 hover:bg-blue-100/70"
                : "text-emerald-700 bg-white border-slate-200/80 hover:bg-slate-50"
            }`}
            title="État du mode hors ligne et de la synchronisation"
          >
            {!isOnline ? (
              <CloudOff className="w-4 h-4 text-amber-600" />
            ) : isSyncing ? (
              <RefreshCw className="w-4 h-4 text-blue-600 animate-spin" />
            ) : (
              <Cloud className="w-4 h-4 text-emerald-600" />
            )}
            <span className="hidden sm:inline">
              {!isOnline
                ? pendingCount > 0
                  ? `Hors ligne (${pendingCount} en attente)`
                  : "Hors ligne • Actif"
                : isSyncing
                ? "Synchro..."
                : pendingCount > 0
                ? `${pendingCount} à synchroniser`
                : "Synchronisé"}
            </span>
            {pendingCount > 0 && (
              <span className="sm:hidden bg-amber-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                {pendingCount}
              </span>
            )}
          </button>

          {isSyncPopoverOpen && (
            <div className="fixed inset-x-3 top-16 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 sm:w-80 bg-white rounded-2xl shadow-xl border border-slate-100 p-4 space-y-3 z-50 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">Mode Hors Ligne &amp; Synchro</h4>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    isOnline ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {isOnline ? "En ligne" : "Hors ligne"}
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-3">
                <div className="flex justify-between">
                  <span>Opérations en attente</span>
                  <span className="font-bold text-slate-900">{pendingCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Dernière synchronisation</span>
                  <span className="font-medium text-slate-800">
                    {lastSync
                      ? lastSync.toLocaleString("fr-FR", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "À l'instant"}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1">
                    <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                    Stockage longue durée
                  </span>
                  <span className="font-semibold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {storagePersisted ? `Protégé (${MAX_OFFLINE_DAYS}j)` : `Local (${MAX_OFFLINE_DAYS}j)`}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                Vous pouvez vendre, gérer votre stock et générer vos rapports sans internet pendant
                plus d&apos;un mois. Tout se synchronise automatiquement dès la reconnexion.
              </p>

              <button
                type="button"
                disabled={!isOnline || isSyncing}
                onClick={handleManualSync}
                className="w-full flex items-center justify-center gap-2 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                {isSyncing ? "Synchronisation en cours..." : "Synchroniser maintenant"}
              </button>
            </div>
          )}
        </div>

        {/* Notifications (100% Real Stock Alerts) */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setIsNotifOpen(!isNotifOpen)}
            className="relative p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-200/50 transition-colors"
          >
            <span className="sr-only">Voir les notifications</span>
            <Bell className="h-5 w-5" aria-hidden="true" />
            {notifications.length > 0 && (
              <span className="absolute top-1.5 right-1.5 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-brand-orange text-[10px] font-bold text-white ring-2 ring-slate-50">
                {notifications.length > 9 ? "9+" : notifications.length}
              </span>
            )}
          </button>

          {isNotifOpen && (
            <div className="absolute right-[-60px] sm:right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 animate-in fade-in slide-in-from-top-2 duration-200 origin-top-right z-50">
              <div className="px-4 py-2 border-b border-slate-100 flex justify-between items-center">
                <h3 className="font-semibold text-slate-900">Alertes &amp; Notifications</h3>
                {notifications.length > 0 && (
                  <span className="text-xs text-brand-blue font-medium bg-brand-blue/10 px-2 py-0.5 rounded-full">
                    {notifications.length}
                  </span>
                )}
              </div>

              <div className="max-h-[300px] overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center text-slate-500 text-sm">
                    Tout est en ordre — aucune alerte de stock.
                  </div>
                ) : (
                  notifications.map((notif) => (
                    <div
                      key={notif.id}
                      onClick={() => {
                        setIsNotifOpen(false);
                        router.push("/dashboard/alerts");
                      }}
                      className="relative px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer group border-b border-slate-50"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeNotification(notif.id);
                        }}
                        className="absolute top-2 right-2 p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
                        title="Ignorer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <p
                        className={`text-sm font-medium pr-6 ${
                          notif.isCritical ? "text-red-600" : "text-slate-900"
                        }`}
                      >
                        {notif.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">{notif.message}</p>
                    </div>
                  ))
                )}
              </div>

              {notifications.length > 0 && (
                <div className="px-4 py-2 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    onClick={clearAllNotifications}
                    className="text-xs text-brand-blue font-semibold hover:underline"
                  >
                    Tout marquer comme lu
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="hidden sm:block h-6 w-px bg-slate-200" aria-hidden="true" />

        {/* Profile & Store Switcher */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            className="flex items-center gap-1.5 p-1 pl-2 pr-2 sm:pr-3 hover:bg-slate-200/50 rounded-full border border-transparent hover:border-slate-200 transition-all"
          >
            <div className="h-7 w-7 rounded-full bg-brand-blue/10 flex items-center justify-center text-brand-blue font-bold text-xs">
              {activeShop?.initials || "SK"}
            </div>
            <div className="hidden lg:flex flex-col items-start text-left ml-1">
              <span className="text-sm font-medium text-slate-700 leading-tight max-w-[140px] truncate">
                {activeShop?.name || "Ma Boutique"}
              </span>
              <span className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">
                {entitlements.label}
              </span>
            </div>
            <ChevronDown className="h-4 w-4 text-slate-400 ml-1" />
          </button>

          {isProfileOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 animate-in fade-in slide-in-from-top-2 duration-200 origin-top-right z-50">
              <div className="px-3 py-2">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">
                  Mes boutiques
                </p>
                <div className="space-y-1">
                  {shops
                    .filter(
                      (shop) =>
                        !role ||
                        role === "owner" ||
                        role === "Admin" ||
                        shop.id === userLocationId
                    )
                    .map((shop) => (
                      <button
                        key={shop.id}
                        type="button"
                        onClick={() => {
                          setActiveLocationId(shop.id as string);
                          setIsProfileOpen(false);
                        }}
                        className={`w-full flex items-center justify-between p-2 rounded-xl transition-colors ${
                          activeShop?.id === shop.id
                            ? "bg-brand-blue/5 border border-brand-blue/10"
                            : "hover:bg-slate-50 border border-transparent"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`h-8 w-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                              activeShop?.id === shop.id
                                ? "bg-brand-blue text-white"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {shop.initials}
                          </div>
                          <div className="text-left min-w-0">
                            <p
                              className={`text-sm font-medium truncate ${
                                activeShop?.id === shop.id
                                  ? "text-brand-blue"
                                  : "text-slate-700"
                              }`}
                            >
                              {shop.name}
                            </p>
                            <p className="text-xs text-slate-500">{shop.role}</p>
                          </div>
                        </div>
                        {activeShop?.id === shop.id && (
                          <Check className="w-4 h-4 text-brand-blue shrink-0" />
                        )}
                      </button>
                    ))}
                </div>
              </div>

              {role !== "employee" && role !== "Vendeur" && (
                <div className="px-3 py-2">
                  <Link
                    href="/dashboard/locations"
                    onClick={() => setIsProfileOpen(false)}
                    className="w-full flex items-center gap-2 p-2 rounded-xl text-sm font-medium text-brand-blue bg-blue-50/50 hover:bg-blue-50 transition-colors border border-blue-100/50"
                  >
                    <Plus className="w-4 h-4" />
                    Gérer les points de vente
                  </Link>
                </div>
              )}

              <div className="border-t border-slate-100 my-2"></div>
              {role !== "employee" &&
                role !== "Vendeur" &&
                role !== "manager" &&
                role !== "Superviseur" && (
                  <Link
                    href="/dashboard/settings"
                    onClick={() => setIsProfileOpen(false)}
                    className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Settings className="w-4 h-4 text-slate-400" />
                    Paramètres
                  </Link>
                )}
              <Link
                href="/dashboard/settings?tab=Abonnement"
                onClick={() => setIsProfileOpen(false)}
                className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Store className="w-4 h-4 text-slate-400" />
                Mon Abonnement
              </Link>
              <div className="border-t border-slate-100 my-1"></div>
              <button
                type="button"
                onClick={handleLogoutClick}
                className="w-full flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Déconnexion
              </button>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Déconnexion (Données hors ligne en attente)"
        description={
          pendingCount > 0
            ? `Vous avez ${pendingCount} opération(s) non encore synchronisée(s) vers le cloud. Si vous vous déconnectez maintenant, ces données locales seront supprimées. Connectez-vous à internet pour synchroniser avant de vous déconnecter.`
            : "Vous êtes actuellement hors ligne. Voulez-vous vraiment vous déconnecter et effacer le cache local ?"
        }
        confirmText="Se déconnecter quand même"
        isDestructive={true}
        onConfirm={executeLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </header>
  );
}
