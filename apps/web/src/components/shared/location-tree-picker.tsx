"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, MapPin, Search } from "lucide-react";
import { useLocationTree } from "@/hooks/use-reference-data";
import { findPath, filterByCity, locationLabel, matchesLocation } from "@/lib/location-tree";
import type { LocationLevel } from "@/lib/location-types";
import type { LocationNode } from "@/types/admin";
import { triggerClass } from "@/components/ui/field-styles";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Where an asset may be placed. A region only groups sites. */
export const ASSET_LEVELS: readonly LocationLevel[] = ["SITE", "AREA"];
const ALL_LEVELS: readonly LocationLevel[] = ["REGION", "SITE", "AREA"];

interface LocationTreePickerProps {
  value: string | null;
  /** Called with the chosen id, or null when the choice is cleared. */
  onChange: (id: string | null) => void;
  /** Text on the button while nothing is chosen. */
  placeholder?: string;
  /** Adds a first row with this text that clears the choice. */
  clearLabel?: string;
  /** Levels that can be chosen. Other levels show only as headings. */
  levels?: readonly LocationLevel[];
  /** Only sites in this city. */
  cityCode?: string;
  /** Leave out this location and everything inside it. */
  excludeId?: string;
  id?: string;
  className?: string;
  disabled?: boolean;
  invalid?: boolean;
  "aria-label"?: string;
  "data-tour"?: string;
}

/**
 * The dropdown for choosing a location, shown as a tree. Archived locations
 * cannot be chosen; one that was chosen earlier is still named on the button.
 */
export default function LocationTreePicker({
  value,
  onChange,
  placeholder = "Select location",
  clearLabel,
  levels = ALL_LEVELS,
  cityCode,
  excludeId,
  id,
  className,
  disabled,
  invalid,
  ...props
}: LocationTreePickerProps) {
  const { data: tree, isLoading, isError } = useLocationTree();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const path = useMemo(() => (value && tree ? findPath(tree, value) : []), [tree, value]);
  const selected = path.at(-1);

  const options = useMemo(() => {
    const inCity = cityCode ? filterByCity(tree ?? [], cityCode) : (tree ?? []);
    return choosable(inCity, levels, excludeId);
  }, [tree, cityCode, levels, excludeId]);
  const shown = useMemo(() => (query.trim() ? search(options, query) : options), [options, query]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };
  const choose = (next: string | null) => {
    onChange(next);
    handleOpenChange(false);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        type="button"
        id={id}
        disabled={disabled}
        aria-label={props["aria-label"]}
        data-tour={props["data-tour"]}
        className={cn(triggerClass, invalid && "border-destructive", className)}
      >
        <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className={cn("min-w-0 flex-1 truncate", !selected && "text-muted-foreground")}>
          {selected
            ? locationLabel({ ...selected, parent: path.at(-2) }) +
              (selected.isActive ? "" : " (archived)")
            : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </PopoverTrigger>

      <PopoverContent className="w-[max(var(--radix-popover-trigger-width),20rem)] max-w-[calc(100vw-1rem)]">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 shrink-0 opacity-50" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            // The picker often sits in a form: Enter must not submit it.
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            placeholder="Search name, city or district…"
            aria-label="Search locations"
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>

        <div className="max-h-72 overflow-y-auto overscroll-contain p-1">
          {clearLabel && !query.trim() && (
            <button
              type="button"
              onClick={() => choose(null)}
              className="flex w-full items-center gap-2 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            >
              <span className="flex-1">{clearLabel}</span>
              {!value && <Check className="h-4 w-4" />}
            </button>
          )}
          {shown.length > 0 ? (
            <ul>
              {shown.map((node) => (
                <TreeNode
                  key={node.id}
                  node={node}
                  depth={0}
                  levels={levels}
                  selectedPath={path}
                  forceExpand={query.trim().length > 0}
                  onSelect={choose}
                />
              ))}
            </ul>
          ) : (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              {isLoading
                ? "Loading locations…"
                : isError
                  ? "Locations could not be loaded."
                  : query.trim()
                    ? "No match."
                    : "No locations to choose from."}
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Active branches that can be chosen from, or that lead to one that can. */
function choosable(
  nodes: readonly LocationNode[],
  levels: readonly LocationLevel[],
  excludeId?: string,
): LocationNode[] {
  return nodes.flatMap((node) => {
    if (!node.isActive || node.id === excludeId) return [];
    const children = choosable(node.children, levels, excludeId);
    return levels.includes(node.level) || children.length > 0 ? [{ ...node, children }] : [];
  });
}

/** A match keeps everything inside it, and the locations above it as context. */
function search(nodes: readonly LocationNode[], query: string): LocationNode[] {
  return nodes.flatMap((node) => {
    if (matchesLocation(node, query)) return [node];
    const children = search(node.children, query);
    return children.length > 0 ? [{ ...node, children }] : [];
  });
}

interface TreeNodeProps {
  node: LocationNode;
  depth: number;
  levels: readonly LocationLevel[];
  selectedPath: readonly LocationNode[];
  forceExpand: boolean;
  onSelect: (id: string) => void;
}

function TreeNode({ node, depth, levels, selectedPath, forceExpand, onSelect }: TreeNodeProps) {
  const isSelected = selectedPath.at(-1)?.id === node.id;
  // Regions start open, so every site is visible at once.
  const [expanded, setExpanded] = useState(
    node.level === "REGION" || (!isSelected && selectedPath.some((n) => n.id === node.id)),
  );
  const isExpanded = forceExpand || expanded;
  const hasChildren = node.children.length > 0;
  const canSelect = levels.includes(node.level);
  const place = [node.district, node.city].filter(Boolean).join(", ");
  const toggle = () => setExpanded((v) => !v);

  return (
    <li>
      <div
        className={cn(
          "flex items-center gap-1 rounded-sm pr-2 text-sm hover:bg-accent focus-within:bg-accent",
          isSelected && "font-medium",
        )}
        style={{ paddingLeft: `${depth * 16}px` }}
      >
        <button
          type="button"
          onClick={toggle}
          aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.name}`}
          className={cn(
            "flex h-8 w-6 shrink-0 items-center justify-center text-muted-foreground",
            !hasChildren && "invisible",
          )}
        >
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </button>
        <button
          type="button"
          onClick={() => (canSelect ? onSelect(node.id) : toggle())}
          className={cn(
            "min-w-0 flex-1 py-1.5 text-left outline-none",
            !canSelect && "text-muted-foreground",
          )}
        >
          <span className="block truncate">{node.name}</span>
          {place && (
            <span className="block truncate text-xs font-normal text-muted-foreground">{place}</span>
          )}
        </button>
        {isSelected && <Check className="h-4 w-4 shrink-0" />}
      </div>

      {hasChildren && isExpanded && (
        <ul>
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              levels={levels}
              selectedPath={selectedPath}
              forceExpand={forceExpand}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
