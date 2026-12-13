import { TrackingDashboard } from "@/components/TrackingDashboard";
import { requireStaffPage } from "@/lib/admin-page-auth";

export default async function AdminTrackingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireStaffPage(locale, { roles: ["admin", "tracker"] });
  return <TrackingDashboard />;
}
