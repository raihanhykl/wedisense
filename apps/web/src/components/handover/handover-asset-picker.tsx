"use client";

import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { SearchPicker } from "@/components/ui/search-picker";
import { apiGetPaginated } from "@/lib/api";
import { CONDITION_LABELS } from "@/lib/handover";
import type { AssetListItem, HandoverCandidateAsset } from "@/types/admin";

/** One line on the letter: the chosen asset plus its optional remark. */
export interface PickedAsset {
  assetId: string;
  assetNumber: string;
  assetName: string;
  serialNumber: string | null;
  condition: string;
  itemNotes: string;
}

type PickableAsset = Pick<
  AssetListItem,
  "id" | "assetNumber" | "name" | "serialNumber" | "condition"
> &
  Partial<Pick<AssetListItem, "assignedTo" | "status">>;

export function toPicked(asset: PickableAsset): PickedAsset {
  return {
    assetId: asset.id,
    assetNumber: asset.assetNumber,
    assetName: asset.name,
    serialNumber: asset.serialNumber,
    condition: asset.condition,
    itemNotes: "",
  };
}

interface HandoverAssetPickerProps {
  value: PickedAsset[];
  onChange: (assets: PickedAsset[]) => void;
  emptyText: string;
  /** Already moved with this letter, so they have to stay on it. */
  lockedIds?: readonly string[];
  /**
   * What the employee handing over holds: the only assets to choose from. Null
   * when the company hands over; then every asset nobody holds can be chosen.
   */
  held: HandoverCandidateAsset[] | null;
  /** Someone chose an asset that another employee holds. */
  onHeldByOther: (asset: PickedAsset, holder: { id: string; name: string }) => void;
  /** The receiver, whose own assets may be listed after the fact. */
  receiverId: string;
}

async function searchStock(search: string, limit: number): Promise<PickableAsset[]> {
  const load = (params: object) =>
    apiGetPaginated<AssetListItem[]>("/api/assets", { limit, ...params }).then((r) => r.data);
  if (!search) return load({ available: "true" });
  // A search also finds assets that are in use, to say who has them.
  const [available, all] = await Promise.all([load({ search, available: "true" }), load({ search })]);
  return [...available, ...all.filter((a) => !available.some((f) => f.id === a.id))];
}

function searchHeld(assets: HandoverCandidateAsset[], search: string): PickableAsset[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return assets.filter((a) => {
    const text = [a.assetNumber, a.name, a.serialNumber].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export default function HandoverAssetPicker({
  value,
  onChange,
  emptyText,
  lockedIds = [],
  held,
  onHeldByOther,
  receiverId,
}: HandoverAssetPickerProps) {
  const left = held?.filter((a) => !value.some((v) => v.assetId === a.id));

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
              {!lockedIds.includes(item.assetId) && (
                <button
                  type="button"
                  onClick={() => onChange(value.filter((v) => v.assetId !== item.assetId))}
                  aria-label={`Remove ${item.assetNumber}`}
                  className="absolute right-2 top-3 rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-red-600 sm:top-1/2 sm:-translate-y-1/2"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Nothing to add once everything the employee holds is on the letter. */}
      {left?.length !== 0 && (
        <SearchPicker<PickableAsset>
          valueText={null}
          placeholder={left ? "Add another asset they hold…" : "Add an available asset…"}
          searchPlaceholder="Asset number, name or serial"
          ariaLabel="Add an asset"
          queryKey={["handover", "assets", left?.map((a) => a.id) ?? "stock"]}
          fetchItems={(search) =>
            left
              ? Promise.resolve(searchHeld(left, search))
              : // Room for assets already on the letter, which are left out below.
                searchStock(search, Math.min(100, 20 + value.length))
          }
          excludeIds={value.map((v) => v.assetId)}
          renderItem={(asset) => (
            <>
              <span className="font-medium">{asset.name}</span>
              <span className="text-xs text-muted-foreground">
                {asset.assetNumber}
                {asset.serialNumber ? ` · S/N ${asset.serialNumber}` : ""}
                {asset.assignedTo && (
                  <span className="text-amber-700"> · held by {asset.assignedTo.name}</span>
                )}
              </span>
            </>
          )}
          onSelect={(asset) => {
            if (!asset) return;
            if (asset.assignedTo && asset.assignedTo.id !== receiverId) {
              onHeldByOther(toPicked(asset), asset.assignedTo);
              return;
            }
            if (asset.status === "DISPOSED" || asset.status === "LOST") {
              toast.error(
                `${asset.assetNumber} is ${asset.status.toLowerCase()} and cannot be handed over.`,
              );
              return;
            }
            onChange([...value, toPicked(asset)]);
          }}
        />
      )}
    </div>
  );
}
