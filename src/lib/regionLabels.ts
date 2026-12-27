/**
 * Bundled country, Indian state/UT, and global sub-region label utilities.
 * Pure, SSR-safe helpers shared by 2D Leaflet, 3D MapLibre globe, and offline reverse-geocoding.
 */
import rawRegionLabels from "@/data/regionLabels.json";

export type RegionLabelTier = "country" | "state";

export interface RegionLabelEntry {
  name: string;
  lat: number;
  lng: number;
  tier: RegionLabelTier;
  country?: string;
}

export const REGION_LABELS: ReadonlyArray<RegionLabelEntry> =
  rawRegionLabels as RegionLabelEntry[];

/** Basemap styles rendered on a dark canvas that benefit from light text + dark halo labels. */
const DARK_BASEMAP_STYLES = new Set([
  "satellite",
  "dark",
  "wind",
  "humidity",
  "temperature",
  "precipitation",
  "radar",
]);

/** Label contrast tone: light ink on dark/satellite basemaps, dark ink on light terrain/street maps. */
export function labelToneForBasemap(style: string): "light" | "dark" {
  return DARK_BASEMAP_STYLES.has(style) ? "light" : "dark";
}

export interface ZoomFilteredRegionLabel extends RegionLabelEntry {
  /** Higher values win collision culling when labels overlap. */
  priority: number;
  /** Subtle style at high field zoom so city/farm pins remain dominant. */
  subtle: boolean;
}

/**
 * Altitude/zoom LOD filtering shared by the 2D Leaflet map and 3D MapLibre globe:
 * - Far orbital zoom (< 3.8): country names only.
 * - Regional zoom (3.8 .. < 9.5): state/region names (prioritized) + subtle country names.
 * - Close zoom (>= 9.5): state names stay visible subtly alongside farm/city markers.
 */
export function filterRegionLabelsForZoom(zoom: number): ZoomFilteredRegionLabel[] {
  const safeZoom = Number.isFinite(zoom) ? zoom : 2.6;

  if (safeZoom < 3.8) {
    return REGION_LABELS.filter((entry) => entry.tier === "country").map((entry) => ({
      ...entry,
      priority: 10,
      subtle: false,
    }));
  }

  if (safeZoom < 9.5) {
    return REGION_LABELS.map((entry) => ({
      ...entry,
      priority: entry.tier === "state" ? (entry.country === "India" ? 30 : 22) : 12,
      subtle: entry.tier === "country",
    }));
  }

  return REGION_LABELS.filter((entry) => entry.tier === "state").map((entry) => ({
    ...entry,
    priority: entry.country === "India" ? 30 : 22,
    subtle: true,
  }));
}

/** Great-circle distance in kilometers (Haversine formula). */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface NearestRegionMatch {
  state?: string;
  country: string;
  label: string;
  distanceKm: number;
}

/**
 * Resolves the nearest bundled state/region centroid (offline / rate-limit fallback for reverse geocoding).
 * Prefers Indian states/UTs and global sub-regions within sensible radii, then falls back to country centroids.
 */
export function findNearestRegion(lat: number, lon: number): NearestRegionMatch | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

  let bestState: { entry: RegionLabelEntry; dist: number } | null = null;
  let bestCountry: { entry: RegionLabelEntry; dist: number } | null = null;

  for (const entry of REGION_LABELS) {
    const dist = haversineKm(lat, lon, entry.lat, entry.lng);
    if (entry.tier === "state") {
      if (!bestState || dist < bestState.dist) {
        bestState = { entry, dist };
      }
    } else if (!bestCountry || dist < bestCountry.dist) {
      bestCountry = { entry, dist };
    }
  }

  // Prefer state/UT match when within reasonable regional bounds (India <= 550km, global <= 850km).
  if (bestState) {
    const maxStateRadiusKm = bestState.entry.country === "India" ? 550 : 850;
    if (bestState.dist <= maxStateRadiusKm) {
      const country = bestState.entry.country || bestCountry?.entry.name || "";
      const stateName = bestState.entry.name.replace(/\s*\(PK\)$/, "");
      return {
        state: stateName,
        country,
        label: country ? `${stateName}, ${country}` : stateName,
        distanceKm: Math.round(bestState.dist),
      };
    }
  }

  if (bestCountry && bestCountry.dist <= 2200) {
    return {
      country: bestCountry.entry.name,
      label: bestCountry.entry.name,
      distanceKm: Math.round(bestCountry.dist),
    };
  }

  return null;
}
