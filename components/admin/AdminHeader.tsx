"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Bell,
  Mail,
  Building2,
  Users,
  Package,
  CreditCard,
  MessageSquare,
  Settings,
  LogOut,
  CheckCheck,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  searchAdminGlobal,
  markNotificationRead,
  markAllNotificationsRead,
} from "@/lib/actions/admin";
import { signOut } from "@/lib/actions/sign-out";

interface AdminHeaderProps {
  adminName: string;
  adminContact: string;
  initialNotifications: any[];
  openTickets: any[];
}

export default function AdminHeader({
  adminName,
  adminContact,
  initialNotifications,
  openTickets,
}: AdminHeaderProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<{
    organizations: any[];
    clients: any[];
    products: any[];
  } | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const [notifications, setNotifications] = useState<any[]>(initialNotifications);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showMessages, setShowMessages] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [isPending, startTransition] = useTransition();

  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNotifications(initialNotifications);
  }, [initialNotifications]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
        setShowMessages(false);
        setShowProfileMenu(false);
        setSearchResults(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      setIsSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await searchAdminGlobal(trimmed);
        setSearchResults(res);
      } catch (e) {
        console.error(e);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const openTicketsCount = openTickets.length;

  const initials = adminName
    .split(" ")
    .map((p) => p.charAt(0))
    .join("")
    .substring(0, 2)
    .toUpperCase() || "A";

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    setIsSearching(true);
    try {
      const res = await searchAdminGlobal(trimmed);
      setSearchResults(res);
    } catch {
      toast.error("Erreur lors de la recherche");
    } finally {
      setIsSearching(false);
    }
  };

  const handleMarkAllRead = () => {
    startTransition(async () => {
      const res = await markAllNotificationsRead();
      if (res.success) {
        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
        toast.success("Toutes les notifications ont été marquées comme lues.");
      }
    });
  };

  const handleNotificationClick = (notif: any) => {
    setShowNotifications(false);
    if (!notif.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, is_read: true } : n))
      );
      markNotificationRead(notif.id).catch(console.error);
    }
    if (notif.link) {
      router.push(notif.link);
    }
  };

  const handleLogout = () => {
    startTransition(async () => {
      await signOut();
    });
  };

  const totalSearchHits =
    (searchResults?.organizations.length || 0) +
    (searchResults?.clients.length || 0) +
    (searchResults?.products.length || 0);

  return (
    <header
      ref={headerRef}
      className="h-20 bg-slate-50 flex items-center justify-between px-6 md:px-8 flex-shrink-0 z-30 relative md:border-b-0 border-b border-slate-100"
    >
      <div className="flex items-center gap-4">
        <Link href="/admin" className="md:hidden flex items-center">
          <img
            src="/sokoo_logo_s_only_perfect.png"
            alt="Sokoo Admin"
            className="h-8 w-auto object-contain drop-shadow-sm py-0.5"
          />
        </Link>
        <div className="hidden md:flex items-center gap-3">
          <h1 className="text-xl font-bold text-slate-900">Administration</h1>
          <span
            title="Synchronisation temps réel active avec la base de données"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold border border-emerald-100"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            Temps réel
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 md:gap-5">
        {/* Global Live Search */}
        <div className="relative hidden lg:block">
          <form onSubmit={handleSearchSubmit} className="relative group">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Rechercher boutique, client, produit..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-72 pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all shadow-sm"
            />
            {isSearching ? (
              <Loader2 className="w-4 h-4 text-blue-500 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
            ) : searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchResults(null);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="submit"
                className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 hover:bg-slate-200 p-1 rounded"
              >
                <kbd className="text-[10px] font-sans font-medium text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 cursor-pointer">
                  ↵
                </kbd>
              </button>
            )}
          </form>

          {searchResults && (
            <div className="absolute top-12 left-0 w-96 bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden z-50">
              {totalSearchHits === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Aucun résultat pour &laquo; {searchQuery} &raquo;
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                  {searchResults.organizations.length > 0 && (
                    <div className="p-2">
                      <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Organisations
                      </p>
                      {searchResults.organizations.map((org) => (
                        <button
                          key={org.id}
                          type="button"
                          onClick={() => {
                            setSearchResults(null);
                            setSearchQuery("");
                            router.push(`/admin/clients?q=${encodeURIComponent(org.name)}`);
                          }}
                          className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 rounded-xl flex items-center gap-2.5"
                        >
                          <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="font-medium text-slate-900 truncate">{org.name}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.clients.length > 0 && (
                    <div className="p-2">
                      <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Clients
                      </p>
                      {searchResults.clients.map((client) => (
                        <button
                          key={client.id}
                          type="button"
                          onClick={() => {
                            setSearchResults(null);
                            setSearchQuery("");
                            router.push(
                              `/admin/clients?q=${encodeURIComponent(client.full_name || client.phone || "")}`
                            );
                          }}
                          className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 rounded-xl flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="font-medium text-slate-900 truncate">
                              {client.full_name || client.phone}
                            </span>
                          </div>
                          <span className="text-xs text-slate-400 truncate">
                            {client.organizations?.name || ""}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.products.length > 0 && (
                    <div className="p-2">
                      <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Produits
                      </p>
                      {searchResults.products.map((prod) => (
                        <button
                          key={prod.id}
                          type="button"
                          onClick={() => {
                            setSearchResults(null);
                            setSearchQuery("");
                            router.push(`/admin/products?q=${encodeURIComponent(prod.name)}`);
                          }}
                          className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50 rounded-xl flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Package className="w-4 h-4 text-purple-600 shrink-0" />
                            <span className="font-medium text-slate-900 truncate">{prod.name}</span>
                          </div>
                          <span className="text-xs text-slate-500 shrink-0">
                            {prod.unit_price ? `${Number(prod.unit_price).toLocaleString("fr-FR")} FCFA` : ""}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 md:gap-3 text-slate-500 relative">
          {/* Support Messages */}
          <button
            type="button"
            aria-label="Messages support"
            onClick={() => {
              setShowMessages(!showMessages);
              setShowNotifications(false);
              setShowProfileMenu(false);
            }}
            className="w-10 h-10 hidden md:flex items-center justify-center hover:bg-slate-200/50 rounded-full transition-colors relative"
          >
            <Mail className="w-5 h-5" />
            {openTicketsCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-blue-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-slate-50">
                {openTicketsCount > 9 ? "9+" : openTicketsCount}
              </span>
            )}
          </button>

          {/* Real Notifications */}
          <button
            type="button"
            aria-label="Notifications"
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowMessages(false);
              setShowProfileMenu(false);
            }}
            className="w-10 h-10 flex items-center justify-center hover:bg-slate-200/50 rounded-full transition-colors relative"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-slate-50">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {/* Messages / Open Support Tickets Dropdown */}
          {showMessages && (
            <div className="absolute top-12 right-12 w-80 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden z-50">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                <h3 className="font-bold text-slate-900">Tickets Support ({openTicketsCount})</h3>
                <Link
                  href="/admin/support"
                  onClick={() => setShowMessages(false)}
                  className="text-xs text-blue-600 font-medium hover:underline"
                >
                  Voir tout
                </Link>
              </div>
              {openTickets.length === 0 ? (
                <div className="p-8 text-center text-slate-500 flex flex-col items-center">
                  <Mail className="w-10 h-10 text-slate-200 mb-3" />
                  <p className="text-sm font-medium text-slate-600">Aucun ticket ouvert</p>
                  <p className="text-xs text-slate-400 mt-1">Toutes les demandes clients sont traitées.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50 max-h-80 overflow-y-auto">
                  {openTickets.map((ticket: any) => (
                    <Link
                      key={ticket.id}
                      href="/admin/support"
                      onClick={() => setShowMessages(false)}
                      className="p-4 hover:bg-slate-50 transition-colors flex gap-3 items-start"
                    >
                      <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <MessageSquare className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 truncate">{ticket.subject}</p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {ticket.organizations?.name || "Client"} • {ticket.status}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Real Notifications Dropdown */}
          {showNotifications && (
            <div className="absolute top-12 right-0 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden z-50">
              <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                <h3 className="font-bold text-slate-900">
                  Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
                </h3>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleMarkAllRead}
                    className="text-xs text-blue-600 font-medium hover:underline flex items-center gap-1"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Tout marquer lu
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-slate-500 flex flex-col items-center">
                  <Bell className="w-10 h-10 text-slate-200 mb-3" />
                  <p className="text-sm font-medium text-slate-600">Aucune notification</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Les paiements, inscriptions et tickets apparaîtront ici en temps réel.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-50 max-h-96 overflow-y-auto">
                  {notifications.map((notif: any) => (
                    <button
                      key={notif.id}
                      type="button"
                      onClick={() => handleNotificationClick(notif)}
                      className={`w-full text-left p-4 hover:bg-slate-50 transition-colors flex gap-3 items-start ${
                        !notif.is_read ? "bg-blue-50/40" : ""
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          notif.type === "payment"
                            ? "bg-emerald-100 text-emerald-600"
                            : notif.type === "signup"
                            ? "bg-blue-100 text-blue-600"
                            : "bg-amber-100 text-amber-600"
                        }`}
                      >
                        {notif.type === "payment" ? (
                          <CreditCard className="w-4 h-4" />
                        ) : notif.type === "signup" ? (
                          <Building2 className="w-4 h-4" />
                        ) : (
                          <Bell className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 leading-tight truncate">
                            {notif.title}
                          </p>
                          {!notif.is_read && (
                            <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{notif.message}</p>
                        <p className="text-[10px] text-slate-400 mt-1.5">
                          {new Date(notif.created_at).toLocaleString("fr-FR", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="h-8 w-px bg-slate-200 mx-1 hidden md:block"></div>

        {/* Real Admin Profile Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowProfileMenu(!showProfileMenu);
              setShowMessages(false);
              setShowNotifications(false);
            }}
            className="flex items-center gap-3 cursor-pointer hover:opacity-80 transition-opacity focus:outline-none"
          >
            <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 overflow-hidden flex items-center justify-center flex-shrink-0 border-2 border-white shadow-sm">
              <span className="font-bold text-sm">{initials}</span>
            </div>
            <div className="hidden md:block text-left">
              <p className="text-sm font-semibold text-slate-900 leading-tight">{adminName}</p>
              <p className="text-xs text-slate-500">Super Admin</p>
            </div>
          </button>

          {showProfileMenu && (
            <div className="absolute top-12 right-0 w-64 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden z-50">
              <div className="p-4 border-b border-slate-100 bg-slate-50/50">
                <p className="text-sm font-bold text-slate-900 truncate">{adminName}</p>
                <p className="text-xs text-slate-500 truncate mt-0.5">{adminContact}</p>
              </div>
              <div className="p-2 space-y-1">
                <Link
                  href="/admin/settings"
                  onClick={() => setShowProfileMenu(false)}
                  className="flex items-center gap-2.5 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 rounded-xl transition-colors"
                >
                  <Settings className="w-4 h-4 text-slate-400" />
                  Paramètres & Sécurité
                </Link>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Déconnexion
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
