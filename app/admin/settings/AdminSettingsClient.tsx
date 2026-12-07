"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  Bell,
  Key,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sliders,
  UserPlus,
  Trash2,
  X,
  Webhook,
  Copy,
} from "lucide-react";
import { toast } from "sonner";
import {
  saveAdminSettings,
  updateAdminPassword,
  addPlatformAdmin,
  removePlatformAdmin,
} from "@/lib/actions/adminSettings";

interface AdminSettingsClientProps {
  currentAdminId: string;
  currentAdminEmail: string;
  initialSettings: any;
  initialAdmins: { id: string; email: string; created_at: string }[];
  integrations: {
    chariowConfigured: boolean;
    chariowWebhookSecured: boolean;
    stripeConfigured: boolean;
    fedapayConfigured: boolean;
    realtimeEnabled: boolean;
  };
}

export default function AdminSettingsClient({
  currentAdminId,
  currentAdminEmail,
  initialSettings,
  initialAdmins,
  integrations,
}: AdminSettingsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [require2FA, setRequire2FA] = useState<boolean>(Boolean(initialSettings.require_2fa));
  const [notifySignups, setNotifySignups] = useState<boolean>(
    initialSettings.notify_new_signups ?? true
  );
  const [notifyPayments, setNotifyPayments] = useState<boolean>(
    initialSettings.notify_payment_alerts ?? true
  );
  const [notifyTickets, setNotifyTickets] = useState<boolean>(
    initialSettings.notify_new_tickets ?? true
  );
  const [maintenanceMode, setMaintenanceMode] = useState<boolean>(
    Boolean(initialSettings.maintenance_mode)
  );
  const [trialDays, setTrialDays] = useState<number>(initialSettings.trial_days ?? 14);
  const [starterPrice, setStarterPrice] = useState<number>(initialSettings.starter_price ?? 5000);
  const [businessPrice, setBusinessPrice] = useState<number>(
    initialSettings.business_price ?? 15000
  );
  const [enterprisePrice, setEnterprisePrice] = useState<number>(
    initialSettings.enterprise_price ?? 50000
  );
  const [passwordUpdatedAt, setPasswordUpdatedAt] = useState<string | null>(
    initialSettings.password_updated_at || null
  );

  // Password modal state
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Platform admins management state
  const [admins, setAdmins] = useState(initialAdmins);
  const [newAdminInput, setNewAdminInput] = useState("");

  const handleSaveSettings = () => {
    startTransition(async () => {
      const res = await saveAdminSettings({
        require_2fa: require2FA,
        notify_new_signups: notifySignups,
        notify_payment_alerts: notifyPayments,
        notify_new_tickets: notifyTickets,
        trial_days: trialDays,
        maintenance_mode: maintenanceMode,
        starter_price: starterPrice,
        business_price: businessPrice,
        enterprise_price: enterprisePrice,
      });

      if (res.success) {
        toast.success("Paramètres enregistrés et synchronisés avec succès !");
        router.refresh();
      } else {
        toast.error(res.error || "Erreur lors de l'enregistrement.");
      }
    });
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateAdminPassword(newPassword, confirmPassword);
      if (res.success) {
        toast.success("Mot de passe administrateur mis à jour !");
        setPasswordUpdatedAt(res.passwordUpdatedAt || new Date().toISOString());
        setNewPassword("");
        setConfirmPassword("");
        setShowPasswordModal(false);
        router.refresh();
      } else {
        toast.error(res.error || "Erreur lors de la mise à jour du mot de passe.");
      }
    });
  };

  const handleAddAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminInput.trim()) return;
    startTransition(async () => {
      const res = await addPlatformAdmin(newAdminInput);
      if (res.success && res.admin) {
        setAdmins((prev) =>
          prev.some((a) => a.id === res.admin!.id) ? prev : [...prev, res.admin!]
        );
        setNewAdminInput("");
        toast.success("Super Administrateur ajouté !");
        router.refresh();
      } else {
        toast.error(res.error || "Impossible d'ajouter cet administrateur.");
      }
    });
  };

  const handleRemoveAdmin = (id: string) => {
    startTransition(async () => {
      const res = await removePlatformAdmin(id);
      if (res.success) {
        setAdmins((prev) => prev.filter((a) => a.id !== id));
        toast.success("Privilèges Super Admin retirés.");
        router.refresh();
      } else {
        toast.error(res.error || "Erreur lors de la suppression.");
      }
    });
  };

  const copyWebhookUrl = (path: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    navigator.clipboard.writeText(`${origin}${path}`);
    toast.success("URL webhook copiée !");
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 max-w-4xl pb-10">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
          Paramètres Administrateur
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          Configurez la sécurité, les notifications, la tarification et la synchronisation des paiements.
        </p>
      </div>

      {/* 1. Security */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex items-center gap-3">
          <Shield className="w-5 h-5 text-blue-600" />
          <h3 className="font-semibold text-slate-900">Sécurité de la plateforme</h3>
        </div>
        <div className="p-6 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-medium text-slate-900">Authentification à deux facteurs (2FA)</p>
              <p className="text-sm text-slate-500 mt-1">
                Exiger une validation renforcée pour tous les super-administrateurs.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                className="sr-only peer"
                checked={require2FA}
                onChange={(e) => setRequire2FA(e.target.checked)}
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600" />
            </label>
          </div>

          <div className="border-t border-slate-100 pt-6 flex items-center justify-between gap-4">
            <div>
              <p className="font-medium text-slate-900">Mode Maintenance</p>
              <p className="text-sm text-slate-500 mt-1">
                Signaler une maintenance planifiée sur les services de la plateforme.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                className="sr-only peer"
                checked={maintenanceMode}
                onChange={(e) => setMaintenanceMode(e.target.checked)}
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500" />
            </label>
          </div>

          <div className="border-t border-slate-100 pt-6 flex items-center justify-between gap-4">
            <div>
              <p className="font-medium text-slate-900">Mot de passe Administrateur</p>
              <p className="text-sm text-slate-500 mt-1">
                {passwordUpdatedAt
                  ? `Dernière modification le ${new Date(passwordUpdatedAt).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })}.`
                  : "Aucune modification récente enregistrée."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswordModal(true)}
              className="flex items-center gap-2 px-4 py-2 border border-slate-200 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
            >
              <Key className="w-4 h-4 text-slate-400" />
              Modifier
            </button>
          </div>
        </div>
      </div>

      {/* 2. Platform Pricing & Trial Config */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex items-center gap-3">
          <Sliders className="w-5 h-5 text-blue-600" />
          <h3 className="font-semibold text-slate-900">Forfaits &amp; Période d&apos;essai</h3>
        </div>
        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Durée d&apos;essai gratuit (jours)
            </label>
            <input
              type="number"
              min={1}
              max={90}
              value={trialDays}
              onChange={(e) => setTrialDays(Number(e.target.value) || 14)}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Tarif Starter (FCFA / mois)
            </label>
            <input
              type="number"
              min={0}
              step={500}
              value={starterPrice}
              onChange={(e) => setStarterPrice(Number(e.target.value) || 0)}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Tarif Business (FCFA / mois)
            </label>
            <input
              type="number"
              min={0}
              step={500}
              value={businessPrice}
              onChange={(e) => setBusinessPrice(Number(e.target.value) || 0)}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              Tarif Enterprise (FCFA / mois)
            </label>
            <input
              type="number"
              min={0}
              step={500}
              value={enterprisePrice}
              onChange={(e) => setEnterprisePrice(Number(e.target.value) || 0)}
              className="w-full px-3.5 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* 3. Notifications */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex items-center gap-3">
          <Bell className="w-5 h-5 text-blue-600" />
          <h3 className="font-semibold text-slate-900">Notifications Systèmes</h3>
        </div>
        <div className="p-6 space-y-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={notifySignups}
              onChange={(e) => setNotifySignups(e.target.checked)}
              className="mt-1 w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500"
            />
            <div>
              <p className="font-medium text-slate-900">Nouvelles inscriptions</p>
              <p className="text-sm text-slate-500">
                Créer une notification admin lorsqu&apos;une nouvelle boutique s&apos;inscrit.
              </p>
            </div>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyPayments}
              onChange={(e) => setNotifyPayments(e.target.checked)}
              className="mt-1 w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500"
            />
            <div>
              <p className="font-medium text-slate-900">Alertes de paiement</p>
              <p className="text-sm text-slate-500">
                Être notifié automatiquement dès qu&apos;un client paye ou active son abonnement.
              </p>
            </div>
          </label>
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyTickets}
              onChange={(e) => setNotifyTickets(e.target.checked)}
              className="mt-1 w-4 h-4 text-blue-600 bg-slate-100 border-slate-300 rounded focus:ring-blue-500"
            />
            <div>
              <p className="font-medium text-slate-900">Nouveaux tickets support</p>
              <p className="text-sm text-slate-500">
                Être notifié dès qu&apos;une boutique ouvre une demande d&apos;assistance.
              </p>
            </div>
          </label>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex justify-end">
          <button
            type="button"
            disabled={isPending}
            onClick={handleSaveSettings}
            className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Enregistrer les modifications
          </button>
        </div>
      </div>

      {/* 4. Payment & Realtime Sync Status */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex items-center gap-3">
          <Webhook className="w-5 h-5 text-blue-600" />
          <h3 className="font-semibold text-slate-900">
            Synchronisation Paiements &amp; Webhooks
          </h3>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StatusBadge
              label="API Chariow"
              active={integrations.chariowConfigured}
              detail={integrations.chariowConfigured ? "Connecté (clé active)" : "Non configuré"}
            />
            <StatusBadge
              label="Webhook Chariow (HMAC)"
              active={integrations.chariowWebhookSecured}
              detail={integrations.chariowWebhookSecured ? "Secret vérifié" : "Secret manquant"}
            />
            <StatusBadge
              label="Supabase Realtime"
              active={integrations.realtimeEnabled}
              detail="Sync temps réel activée"
            />
            <StatusBadge
              label="Stripe / FedaPay"
              active={integrations.stripeConfigured || integrations.fedapayConfigured}
              detail={
                integrations.stripeConfigured || integrations.fedapayConfigured
                  ? "Passerelle secondaire prête"
                  : "Chariow principal actif"
              }
            />
          </div>

          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Endpoint Webhook Chariow (à renseigner dans votre tableau de bord Chariow) :
            </p>
            <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200">
              <code className="text-xs text-slate-700 font-mono truncate">
                /api/webhooks/chariow
              </code>
              <button
                type="button"
                onClick={() => copyWebhookUrl("/api/webhooks/chariow")}
                className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                Copier
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Super Admins Management */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-6 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <UserPlus className="w-5 h-5 text-blue-600" />
            <h3 className="font-semibold text-slate-900">
              Super Administrateurs ({admins.length})
            </h3>
          </div>
        </div>
        <div className="p-6 space-y-4">
          <form onSubmit={handleAddAdmin} className="flex gap-2">
            <input
              type="text"
              placeholder="Téléphone (ex: 690960572) ou email..."
              value={newAdminInput}
              onChange={(e) => setNewAdminInput(e.target.value)}
              className="flex-1 px-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold transition-colors disabled:opacity-60"
            >
              Ajouter
            </button>
          </form>

          <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
            {admins.map((admin) => {
              const isSelf = admin.id === currentAdminId;
              const display = admin.email.endsWith("@sokoo.app")
                ? `+${admin.email.replace("@sokoo.app", "")}`
                : admin.email;
              return (
                <div
                  key={admin.id}
                  className="px-4 py-3 flex items-center justify-between bg-white hover:bg-slate-50/50"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      {display}
                      {isSelf && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-600">
                          Vous
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-400">{admin.email}</p>
                  </div>
                  {!isSelf && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRemoveAdmin(admin.id)}
                      className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                      title="Retirer les droits Super Admin"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modal: Change Admin Password */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-xl border border-slate-100 max-w-md w-full overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Modifier le mot de passe</h3>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePasswordSubmit} className="p-5 space-y-4">
              <p className="text-xs text-slate-500">
                Compte connecté : <strong className="text-slate-700">{currentAdminEmail}</strong>
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Nouveau mot de passe (min. 8 caractères)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Confirmer le mot de passe
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold disabled:opacity-60"
                >
                  {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                  Mettre à jour
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusBadge({
  label,
  active,
  detail,
}: {
  label: string;
  active: boolean;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-100 bg-slate-50/50">
      <div>
        <p className="text-sm font-semibold text-slate-900">{label}</p>
        <p className="text-xs text-slate-500">{detail}</p>
      </div>
      {active ? (
        <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
      ) : (
        <AlertCircle className="w-5 h-5 text-amber-500 shrink-0" />
      )}
    </div>
  );
}
