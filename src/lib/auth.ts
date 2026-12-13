import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import type { AdminRole } from "@prisma/client";

export const ADMIN_TOKEN_COOKIE = "malikatabayat_admin_token";

export type StaffRole = "admin" | "caller" | "tracker";

export type StaffJwtPayload = {
  sub: string;
  email: string;
  role: StaffRole;
};

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET || "dev-jwt-secret-change-me";
  return new TextEncoder().encode(secret);
}

export function staffRoleFromDb(role: AdminRole | string | null | undefined): StaffRole {
  if (role === "CALLER" || role === "caller") return "caller";
  if (role === "TRACKER" || role === "tracker") return "tracker";
  return "admin";
}

export function homePathForRole(role: StaffRole): "/admin" | "/admin/confirm" | "/admin/tracking" {
  if (role === "caller") return "/admin/confirm";
  if (role === "tracker") return "/admin/tracking";
  return "/admin";
}

export async function signAdminToken(payload: StaffJwtPayload): Promise<string> {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifyAdminToken(token: string): Promise<StaffJwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    const role =
      payload.role === "caller"
        ? "caller"
        : payload.role === "tracker"
          ? "tracker"
          : payload.role === "admin"
            ? "admin"
            : null;
    if (!role || !payload.sub || !payload.email) {
      return null;
    }
    return {
      sub: String(payload.sub),
      email: String(payload.email),
      role,
    };
  } catch {
    return null;
  }
}

export async function getStaffSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_TOKEN_COOKIE)?.value;
  if (!token) return null;
  return await verifyAdminToken(token);
}

/** @deprecated Prefer getStaffSession — kept for existing call sites. */
export async function getAdminSession() {
  return getStaffSession();
}

export async function isStaffAuthenticated() {
  return Boolean(await getStaffSession());
}

export async function isAdminAuthenticated() {
  const session = await getStaffSession();
  return session?.role === "admin";
}

export async function isCallerAuthenticated() {
  const session = await getStaffSession();
  return session?.role === "caller";
}

export async function isTrackerAuthenticated() {
  const session = await getStaffSession();
  return session?.role === "tracker";
}
