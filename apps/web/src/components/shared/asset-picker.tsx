"use client";

/** Choose one asset, searched on the server so every asset can be found. */

import { useState } from "react";
import { SearchPicker } from "@/components/ui/search-picker";
import { apiGetPaginated } from "@/lib/api";
import type { AssetListItem } from "@/types/admin";

interface AssetSummary {
  id: string;
  name: string;
  assetNumber: string;
}

interface AssetPickerProps {
  value: string;
  onValueChange: (assetId: string) => void;
  /** The asset already saved on the record, so its name shows before any search. */
  current?: AssetSummary | null;
  excludeIds?: string[];
  invalid?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
}

export default function AssetPicker({
  value,
  onValueChange,
  current,
  excludeIds = [],
  invalid,
  disabled,
  "aria-label": ariaLabel = "Asset",
}: AssetPickerProps) {
  const [picked, setPicked] = useState<AssetSummary | null>(null);
  const shown = [picked, current].find((asset) => asset && asset.id === value);

  return (
    <SearchPicker<AssetListItem>
      valueText={shown ? `${shown.assetNumber} - ${shown.name}` : null}
      placeholder="Choose an asset"
      searchPlaceholder="Asset number, name or serial"
      ariaLabel={ariaLabel}
      invalid={invalid}
      disabled={disabled}
      queryKey={["asset-picker"]}
      fetchItems={async (search) => {
        const res = await apiGetPaginated<AssetListItem[]>("/api/assets", {
          search: search || undefined,
          limit: 20 + excludeIds.length,
        });
        return res.data;
      }}
      excludeIds={excludeIds}
      renderItem={(asset) => (
        <>
          <span className="font-medium">{asset.name}</span>
          <span className="text-xs text-muted-foreground">
            {asset.assetNumber}
            {asset.serialNumber ? ` · S/N ${asset.serialNumber}` : ""}
            {asset.assignedTo ? ` · held by ${asset.assignedTo.name}` : ""}
          </span>
        </>
      )}
      onSelect={(asset) => {
        setPicked(asset);
        onValueChange(asset?.id ?? "");
      }}
    />
  );
}
