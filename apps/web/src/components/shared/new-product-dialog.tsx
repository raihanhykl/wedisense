"use client";

import { useState } from "react";
import { useAssetCategories } from "@/hooks/use-reference-data";
import CategoryTreePicker from "@/components/shared/category-tree-picker";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

// ── New product dialog ──────────────────────────────────────────────
// Small modal for adding a product the user couldn't find in the catalog.
// Category is required — the product's category drives the asset-number
// prefix (WDS-{CATEGORY_PATH}-…), so it must be correct at creation time;
// re-categorising later does NOT renumber existing assets.
//
// Used by:
//   - ProductPicker's inline "+ Save as new product" row (PO line items,
//     asset forms) — name prefilled from the typed query.
//   - MultiAssetCreateForm's EAN-scan fallback — name/brand/model/EAN
//     prefilled from the external lookup.
//
// Returning a boolean from onSubmit lets the parent close-on-success or
// leave the dialog open on failure so the user can correct and retry.

export interface NewProductDialogProps {
  initial: { name: string; brand: string; model: string; eanCode: string };
  onCancel: () => void;
  onSubmit: (input: {
    name: string;
    categoryId: string;
    brand: string;
    model: string;
    eanCode: string;
  }) => Promise<boolean>;
}

const labelClass = "mb-1 block text-sm font-medium";

export default function NewProductDialog({
  initial,
  onCancel,
  onSubmit,
}: NewProductDialogProps) {
  const { data: categories = [] } = useAssetCategories();
  const [name, setName] = useState(initial.name);
  const [categoryId, setCategoryId] = useState("");
  const [brand, setBrand] = useState(initial.brand);
  const [model, setModel] = useState(initial.model);
  const [eanCode, setEanCode] = useState(initial.eanCode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    if (!categoryId) {
      setError("Category is required.");
      return;
    }
    setSubmitting(true);
    const ok = await onSubmit({ name, categoryId, brand, model, eanCode });
    setSubmitting(false);
    if (!ok) {
      setError("Save failed. See the toast for details.");
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="space-y-4 p-6">
        <DialogTitle>New product</DialogTitle>
        <p className="text-sm text-muted-foreground">
          Add this product to the catalog so you can link it to assets.
        </p>

        {/* Wrapping in a form lets Enter in any input trigger submit
            without needing a custom keyDown handler. */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-3"
        >
          <div>
            <label className={labelClass} htmlFor="np-name">
              Name <span className="text-destructive">*</span>
            </label>
            <Input
              id="np-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="np-cat">
              Category <span className="text-destructive">*</span>
            </label>
            <CategoryTreePicker
              id="np-cat"
              data-tour="new-product-category-picker"
              value={categoryId || null}
              onChange={(id) => setCategoryId(id ?? "")}
              categories={categories}
              placeholder="-- Select category --"
              clearLabel="-- Select category --"
            />
            {categories.length === 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                No categories available. Ask an admin to create one first.
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="np-brand">
                Brand
              </label>
              <Input
                id="np-brand"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="np-model">
                Model
              </label>
              <Input
                id="np-model"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="np-ean">
              EAN code
            </label>
            <Input
              id="np-ean"
              value={eanCode}
              onChange={(e) => setEanCode(e.target.value)}
              placeholder="13-digit barcode"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Create product"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
