import { fetchAdminTickets } from "@/lib/actions/support";
import AdminSupportContent from "./AdminSupportContent";

export const metadata = {
  title: "Support Technique | Sokoo Admin",
};

export default async function AdminSupportPage() {
  const res = await fetchAdminTickets();
  const initialTickets = res?.success && res.tickets ? res.tickets : [];

  return <AdminSupportContent initialTickets={initialTickets} />;
}
