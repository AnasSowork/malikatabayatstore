import { CallConfirmDashboard } from "@/components/CallConfirmDashboard";
import { requireStaffPage } from "@/lib/admin-page-auth";

export default async function AdminConfirmPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireStaffPage(locale, { roles: ["admin", "caller"] });
  return <CallConfirmDashboard />;
}
