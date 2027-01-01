"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiGetPaginated } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/error";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import MovementTimeline from "@/components/shared/movement-timeline";
import type { AssetListItem, MovementListItem } from "@/types/admin";

interface EmployeeHistoryDialogProps {
  /** Null keeps the dialog closed. */
  employee: { id: string; name: string; employeeId: string; jobPosition: string | null } | null;
  onClose: () => void;
}

const PAGE_SIZE = 20;

/**
 * What an employee holds now and every asset movement they were part of, as
 * the previous or the new holder. Works for people who already left.
 */
export default function EmployeeHistoryDialog({ employee, onClose }: EmployeeHistoryDialogProps) {
  const [assets, setAssets] = useState<AssetListItem[]>([]);
  const [movements, setMovements] = useState<MovementListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = employee?.id;

  useEffect(() => {
    if (!id) return;
    let stale = false;
    setAssets([]);
    setMovements([]);
    setTotal(0);
    setError(null);
    setLoading(true);
    Promise.all([
      apiGetPaginated<AssetListItem[]>("/api/assets", { assignedToUserId: id, limit: 100 }),
      apiGetPaginated<MovementListItem[]>("/api/movements", { userId: id, limit: PAGE_SIZE }),
    ])
      .then(([held, moved]) => {
        if (stale) return;
        setAssets(held.data);
        setMovements(moved.data);
        setTotal(moved.meta.total);
      })
      .catch((err: unknown) => {
        if (!stale) setError(getApiErrorMessage(err, "Failed to load the history"));
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [id]);

  const loadMore = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const next = await apiGetPaginated<MovementListItem[]>("/api/movements", {
        userId: id,
        limit: PAGE_SIZE,
        page: Math.floor(movements.length / PAGE_SIZE) + 1,
      });
      setMovements((prev) => [...prev, ...next.data]);
      setTotal(next.meta.total);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load the history"));
    } finally {
      setLoading(false);
    }
  }, [id, movements.length]);

  if (!employee) return null;
  const firstLoad = loading && movements.length === 0;

  return (
    <Dialog open={!!employee} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] max-w-2xl flex-col p-0">
        <div className="flex items-start gap-3 border-b px-6 py-4 pr-12">
          <div className="min-w-0">
            <DialogTitle>{employee.name}</DialogTitle>
            <p className="text-xs text-muted-foreground">
              {[employee.employeeId, employee.jobPosition].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-4">
          {error && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          {firstLoad ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Loading...</p>
          ) : error && movements.length === 0 ? null : (
            <>
              <section>
                <h3 className="mb-2 text-sm font-semibold">Assets held now ({assets.length})</h3>
                {assets.length === 0 ? (
                  <p className="text-sm text-muted-foreground">None.</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {assets.map((asset) => (
                      <li key={asset.id}>
                        <Link
                          href={`/admin/assets/${asset.id}`}
                          className="font-mono text-xs text-primary hover:underline"
                        >
                          {asset.assetNumber}
                        </Link>{" "}
                        {asset.name}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h3 className="mb-3 text-sm font-semibold">Asset movements ({total})</h3>
                <MovementTimeline movements={movements} showAsset />
                {movements.length < total && (
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    disabled={loading}
                    className="mt-4 w-full rounded-md border px-3 py-2 text-sm hover:bg-accent disabled:opacity-50"
                  >
                    {loading ? "Loading..." : `Show more (${total - movements.length} left)`}
                  </button>
                )}
              </section>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
