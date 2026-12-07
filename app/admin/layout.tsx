import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminMobileNav from "@/components/admin/AdminMobileNav";
import AdminHeader from "@/components/admin/AdminHeader";
import AdminRealtimeSync from "@/components/admin/AdminRealtimeSync";
import { getAdminHeaderData } from "@/lib/actions/admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata = {
  title: "Sokoo Super Admin",
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const adminClient = createAdminClient();
  const { data: adminData } = await adminClient
    .from("platform_admins")
    .select("id")
    .eq("id", user.id)
    .single();

  if (!adminData) {
    redirect("/dashboard");
  }

  const headerData = await getAdminHeaderData();

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden font-sans">
      <AdminRealtimeSync />

      <div className="print:hidden">
        <AdminSidebar openTicketsCount={headerData.openTickets.length} />
      </div>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col h-[calc(100vh-70px)] md:h-screen overflow-hidden relative">
        <div className="print:hidden">
          <AdminHeader
            adminName={headerData.adminName}
            adminContact={headerData.adminContact}
            initialNotifications={headerData.notifications}
            openTickets={headerData.openTickets}
          />
        </div>

        {/* Dashboard Content scrollable area */}
        <div className="flex-1 overflow-auto bg-white md:rounded-tl-3xl md:border-t md:border-l md:border-slate-200 shadow-sm p-4 md:p-8 pt-6 print:overflow-visible print:border-none print:shadow-none">
          <div className="max-w-[1600px] mx-auto pb-6">{children}</div>
        </div>
      </main>

      <AdminMobileNav />
    </div>
  );
}
