import { useCallback, useMemo } from "react";
import { useSearchParams } from "next/navigation";

/**
 * The state of a list (tab, search, filters, sort, page) kept in the URL, so
 * a reload, the Back button and a shared link all show the same list.
 *
 * `defaults` must be a constant defined outside the component. Only values
 * that differ from it appear in the URL. Changing anything except `page`
 * returns to page 1.
 */
export function useListParams<T extends Record<string, string> & { page: string }>(defaults: T) {
  const searchParams = useSearchParams();

  const params = useMemo(() => {
    const values = { ...defaults } as Record<string, string>;
    for (const key of Object.keys(defaults)) {
      const value = searchParams.get(key);
      if (value) values[key] = value;
    }
    if (!/^[1-9]\d*$/.test(values.page ?? "")) values.page = "1";
    return values as { [K in keyof T]: string };
  }, [defaults, searchParams]);

  const setParams = useCallback(
    (patch: Partial<Record<keyof T, string>>) => {
      // Read the address bar, not the last render: two changes can happen
      // before React renders again.
      const query = new URLSearchParams(window.location.search);
      const next: Record<string, string | undefined> = { page: "1", ...patch };
      for (const [key, value] of Object.entries(next)) {
        if (value && value !== defaults[key]) query.set(key, value);
        else query.delete(key);
      }
      const text = query.toString();
      // Next.js keeps useSearchParams in step with replaceState.
      window.history.replaceState(null, "", text ? `?${text}` : window.location.pathname);
    },
    [defaults],
  );

  return { params, setParams };
}
