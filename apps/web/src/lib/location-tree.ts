import type { LocationNode } from "@/types/admin";

/** From the root down to the location itself; empty when it is not in the tree. */
export function findPath(nodes: readonly LocationNode[], id: string): LocationNode[] {
  for (const node of nodes) {
    if (node.id === id) return [node];
    const below = findPath(node.children, id);
    if (below.length > 0) return [node, ...below];
  }
  return [];
}

/** True when the name, code, city or district contains the text. */
export function matchesLocation(node: LocationNode, query: string): boolean {
  const q = query.trim().toLowerCase();
  return [node.name, node.code, node.city, node.district].some((text) =>
    text?.toLowerCase().includes(q),
  );
}

/** The cities that have a site, for a city filter. */
export function citiesWithSites(nodes: readonly LocationNode[]): { value: string; label: string }[] {
  const cities = new Map<string, string>();
  const walk = (list: readonly LocationNode[]) => {
    for (const node of list) {
      if (node.isActive && node.cityCode && node.city) cities.set(node.cityCode, node.city);
      walk(node.children);
    }
  };
  walk(nodes);
  return Array.from(cities, ([value, label]) => ({ value, label })).sort((a, b) =>
    a.label.localeCompare(b.label),
  );
}

/** Keeps the sites in one city, with the regions above and sub-areas below them. */
export function filterByCity(nodes: readonly LocationNode[], cityCode: string): LocationNode[] {
  return nodes.flatMap((node) => {
    if (node.level === "SITE") return node.cityCode === cityCode ? [node] : [];
    const children = filterByCity(node.children, cityCode);
    return children.length > 0 ? [{ ...node, children }] : [];
  });
}

/** "Pondok Indah › Lantai 2" for a sub-area, otherwise just the name. */
export function locationLabel(location: {
  name: string;
  level?: string;
  parent?: { name: string } | null;
}): string {
  return location.level === "AREA" && location.parent
    ? `${location.parent.name} › ${location.name}`
    : location.name;
}
