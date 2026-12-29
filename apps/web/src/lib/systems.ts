/**
 * Wedisense holds two systems: SMS (motorcycle stock per VIN) and AMS (office
 * assets). This decides which of them a user can open and which one a page
 * belongs to. It only shapes navigation; the server enforces access itself.
 */
import { SMS_PERMISSIONS, SMS_PERMISSION_PREFIX } from "@wedisense/shared";

export type SystemKey = "sms" | "ams";

export const SYSTEM_HOME: Record<SystemKey, string> = {
  sms: "/admin/sms",
  ams: "/dashboard",
};

export function accessibleSystems(permissions: readonly string[]): SystemKey[] {
  const systems: SystemKey[] = [];
  if (permissions.includes(SMS_PERMISSIONS.STOCK_VIEW)) systems.push("sms");
  if (permissions.some((p) => !p.startsWith(SMS_PERMISSION_PREFIX))) systems.push("ams");
  return systems;
}

/** Where to go after signing in: straight into the only system, or the chooser. */
export function landingPath(permissions: readonly string[]): string {
  const [first, second] = accessibleSystems(permissions);
  if (second) return "/";
  return SYSTEM_HOME[first ?? "ams"];
}

/** Pages that serve both systems keep the menu of the system you came from. */
const SHARED_PAGES = [
  "/admin/notifications",
  "/admin/profile",
  "/admin/users",
  "/admin/roles",
  "/admin/audit",
];

const STORAGE_KEY = "wedisense:system";

function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** The system a page belongs to; null for a page shared by both. */
export function systemOfPath(pathname: string): SystemKey | null {
  if (isUnder(pathname, "/admin/sms")) return "sms";
  if (SHARED_PAGES.some((page) => isUnder(pathname, page))) return null;
  return "ams";
}

export function rememberSystem(system: SystemKey): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, system);
  } catch {
    // Storage disabled: shared pages fall back to the default menu.
  }
}

export function rememberedSystem(): SystemKey | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "sms" || value === "ams" ? value : null;
  } catch {
    return null;
  }
}
