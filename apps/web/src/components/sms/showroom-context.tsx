"use client";

/**
 * Which showroom the Stock screens are looking at, and what the signed-in
 * user may do there.
 *
 * `GET /api/sms/context` returns the showrooms the user can see together
 * with the stock permissions held at each one. The selected showroom is
 * remembered per browser so an admin lands on their own showroom next time.
 *
 * `can(permission)` is only a UI affordance (hide a button the server would
 * refuse anyway) — the server enforces every action itself.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Store } from "lucide-react";
import type { SmsPermission } from "@wedisense/shared";
import { SelectField } from "@/components/ui/select-field";
import { apiGet } from "@/lib/api";
import { smsErrorMessage } from "@/lib/sms/client";

export interface SmsShowroom {
  id: string;
  code: string;
  name: string;
  city: string | null;
  district: string | null;
  permissions: string[];
}

interface SmsContextResponse {
  showrooms: SmsShowroom[];
  globalPermissions: string[];
}

interface ShowroomContextValue {
  showrooms: SmsShowroom[];
  /** The showroom currently in view; null until loaded or when none is accessible. */
  showroom: SmsShowroom | null;
  selectShowroom: (showroomId: string) => void;
  /** Does the user hold `permission` at the selected showroom? */
  can: (permission: SmsPermission) => boolean;
  /** Does the user hold `permission` at a specific showroom? */
  canAt: (permission: SmsPermission, showroomId: string | null | undefined) => boolean;
  /** Does the user hold `permission` network-wide (unscoped role)? */
  canGlobally: (permission: SmsPermission) => boolean;
  isLoading: boolean;
  error: string | null;
  /** Load the access list again (after a network error). */
  retry: () => void;
}

const STORAGE_KEY = "wedisense:sms:showroom";

const ShowroomContext = createContext<ShowroomContextValue | null>(null);

export function ShowroomProvider({
  enabled,
  children,
}: {
  /** False outside the stock pages: nothing is loaded there. */
  enabled: boolean;
  children: React.ReactNode;
}) {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["sms", "context"],
    queryFn: () => apiGet<SmsContextResponse>("/api/sms/context"),
    staleTime: 5 * 60 * 1000,
    retry: false,
    enabled,
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Restore the remembered showroom once the list is known; fall back to the
  // first accessible one if it is gone or was never set.
  useEffect(() => {
    if (!data) return;
    const remembered = typeof window === "undefined" ? null : window.localStorage.getItem(STORAGE_KEY);
    const stillValid = data.showrooms.some((s) => s.id === (selectedId ?? remembered));
    if (selectedId && stillValid) return;
    const next = stillValid ? remembered : (data.showrooms[0]?.id ?? null);
    setSelectedId(next);
  }, [data, selectedId]);

  const selectShowroom = useCallback((showroomId: string) => {
    setSelectedId(showroomId);
    try {
      window.localStorage.setItem(STORAGE_KEY, showroomId);
    } catch {
      // Private mode / storage disabled: the selection still works for this visit.
    }
  }, []);

  const value = useMemo<ShowroomContextValue>(() => {
    const showrooms = data?.showrooms ?? [];
    const globalPermissions = new Set(data?.globalPermissions ?? []);
    const showroom = showrooms.find((s) => s.id === selectedId) ?? null;
    const canAt = (permission: SmsPermission, showroomId: string | null | undefined) => {
      if (globalPermissions.has(permission)) return true;
      if (!showroomId) return false;
      return showrooms.find((s) => s.id === showroomId)?.permissions.includes(permission) ?? false;
    };
    return {
      showrooms,
      showroom,
      selectShowroom,
      can: (permission) => canAt(permission, showroom?.id),
      canAt,
      canGlobally: (permission) => globalPermissions.has(permission),
      isLoading,
      error: error ? smsErrorMessage(error, "Could not load your stock access.") : null,
      retry: () => void refetch(),
    };
  }, [data, selectedId, selectShowroom, isLoading, error, refetch]);

  return <ShowroomContext.Provider value={value}>{children}</ShowroomContext.Provider>;
}

export function useShowroom(): ShowroomContextValue {
  const value = useContext(ShowroomContext);
  if (!value) {
    throw new Error("useShowroom must be used inside <ShowroomProvider> (the /admin layout)");
  }
  return value;
}

/**
 * The active showroom, in the top bar of every stock page. Changing it here
 * changes it for all of them. Plain text when there is only one to work in.
 */
export function ShowroomSwitcher() {
  const { showrooms, showroom, selectShowroom } = useShowroom();
  if (!showroom) return null;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Store className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      {showrooms.length === 1 ? (
        <span className="truncate text-sm font-medium">{showroom.name}</span>
      ) : (
        <SelectField
          value={showroom.id}
          onValueChange={selectShowroom}
          options={showrooms.map((s) => ({
            value: s.id,
            label: s.name,
            hint: [s.district, s.city].filter(Boolean).join(", "),
          }))}
          aria-label="Active showroom"
          data-tour="sms-showroom-switcher"
          className="max-w-xs font-medium"
        />
      )}
    </div>
  );
}
