"use client";

import { cn } from "@/lib/utils";
import { ASSET_FIELD_OPTIONS, type EditorField } from "./types";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select-field";
import { Checkbox } from "@/components/ui/checkbox";

interface PropertyPanelProps {
  field: EditorField | null;
  onUpdateField: (id: string, updates: Partial<EditorField>) => void;
  onDeleteField: (id: string) => void;
}

const TYPE_LABELS: Record<EditorField["type"], string> = {
  barcode: "Barcode",
  qr_code: "QR Code",
  text: "Text",
  field: "Asset Field",
  divider: "Divider",
};

const ASSET_FIELD_SELECT_OPTIONS = ASSET_FIELD_OPTIONS.map((opt) => ({
  value: opt.key,
  label: opt.label,
}));

export default function PropertyPanel({
  field,
  onUpdateField,
  onDeleteField,
}: PropertyPanelProps) {
  if (!field) {
    return (
      <div className="flex h-full w-[280px] flex-col border-l bg-card">
        <div className="border-b px-4 py-2">
          <h3 className="text-sm font-semibold">Properties</h3>
        </div>
        <div className="flex flex-1 items-center justify-center p-4">
          <p className="text-center text-sm text-muted-foreground">
            Select a field on the canvas to edit its properties
          </p>
        </div>
      </div>
    );
  }

  const handleChange = (updates: Partial<EditorField>) => {
    onUpdateField(field.id, updates);
  };

  const showTextProps = field.type === "text" || field.type === "field";

  return (
    <div className="flex h-full w-[280px] flex-col border-l bg-card">
      <div className="border-b px-4 py-2">
        <h3 className="text-sm font-semibold">Properties</h3>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* Type badge */}
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Type
          </label>
          <span
            className={cn(
              "inline-block rounded-full px-3 py-1 text-xs font-medium",
              "bg-muted text-muted-foreground",
            )}
          >
            {TYPE_LABELS[field.type]}
          </span>
        </div>

        {/* Position */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              X (mm)
            </label>
            <Input
              type="number"
              step={0.5}
              value={field.x}
              onChange={(e) =>
                handleChange({ x: parseFloat(e.target.value) || 0 })
              }
              className="text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Y (mm)
            </label>
            <Input
              type="number"
              step={0.5}
              value={field.y}
              onChange={(e) =>
                handleChange({ y: parseFloat(e.target.value) || 0 })
              }
              className="text-sm"
            />
          </div>
        </div>

        {/* Width */}
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            Width (mm)
          </label>
          <Input
            type="number"
            step={0.5}
            value={field.width ?? ""}
            onChange={(e) => {
              const val = e.target.value;
              handleChange({
                width: val === "" ? undefined : parseFloat(val) || 0,
              });
            }}
            placeholder="Auto"
            className="text-sm"
          />
        </div>

        {/* Height (for barcode/qr_code) */}
        {(field.type === "barcode" || field.type === "qr_code") && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Height (mm)
            </label>
            <Input
              type="number"
              step={0.5}
              value={field.height ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                handleChange({
                  height: val === "" ? undefined : parseFloat(val) || 0,
                });
              }}
              placeholder="Auto"
              className="text-sm"
            />
          </div>
        )}

        {/* Data Source for barcode/qr_code */}
        {(field.type === "barcode" || field.type === "qr_code") && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Data Source
            </label>
            <SelectField
              value={field.field_key ?? "asset_number"}
              onValueChange={(val) => handleChange({ field_key: val })}
              options={ASSET_FIELD_SELECT_OPTIONS}
              className="text-sm"
            />
          </div>
        )}

        {/* Font Size & Bold (for text/field types) */}
        {showTextProps && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Font Size
              </label>
              <Input
                type="number"
                min={4}
                max={72}
                value={field.font_size ?? 10}
                onChange={(e) =>
                  handleChange({
                    font_size: parseInt(e.target.value, 10) || 10,
                  })
                }
                className="text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="prop-bold"
                checked={field.bold ?? false}
                onCheckedChange={(checked) =>
                  handleChange({ bold: checked === true })
                }
              />
              <label htmlFor="prop-bold" className="text-sm font-medium">
                Bold
              </label>
            </div>
          </>
        )}

        {/* Asset Field selector */}
        {field.type === "field" && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Asset Field
            </label>
            <SelectField
              value={field.field_key ?? ""}
              onValueChange={(val) => {
                const opt = ASSET_FIELD_OPTIONS.find((o) => o.key === val);
                handleChange({
                  field_key: val,
                  label: opt?.label,
                });
              }}
              options={ASSET_FIELD_SELECT_OPTIONS}
              placeholder="Select field..."
              className="text-sm"
            />
          </div>
        )}

        {/* Custom text */}
        {field.type === "text" && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Custom Text
              </label>
              <Input
                type="text"
                value={field.custom_value ?? ""}
                onChange={(e) =>
                  handleChange({ custom_value: e.target.value })
                }
                placeholder="Enter text..."
                className="text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-muted-foreground">
                Label
              </label>
              <Input
                type="text"
                value={field.label ?? ""}
                onChange={(e) => handleChange({ label: e.target.value })}
                placeholder="Optional label"
                className="text-sm"
              />
            </div>
          </>
        )}

        {/* Field label override */}
        {field.type === "field" && (
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Label
            </label>
            <Input
              type="text"
              value={field.label ?? ""}
              onChange={(e) => handleChange({ label: e.target.value })}
              placeholder="Optional label"
              className="text-sm"
            />
          </div>
        )}
      </div>

      {/* Delete */}
      <div className="border-t p-4">
        <button
          type="button"
          onClick={() => onDeleteField(field.id)}
          className="w-full rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
        >
          Delete Field
        </button>
      </div>
    </div>
  );
}
