import { AdminDashboard } from "@/components/AdminDashboard";
import { requireStaffPage } from "@/lib/admin-page-auth";

export default async function AdminCategoriesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireStaffPage(locale, { roles: ["admin"], redirectCallerToConfirm: true, redirectTrackerToTracking: true });
  return <AdminDashboard view="categories" />;
}
