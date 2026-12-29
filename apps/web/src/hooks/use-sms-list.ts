import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGetPaginated, type PaginationMeta } from "@/lib/api";
import { smsErrorMessage } from "@/lib/sms/client";

const EMPTY_META: PaginationMeta = { page: 1, limit: 20, total: 0, totalPages: 1 };

/**
 * One page of a stock list. Empty filters are left out of the request. While
 * a new filter loads, the old rows stay visible (`isUpdating`), but rows are
 * never carried over to another `scope` (another tab or showroom).
 */
export function useSmsList<T>(
  path: string,
  query: Record<string, string | undefined>,
  { scope, errorText, enabled = true }: { scope: string; errorText: string; enabled?: boolean },
) {
  const filled = Object.fromEntries(Object.entries(query).filter(([, value]) => value));
  const result = useQuery({
    queryKey: ["sms", "list", path, scope, filled],
    queryFn: () => apiGetPaginated<T[]>(path, { ...filled, limit: 20 }),
    enabled,
    // Stock changes all day; always ask again.
    staleTime: 0,
    gcTime: 60_000,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === path && previousQuery.queryKey[3] === scope
        ? previous
        : undefined,
  });

  return {
    rows: result.data?.data ?? [],
    meta: result.data?.meta ?? EMPTY_META,
    loading: result.isPending,
    isUpdating: result.isPlaceholderData,
    error: result.isError ? smsErrorMessage(result.error, errorText) : null,
    reload: () => void result.refetch(),
  };
}

/** Run `reset` when the showroom changes, not on the first render. */
export function useOnShowroomChange(showroomId: string | undefined, reset: () => void) {
  const previous = useRef(showroomId);
  useEffect(() => {
    if (previous.current === showroomId) return;
    previous.current = showroomId;
    reset();
  }, [showroomId, reset]);
}
