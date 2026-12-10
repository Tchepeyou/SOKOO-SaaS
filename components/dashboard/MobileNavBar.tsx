"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  ShoppingBag,
  MoreHorizontal,
  Package,
  ArrowRightLeft,
  Users,
  Store,
  Settings,
  LogOut,
  X,
  BellRing,
  BarChart3,
  ReceiptText,
  Lock,
} from "lucide-react";
import { signOut } from "@/lib/actions/sign-out";
import { db } from "@/lib/db";
import { syncWithSupabaseDetailed, getPendingSyncCount } from "@/lib/sync";
import { clearOfflineSession } from "@/lib/offline";
import { usePlan } from "@/lib/contexts/PlanContext";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

export default function MobileNavBar() {
  const pathname = usePathname();
  const { entitlements } = usePlan();
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  useEffect(() => {
    document.body.style.overflow = isMoreMenuOpen ? "hidden" : "unset";
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isMoreMenuOpen]);

  const navItems = [
    { href: "/dashboard", icon: Home, label: "Accueil" },
    { href: "/dashboard/pos", icon: ShoppingBag, label: "Caisse" },
    { href: "/dashboard/products", icon: Package, label: "Produits" },
    { href: "/dashboard/reports", icon: BarChart3, label: "Analyses" },
  ];

  const moreItems = [
    { href: "/dashboard/sales", icon: ReceiptText, label: "Ventes" },
    { href: "/dashboard/alerts", icon: BellRing, label: "Alertes" },
    { href: "/dashboard/movements", icon: ArrowRightLeft, label: "Mouvements" },
    { href: "/dashboard/locations", icon: Store, label: "Boutiques" },
    { href: "/dashboard/team", icon: Users, label: "Équipe" },
    { href: "/dashboard/settings", icon: Settings, label: "Paramètres" },
  ];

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
    setIsMoreMenuOpen(false);
    const pending = await getPendingSyncCount();
    if (!navigator.onLine || pending > 0) {
      if (navigator.onLine) {
        const res = await syncWithSupabaseDetailed();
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
    <>
      <div className="md:hidden fixed bottom-5 left-4 right-4 z-40 flex items-center justify-center">
        <div className="w-full max-w-sm bg-white/95 backdrop-blur-xl border border-slate-200/70 shadow-xl shadow-slate-200/50 rounded-full flex items-center justify-between px-2 py-2">
          {navItems.map((item) => {
            const isActive = pathname === item.href;
            const Icon = item.icon;
            const isLocked = item.href === "/dashboard/reports" && !entitlements.canUseAdvancedReports;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex flex-col items-center justify-center flex-1 h-12 rounded-full transition-all ${
                  isActive
                    ? "bg-slate-900 text-white shadow-md"
                    : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5" />
                <span className="text-[10px] font-semibold">{item.label}</span>
                {isLocked && (
                  <Lock className="w-2.5 h-2.5 absolute top-1.5 right-3 text-brand-blue" />
                )}
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setIsMoreMenuOpen(true)}
            className="flex flex-col items-center justify-center flex-1 h-12 rounded-full text-slate-500 hover:bg-slate-100 transition-all"
          >
            <MoreHorizontal className="w-6 h-6 mb-0.5" />
            <span className="text-[10px] font-semibold">Plus</span>
          </button>
        </div>
      </div>

      {isMoreMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-300"
            onClick={() => setIsMoreMenuOpen(false)}
          />

          <div className="relative bg-white w-full rounded-t-3xl p-6 pb-10 animate-in slide-in-from-bottom-full duration-300 shadow-2xl">
            <div className="w-12 h-1.5 bg-slate-200 rounded-full mx-auto mb-5" />

            <div className="flex items-center justify-between mb-6">
              <h2 className="text-lg font-bold text-slate-900">Navigation</h2>
              <button
                type="button"
                onClick={() => setIsMoreMenuOpen(false)}
                className="w-8 h-8 flex items-center justify-center bg-slate-100 text-slate-500 rounded-full"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-y-5 gap-x-3">
              {moreItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                const isLocked = item.href === "/dashboard/team" && !entitlements.canUseMultiUsers;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setIsMoreMenuOpen(false)}
                    className="flex flex-col items-center gap-2 relative"
                  >
                    <div
                      className={`relative w-14 h-14 rounded-2xl flex items-center justify-center transition-colors ${
                        isActive
                          ? "bg-brand-blue/10 text-brand-blue"
                          : "bg-slate-50 text-slate-600"
                      }`}
                    >
                      <Icon className="w-6 h-6" />
                      {isLocked && (
                        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-blue-100 text-brand-blue flex items-center justify-center border border-white">
                          <Lock className="w-2.5 h-2.5" />
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-slate-700 text-center">
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </div>

            <div className="mt-7 pt-5 border-t border-slate-100">
              <button
                type="button"
                onClick={handleLogoutClick}
                className="w-full flex items-center justify-center gap-2 bg-red-50 text-red-600 py-3.5 rounded-2xl font-bold active:scale-95 transition-transform"
              >
                <LogOut className="w-5 h-5" />
                Déconnexion
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Déconnexion (Données hors ligne en attente)"
        description="Vous avez des opérations non synchronisées ou aucune connexion internet. Si vous vous déconnectez maintenant, ces données locales seront effacées. Continuer ?"
        confirmText="Se déconnecter"
        isDestructive={true}
        onConfirm={executeLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </>
  );
}
