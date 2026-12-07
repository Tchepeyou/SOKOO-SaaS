"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Search,
  MoreVertical,
  ShieldBan,
  CheckCircle,
  Trash2,
  Loader2,
  CreditCard,
  Clock,
  AlertTriangle,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { deleteClient, toggleClientStatus } from "@/lib/actions/adminClients";
import { useRouter } from "next/navigation";

export default function ClientTable({
  initialProfiles,
  initialQuery = "",
}: {
  initialProfiles: any[];
  initialQuery?: string;
}) {
  const [profiles, setProfiles] = useState(initialProfiles);
  const [search, setSearch] = useState(initialQuery);
  const [filterTab, setFilterTab] = useState<"all" | "active_sub" | "trial" | "blocked">("all");
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<any | null>(null);
  const router = useRouter();

  useEffect(() => {
    setProfiles(initialProfiles);
  }, [initialProfiles]);

  useEffect(() => {
    if (initialQuery) setSearch(initialQuery);
  }, [initialQuery]);

  const filteredProfiles = useMemo(() => {
    const term = search.trim().toLowerCase();
    return profiles.filter((p: any) => {
      if (filterTab === "active_sub" && p.subscriptionStatus !== "active") return false;
      if (filterTab === "trial" && p.subscriptionStatus !== "trialing") return false;
      if (filterTab === "blocked" && p.role !== "blocked") return false;

      if (!term) return true;
      return (
        (p.full_name && p.full_name.toLowerCase().includes(term)) ||
        (p.phone && p.phone.toLowerCase().includes(term)) ||
        (p.organizations?.name && p.organizations.name.toLowerCase().includes(term))
      );
    });
  }, [profiles, search, filterTab]);

  const executeDelete = async () => {
    if (!confirmDeleteTarget) return;
    const { id: userId, organization_id: orgId } = confirmDeleteTarget;

    setLoadingAction(`delete-${userId}`);
    const res = await deleteClient(userId, orgId);
    if (res.success) {
      toast.success("Client et données associées supprimés définitivement.");
      setProfiles((prev) => prev.filter((p) => p.id !== userId));
      setConfirmDeleteTarget(null);
      router.refresh();
    } else {
      toast.error(res.error || "Erreur lors de la suppression.");
    }
    setLoadingAction(null);
    setOpenDropdown(null);
  };

  const handleToggleStatus = async (userId: string, currentRole: string) => {
    setLoadingAction(`status-${userId}`);
    const res = await toggleClientStatus(userId, currentRole);
    if (res.success) {
      toast.success(currentRole === "blocked" ? "Client débloqué." : "Client bloqué.");
      setProfiles((prev) =>
        prev.map((p) =>
          p.id === userId ? { ...p, role: currentRole === "blocked" ? "owner" : "blocked" } : p
        )
      );
      router.refresh();
    } else {
      toast.error(res.error || "Erreur lors du changement de statut.");
    }
    setLoadingAction(null);
    setOpenDropdown(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Clients &amp; Boutiques ({profiles.length})
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Gérez l&apos;ensemble des utilisateurs clients et leur statut d&apos;abonnement.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Rechercher un client..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 w-full"
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 flex-wrap">
        {[
          { id: "all", label: `Tous (${profiles.length})` },
          {
            id: "active_sub",
            label: `Abonnés actifs (${profiles.filter((p) => p.subscriptionStatus === "active").length})`,
          },
          {
            id: "trial",
            label: `En essai (${profiles.filter((p) => p.subscriptionStatus === "trialing").length})`,
          },
          {
            id: "blocked",
            label: `Bloqués (${profiles.filter((p) => p.role === "blocked").length})`,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterTab(tab.id as any)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
              filterTab === tab.id
                ? "bg-blue-600 text-white shadow-sm"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100">
        <div className="overflow-x-auto min-h-[300px] pb-24">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead className="bg-slate-50/50 border-b border-slate-100">
              <tr>
                <th className="px-6 py-4 font-semibold text-slate-600">Client</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Contact</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Boutique</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Abonnement</th>
                <th className="px-6 py-4 font-semibold text-slate-600">Accès</th>
                <th className="px-6 py-4 font-semibold text-slate-600 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProfiles.length > 0 ? (
                filteredProfiles.map((profile: any, index: number) => (
                  <tr key={profile.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                          {profile.full_name
                            ? profile.full_name.substring(0, 2).toUpperCase()
                            : (profile.phone || "U").replace("+", "").substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium text-slate-900">
                            {profile.full_name || "Utilisateur"}
                          </p>
                          <p className="text-xs text-slate-500">
                            Inscrit le {new Date(profile.created_at).toLocaleDateString("fr-FR")}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <p className="text-slate-600">{profile.phone || "-"}</p>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-indigo-500" />
                        <p className="font-medium text-slate-700">
                          {profile.organizations?.name || "Non configurée"}
                        </p>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      {profile.subscriptionStatus === "active" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">
                          <CreditCard className="w-3.5 h-3.5" />
                          {profile.subscriptionPlan}
                        </span>
                      ) : profile.subscriptionStatus === "trialing" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-100">
                          <Clock className="w-3.5 h-3.5" />
                          Essai
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
                          {profile.subscriptionPlan}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {profile.role === "blocked" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-red-50 text-red-700 border border-red-100">
                          <ShieldBan className="w-3.5 h-3.5" />
                          Bloqué
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-100">
                          <CheckCircle className="w-3.5 h-3.5" />
                          Actif
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right relative">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenDropdown(openDropdown === profile.id ? null : profile.id)
                        }
                        className="p-2 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 transition-colors focus:outline-none"
                      >
                        <MoreVertical className="w-5 h-5" />
                      </button>

                      {openDropdown === profile.id && (
                        <>
                          <div
                            className="fixed inset-0 z-40"
                            onClick={() => setOpenDropdown(null)}
                          />
                          <div
                            className={`absolute right-8 w-52 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden text-left py-1 ${
                              index >= filteredProfiles.length - 2 && filteredProfiles.length > 2
                                ? "bottom-10"
                                : "top-12"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(profile.id, profile.role)}
                              disabled={loadingAction !== null}
                              className="w-full px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                            >
                              {loadingAction === `status-${profile.id}` ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <ShieldBan className="w-4 h-4" />
                              )}
                              {profile.role === "blocked"
                                ? "Débloquer le compte"
                                : "Bloquer le compte"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenDropdown(null);
                                setConfirmDeleteTarget(profile);
                              }}
                              disabled={loadingAction !== null}
                              className="w-full px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                            >
                              <Trash2 className="w-4 h-4" />
                              Supprimer le compte
                            </button>
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                    Aucun client trouvé.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Supprimer ce client ?</h3>
              <p className="text-sm text-slate-500 mt-1">
                Vous êtes sur le point de supprimer définitivement{" "}
                <strong className="text-slate-800">
                  {confirmDeleteTarget.organizations?.name ||
                    confirmDeleteTarget.full_name ||
                    confirmDeleteTarget.phone}
                </strong>{" "}
                ainsi que ses produits, ventes et abonnements. Cette action est irréversible.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={loadingAction !== null}
                onClick={executeDelete}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-semibold disabled:opacity-60"
              >
                {loadingAction && <Loader2 className="w-4 h-4 animate-spin" />}
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
