import type { LocationLevel, LocationType } from '@prisma/client';

export interface LocationTreeNode {
  id: string;
  name: string;
  code: string;
  type: LocationType;
  level: LocationLevel;
  holdsStock: boolean;
  parentId: string | null;
  isActive: boolean;
  address: string | null;
  city: string | null;
  province: string | null;
  cityCode: string | null;
  district: string | null;
  /** Assets pinned to this exact location (not descendants). */
  directAssetCount: number;
  /** Assets in this location plus the entire descendant subtree. */
  subtreeAssetCount: number;
  children: LocationTreeNode[];
}

export interface LocationListFilters {
  type?: LocationType;
  level?: LocationLevel;
  cityCode?: string;
  isActive?: boolean;
  search?: string;
}
