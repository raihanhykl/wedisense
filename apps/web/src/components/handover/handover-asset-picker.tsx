"use client";

import { Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SearchPicker } from "@/components/ui/search-picker";
import { apiGetPaginated } from "@/lib/api";
import { CONDITION_LABELS } from "@/lib/handover";
import type { AssetListItem } from "@/types/admin";

/** One line on the letter: the chosen asset plus its optional remark. */
export interface PickedAsset {
  assetId: string;
  assetNumber: string;
  assetName: string;
  serialNumber: string | null;
  condition: string;
  itemNotes: string;
}

interface HandoverAssetPickerProps {
  value: PickedAsset[];
  onChange: (assets: PickedAsset[]) => void;
  emptyText: string;
}

export default function HandoverAssetPicker({
  value,
  onChange,
  emptyText,
}: HandoverAssetPickerProps) {
  return (
    <div className="space-y-3">
      {value.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
          {emptyText}
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {value.map((item) => (
            <li
              key={item.assetId}
              className="relative grid gap-2 p-3 pr-12 sm:grid-cols-[1fr_16rem] sm:items-center"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium" title={item.assetName}>
                  {item.assetName}
                </p>
                <p className="break-words text-xs text-muted-foreground">
                  <span className="font-mono">{item.assetNumber}</span>
                  {item.serialNumber && <> · S/N {item.serialNumber}</>}
                  {/* Copied from the asset when the letter is saved, so it is not editable here. */}
                  {" · "}
                  {CONDITION_LABELS[item.condition] ?? item.condition}
                </p>
              </div>
              <Input
                value={item.itemNotes}
                maxLength={500}
                placeholder="Remarks, e.g. Unit + Charger + Tas"
                aria-label={`Remarks for ${item.assetNumber}`}
                onChange={(e) =>
                  onChange(
                    value.map((v) =>
                      v.assetId === item.assetId ? { ...v, itemNotes: e.target.value } : v,
                    ),
                  )
                }
              />
              <button
                type="button"
                onClick={() => onChange(value.filter((v) => v.assetId !== item.assetId))}
                aria-label={`Remove ${item.assetNumber}`}
                className="absolute right-2 top-3 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-red-600 sm:top-1/2 sm:-translate-y-1/2"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <SearchPicker<AssetListItem>
        valueText={null}
        placeholder="Add another asset…"
        searchPlaceholder="Asset number, name or serial"
        ariaLabel="Add an asset"
        queryKey={["handover", "assets"]}
        fetchItems={async (search) => {
          const res = await apiGetPaginated<AssetListItem[]>("/api/assets", {
            search: search || undefined,
            // Room for assets already on the letter, which are left out below.
            limit: Math.min(100, 20 + value.length),
          });
          return res.data;
        }}
        excludeIds={value.map((v) => v.assetId)}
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
          if (!asset) return;
          onChange([
            ...value,
            {
              assetId: asset.id,
              assetNumber: asset.assetNumber,
              assetName: asset.name,
              serialNumber: asset.serialNumber,
              condition: asset.condition,
              itemNotes: "",
            },
          ]);
        }}
      />
    </div>
  );
}
