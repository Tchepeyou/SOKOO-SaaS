import { getAdminSettingsData } from "@/lib/actions/adminSettings";
import AdminSettingsClient from "./AdminSettingsClient";

export const metadata = {
  title: "Paramètres | Sokoo Admin",
};

export default async function AdminSettingsPage() {
  const data = await getAdminSettingsData();

  return (
    <AdminSettingsClient
      currentAdminId={data.currentAdminId}
      currentAdminEmail={data.currentAdminEmail}
      initialSettings={data.settings}
      initialAdmins={data.admins}
      integrations={data.integrations}
    />
  );
}
