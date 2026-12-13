import { notFound } from "next/navigation";
import { AdminLoginForm } from "@/components/AdminLoginForm";
import { getStaffSession, homePathForRole } from "@/lib/auth";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export const runtime = "nodejs";

export default async function AdminLoginPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as (typeof routing.locales)[number])) {
    notFound();
  }
  const session = await getStaffSession();
  if (session) {
    redirect({
      href: homePathForRole(session.role),
      locale,
    });
  }

  return (
    <main>
      <AdminLoginForm />
    </main>
  );
}
