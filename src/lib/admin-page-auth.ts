import { getStaffSession, homePathForRole, type StaffJwtPayload, type StaffRole } from "@/lib/auth";
import { redirect } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

type Locale = string;

function isValidLocale(locale: string): locale is (typeof routing.locales)[number] {
  return routing.locales.includes(locale as (typeof routing.locales)[number]);
}

export async function requireStaffPage(
  locale: Locale,
  options?: {
    roles?: StaffRole[];
    redirectCallerToConfirm?: boolean;
    redirectTrackerToTracking?: boolean;
  },
): Promise<StaffJwtPayload> {
  if (!isValidLocale(locale)) {
    redirect({ href: "/admin/login", locale: routing.defaultLocale });
  }

  const session = await getStaffSession();
  if (!session) {
    redirect({ href: "/admin/login", locale });
  }

  // After redirect(), TypeScript still treats session as nullable.
  const staff = session!;

  const allowed = options?.roles ?? ["admin", "caller", "tracker"];
  if (!allowed.includes(staff.role)) {
    redirect({
      href: homePathForRole(staff.role),
      locale,
    });
  }

  if (options?.redirectCallerToConfirm && staff.role === "caller") {
    redirect({ href: "/admin/confirm", locale });
  }

  if (options?.redirectTrackerToTracking && staff.role === "tracker") {
    redirect({ href: "/admin/tracking", locale });
  }

  return staff;
}
