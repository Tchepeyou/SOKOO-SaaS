"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  Package,
  ArrowRightLeft,
  Users,
  Store,
  Settings,
  LogOut,
  BellRing,
  ShoppingCart,
  X,
  ReceiptText,
  BarChart3,
  Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut } from "@/lib/actions/sign-out";
import { db } from "@/lib/db";
import { createClient } from "@/lib/supabase/client";
import { syncWithSupabaseDetailed, getPendingSyncCount } from "@/lib/sync";
import { getOfflineSession, clearOfflineSession } from "@/lib/offline";
import { usePlan } from "@/lib/contexts/PlanContext";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

const navigation = [
  { name: "Accueil", href: "/dashboard", icon: LayoutDashboard },
  { name: "Caisse", href: "/dashboard/pos", icon: ShoppingCart },
  { name: "Ventes", href: "/dashboard/sales", icon: ReceiptText },
  { name: "Analyses & Rapports", href: "/dashboard/reports", icon: BarChart3 },
  { name: "Produits", href: "/dashboard/products", icon: Package },
  { name: "Mouvements", href: "/dashboard/movements", icon: ArrowRightLeft },
  { name: "Alertes", href: "/dashboard/alerts", icon: BellRing },
  { name: "Points de vente", href: "/dashboard/locations", icon: Store },
  { name: "Équipe", href: "/dashboard/team", icon: Users },
  { name: "Paramètres", href: "/dashboard/settings", icon: Settings },
];

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (value: boolean) => void;
}

export default function Sidebar({ isOpen, setIsOpen }: SidebarProps) {
  const pathname = usePathname();
  const { entitlements } = usePlan();
  const [role, setRole] = useState<string | null>("owner");
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  useEffect(() => {
    const cached = getOfflineSession();
    if (cached?.role) {
      setRole(cached.role);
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
          } else {
            const { data: profile } = await supabase
              .from("profiles")
              .select("role")
              .eq("id", userId)
              .single();
            if (profile) {
              setRole(profile.role);
            }
          }
        }
      } catch {}
    }
    fetchRole();
  }, []);

  // Close drawer on Escape key & prevent background scroll when open on mobile
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, setIsOpen]);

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

  const filteredNavigation = navigation.filter((item) => {
    if (!role) return item.href === "/dashboard/pos";
    if (role === "owner" || role === "Admin") return true;
    if (role === "manager" || role === "Superviseur") {
      return !["/dashboard/team", "/dashboard/settings"].includes(item.href);
    }
    if (role === "employee" || role === "Vendeur") {
      return item.href === "/dashboard/pos" || item.href === "/dashboard/sales";
    }
    return false;
  });

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm transition-opacity md:hidden animate-in fade-in duration-200"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Menu de navigation principal"
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[290px] max-w-[85vw] flex-col bg-white md:bg-slate-50 rounded-r-3xl md:rounded-none border-r border-slate-200/60 md:border-r-0 text-slate-600 shadow-2xl md:shadow-none transition-transform duration-300 ease-out md:static md:w-64 md:translate-x-0 print:hidden",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between px-5 md:px-6 border-b border-slate-100 md:border-b-0">
          <Link
            href="/dashboard"
            onClick={() => setIsOpen(false)}
            className="flex items-center gap-2 hover:opacity-90 transition-opacity"
          >
            <img
              src="/sokoo_logo_s_only_perfect.png"
              alt="Sokoo"
              className="h-9 md:h-10 w-auto object-contain drop-shadow-sm py-0.5"
            />
            <span className="text-xl font-bold text-slate-900 tracking-tight">Sokoo</span>
          </Link>
          <button
            type="button"
            aria-label="Fermer le menu"
            className="md:hidden h-9 w-9 flex items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900 active:scale-95 transition-all"
            onClick={() => setIsOpen(false)}
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col flex-grow overflow-y-auto pt-3 md:pt-4 pb-4">
          <p className="md:hidden px-6 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Navigation
          </p>
          <nav className="flex-1 space-y-1 px-3.5 md:px-4">
            {filteredNavigation.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname?.startsWith(`${item.href}`));
              const isLockedFeature =
                (item.href === "/dashboard/reports" && !entitlements.canUseAdvancedReports) ||
                (item.href === "/dashboard/team" && !entitlements.canUseMultiUsers);

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setIsOpen(false)}
                  className={cn(
                    "group flex items-center justify-between px-3.5 md:px-3 py-2.5 text-sm font-medium rounded-xl transition-all duration-200",
                    isActive
                      ? "bg-slate-900 text-white md:bg-white md:text-slate-900 shadow-sm md:border md:border-slate-200/60 font-semibold"
                      : "hover:bg-slate-100 md:hover:bg-slate-200/50 hover:text-slate-900 text-slate-600"
                  )}
                >
                  <span className="flex items-center min-w-0">
                    <item.icon
                      className={cn(
                        "mr-3 h-5 w-5 flex-shrink-0 transition-colors duration-200",
                        isActive
                          ? "text-white md:text-brand-blue"
                          : "text-slate-400 group-hover:text-slate-600"
                      )}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.name}</span>
                  </span>
                  {isLockedFeature && (
                    <span
                      className={cn(
                        "ml-2 inline-flex items-center gap-0.5 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-md border shrink-0",
                        isActive
                          ? "bg-white/15 text-white border-white/20 md:bg-blue-50 md:text-brand-blue md:border-blue-100"
                          : "bg-blue-50 text-brand-blue border-blue-100"
                      )}
                    >
                      <Lock className="w-2.5 h-2.5" />
                      Pro
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto px-4 pb-5 pt-3 border-t border-slate-100 md:border-t-0 md:pt-0 md:pb-4 space-y-2">
          <div className="md:hidden px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Forfait actif</span>
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-blue">
              {entitlements.label}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogoutClick}
            className="flex w-full items-center px-3 py-2.5 text-sm font-medium text-slate-500 rounded-xl hover:bg-red-50 hover:text-red-600 transition-all duration-200"
          >
            <LogOut className="mr-3 h-5 w-5 flex-shrink-0" />
            Déconnexion
          </button>
        </div>
      </aside>

      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Déconnexion (Données hors ligne en attente)"
        description="Vous avez des données hors ligne non synchronisées ou aucune connexion internet. Si vous vous déconnectez maintenant, ces données locales seront effacées. Voulez-vous continuer ?"
        confirmText="Se déconnecter"
        isDestructive={true}
        onConfirm={executeLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </>
  );
}
