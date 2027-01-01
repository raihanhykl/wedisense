"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import ProtectedRoute from "@/components/shared/protected-route";
import AssetForm from "@/components/shared/asset-form";
import { apiGet, apiPut } from "@/lib/api";
import { assetFormToApiPayload } from "@/lib/asset-form-payload";
import { draftLockingAsset } from "@/lib/handover";
import { confirmDialog } from "@/components/ui/confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { AssetFormData, AssetDetail, AssetUpdateResult } from "@/types/admin";

// ── Edit form skeleton (matches AssetForm layout: header + 4 fieldset blocks).
function EditFormSkeleton() {
  return (
    <div className="p-6">
      <div className="mb-6 space-y-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="space-y-8">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-lg border bg-card p-5">
            <Skeleton className="mb-4 h-5 w-32" />
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((__, j) => (
                <div key={j} className="space-y-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="flex justify-end gap-3">
          <Skeleton className="h-10 w-20" />
          <Skeleton className="h-10 w-32" />
        </div>
      </div>
    </div>
  );
}

function EditAssetContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [asset, setAsset] = useState<AssetDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchAsset = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<AssetDetail>(`/api/assets/${params.id}`);
      setAsset(data);
    } catch {
      // handle error
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void fetchAsset();
  }, [fetchAsset]);

  const handleSubmit = async (data: AssetFormData) => {
    const { handoverForm } = await apiPut<AssetUpdateResult>(
      `/api/assets/${params.id}`,
      assetFormToApiPayload(data),
    );
    router.push(`/admin/assets/${params.id}`);
    if (!handoverForm) return;

    // Not awaited: the save is done, and the dialog stays up over the next page.
    const isDraft = handoverForm.status === "DRAFT";
    void confirmDialog({
      title: isDraft
        ? `Draft letter ${handoverForm.formNumber} is ready`
        : `Linked to letter ${handoverForm.formNumber}`,
      description: isDraft
        ? "The movement is saved. Check the letter, edit it if needed, then issue it. Until then this asset cannot be moved again."
        : "The movement is saved with the letter you had already issued for this handover.",
      confirmLabel: "Open letter",
      cancelLabel: isDraft ? "Later" : "Close",
    }).then((open) => {
      if (open) router.push(`/admin/handover-forms/${handoverForm.id}`);
    });
  };

  if (loading) {
    return <EditFormSkeleton />;
  }

  if (!asset) {
    return (
      <div className="flex flex-col items-center justify-center p-12">
        <p className="text-sm text-muted-foreground">Asset not found.</p>
        <button
          type="button"
          onClick={() => router.push("/admin/assets")}
          className="mt-4 text-sm text-primary hover:underline"
        >
          Back to Assets
        </button>
      </div>
    );
  }

  const draft = draftLockingAsset(asset);
  const defaultValues: AssetFormData = {
    productId: asset.product?.id ?? "",
    name: asset.name,
    serialNumber: asset.serialNumber ?? "",
    locationId: asset.location.id,
    assignedToUserId: asset.assignedTo?.id ?? "",
    status: asset.status,
    condition: asset.condition,
    purchaseDate: asset.purchaseDate ?? "",
    purchasePrice: asset.purchasePrice ?? "",
    // Edit form still uses the legacy free-text vendor field for now.
    // VendorPicker integration into the single-asset edit form lands
    // in a follow-up tier alongside MultiAssetCreateForm.
    vendor: asset.vendor?.name ?? asset.vendorLegacy ?? "",
    invoiceNumber: asset.invoiceNumber ?? "",
    warrantyStartDate: asset.warrantyStartDate ?? "",
    warrantyEndDate: asset.warrantyEndDate ?? "",
    usefulLifeMonths: asset.usefulLifeMonths?.toString() ?? "",
    notes: asset.notes ?? "",
  };

  return (
    <div className="p-6" data-tour="asset-edit">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Edit Asset</h1>
        <p className="text-sm text-muted-foreground">
          Update asset: {asset.assetNumber}
        </p>
      </div>
      <AssetForm
        defaultValues={defaultValues}
        defaultProductLabel={asset.product?.name ?? null}
        onSubmit={handleSubmit}
        submitLabel="Save Changes"
        currentAssignee={asset.assignedTo ?? null}
        moveLock={
          draft && (
            <>
              Assigned To and Location are locked until letter{" "}
              <Link
                href={`/admin/handover-forms/${draft.id}`}
                className="font-mono font-medium underline"
              >
                {draft.formNumber}
              </Link>{" "}
              is issued.
            </>
          )
        }
      />
    </div>
  );
}

export default function EditAssetPage() {
  return (
    <ProtectedRoute permission="assets:update">
      <EditAssetContent />
    </ProtectedRoute>
  );
}
