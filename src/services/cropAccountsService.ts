import {
  getCatalogCropById,
  parseCropDurationDays,
  type CatalogCropEntry,
} from "@/services/cropCareAndSeasonEngine";
import { detectAgroClimaticZone } from "@/data/cropSuitabilityAtlas";
import { findNearestRegion } from "@/lib/regionLabels";

/**
 * Ensures saved or rendered crop account labels never display corrupt values such as
 * "0", "0 India", "null", "undefined", or blank strings.
 */
export function resolveCleanRegionLabel(
  rawLabel: string | undefined | null,
  lat: number,
  lon: number,
): string {
  const trimmed = typeof rawLabel === "string" ? rawLabel.trim() : "";
  const isCorrupt =
    !trimmed ||
    trimmed === "Field Target" ||
    /^0(\s|,|$)/i.test(trimmed) ||
    /\b(undefined|null|nan)\b/i.test(trimmed);
  if (!isCorrupt) return trimmed;

  const nearest = findNearestRegion(lat, lon);
  if (nearest?.label) return nearest.label;

  const zone = detectAgroClimaticZone(lat, lon);
  if (zone?.name) return zone.name;

  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(2)}°${ns}, ${Math.abs(lon).toFixed(2)}°${ew}`;
}

export const CROP_ACCOUNTS_STORAGE_KEY = "agrospace_crop_accounts_v1";
export const ACTIVE_CROP_ACCOUNT_STORAGE_KEY = "agrospace_active_crop_account_v1";
export const CROP_ACCOUNTS_EVENT = "agrospace-crop-accounts-changed";

export type DetailedGrowthStage = "Seedling" | "Vegetative" | "Flowering" | "Maturity/Harvest";

export interface CropAccount {
  id: string;
  cropId: string;
  cropName: string;
  localName?: string | undefined;
  plantingDateTime: string; // YYYY-MM-DDTHH:mm
  acres: number;
  lat: number;
  lon: number;
  regionLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface DetailedCropCycleInfo {
  dayNumber: number;
  elapsedHours: number;
  daysUntilPlanting: number;
  totalDurationDays: number;
  progressPct: number;
  stage: DetailedGrowthStage;
  targetHarvestDateIso: string;
  targetHarvestLabel: string;
  daysToHarvest: number;
  plantingDateObj: Date;
}

export function formatDateTimeLocalValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function parseDateTimeLocal(value: string): Date {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!match) return new Date(2026, 11, 1, 7, 0, 0);
  const y = Number.parseInt(match[1] ?? "2026", 10);
  const m = Number.parseInt(match[2] ?? "12", 10) - 1;
  const d = Number.parseInt(match[3] ?? "1", 10);
  const hh = Number.parseInt(match[4] ?? "7", 10);
  const mm = Number.parseInt(match[5] ?? "0", 10);
  return new Date(y, m, d, hh, mm, 0);
}

function notifyAccountsChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CROP_ACCOUNTS_EVENT));
}

function sanitizeAccount(raw: Partial<CropAccount>): CropAccount | null {
  if (!raw || typeof raw.id !== "string" || !raw.id) return null;
  const crop = getCatalogCropById(typeof raw.cropId === "string" ? raw.cropId : "");
  const acres =
    typeof raw.acres === "number" && Number.isFinite(raw.acres) && raw.acres > 0
      ? Math.round(raw.acres * 100) / 100
      : 1;
  const plantingDateTime =
    typeof raw.plantingDateTime === "string" && /^\d{4}-\d{2}-\d{2}/.test(raw.plantingDateTime)
      ? raw.plantingDateTime.length === 10
        ? `${raw.plantingDateTime}T07:00`
        : raw.plantingDateTime.slice(0, 16)
      : formatDateTimeLocalValue(new Date());

  return {
    id: raw.id,
    cropId: crop.id,
    cropName: crop.name,
    localName: crop.localName,
    plantingDateTime,
    acres,
    lat: typeof raw.lat === "number" && Number.isFinite(raw.lat) ? raw.lat : 12.6622,
    lon: typeof raw.lon === "number" && Number.isFinite(raw.lon) ? raw.lon : 77.4503,
    regionLabel: resolveCleanRegionLabel(
      raw.regionLabel,
      typeof raw.lat === "number" && Number.isFinite(raw.lat) ? raw.lat : 12.6622,
      typeof raw.lon === "number" && Number.isFinite(raw.lon) ? raw.lon : 77.4503,
    ),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : new Date().toISOString(),
  };
}

export function loadCropAccounts(): CropAccount[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CROP_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: CropAccount[] = [];
    for (const item of parsed) {
      const cleaned = sanitizeAccount(item as Partial<CropAccount>);
      if (cleaned) out.push(cleaned);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveCropAccounts(accounts: CropAccount[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CROP_ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
    notifyAccountsChanged();
  } catch {
    // Ignore storage quota issues
  }
}

export function getActiveCropAccountId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_CROP_ACCOUNT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setActiveCropAccountId(accountId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (accountId) {
      window.localStorage.setItem(ACTIVE_CROP_ACCOUNT_STORAGE_KEY, accountId);
    } else {
      window.localStorage.removeItem(ACTIVE_CROP_ACCOUNT_STORAGE_KEY);
    }
    notifyAccountsChanged();
  } catch {
    // Ignore storage quota issues
  }
}

export function getCropAccountById(accountId: string): CropAccount | null {
  const list = loadCropAccounts();
  return list.find((a) => a.id === accountId) ?? null;
}

export function createCropAccount(input: {
  cropId: string;
  lat: number;
  lon: number;
  regionLabel: string;
  plantingDateTime?: string;
  acres?: number;
}): CropAccount {
  const crop = getCatalogCropById(input.cropId);
  const now = new Date();
  const suffix = Math.random().toString(36).slice(2, 7);
  const id = `crop-${crop.id}-${Date.now().toString(36)}-${suffix}`;
  const plantingDateTime =
    input.plantingDateTime && /^\d{4}-\d{2}-\d{2}/.test(input.plantingDateTime)
      ? input.plantingDateTime.length === 10
        ? `${input.plantingDateTime}T07:00`
        : input.plantingDateTime.slice(0, 16)
      : formatDateTimeLocalValue(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7, 0));

  const account: CropAccount = {
    id,
    cropId: crop.id,
    cropName: crop.name,
    localName: crop.localName,
    plantingDateTime,
    acres:
      typeof input.acres === "number" && Number.isFinite(input.acres) && input.acres > 0
        ? Math.round(input.acres * 100) / 100
        : 1.0,
    lat: Math.round(input.lat * 10000) / 10000,
    lon: Math.round(input.lon * 10000) / 10000,
    regionLabel: resolveCleanRegionLabel(input.regionLabel, input.lat, input.lon),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const existing = loadCropAccounts();
  const next = [account, ...existing];
  saveCropAccounts(next);
  setActiveCropAccountId(account.id);
  return account;
}

export function updateCropAccount(
  accountId: string,
  patch: Partial<
    Pick<CropAccount, "cropId" | "plantingDateTime" | "acres" | "lat" | "lon" | "regionLabel">
  >,
): CropAccount | null {
  const accounts = loadCropAccounts();
  const idx = accounts.findIndex((a) => a.id === accountId);
  if (idx === -1) return null;
  const current = accounts[idx]!;
  const crop = patch.cropId ? getCatalogCropById(patch.cropId) : getCatalogCropById(current.cropId);

  const nextAcres =
    typeof patch.acres === "number" && Number.isFinite(patch.acres) && patch.acres > 0
      ? Math.round(patch.acres * 100) / 100
      : current.acres;

  const updated: CropAccount = {
    ...current,
    cropId: crop.id,
    cropName: crop.name,
    localName: crop.localName,
    plantingDateTime: patch.plantingDateTime ?? current.plantingDateTime,
    acres: nextAcres,
    lat: typeof patch.lat === "number" ? Math.round(patch.lat * 10000) / 10000 : current.lat,
    lon: typeof patch.lon === "number" ? Math.round(patch.lon * 10000) / 10000 : current.lon,
    regionLabel: resolveCleanRegionLabel(
      patch.regionLabel ?? current.regionLabel,
      typeof patch.lat === "number" ? patch.lat : current.lat,
      typeof patch.lon === "number" ? patch.lon : current.lon,
    ),
    updatedAt: new Date().toISOString(),
  };

  const next = accounts.slice();
  next[idx] = updated;
  saveCropAccounts(next);
  return updated;
}

export function deleteCropAccount(accountId: string): CropAccount[] {
  const next = loadCropAccounts().filter((a) => a.id !== accountId);
  saveCropAccounts(next);
  if (getActiveCropAccountId() === accountId) {
    setActiveCropAccountId(next[0]?.id ?? null);
  }
  return next;
}

export function computeDetailedAccountCycle(
  crop: CatalogCropEntry,
  plantingDateTime: string,
  referenceDate: Date = new Date(),
): DetailedCropCycleInfo {
  const totalDurationDays = parseCropDurationDays(crop.durationDays);
  const plantingDateObj = parseDateTimeLocal(plantingDateTime);

  const plantDayUtc = Date.UTC(
    plantingDateObj.getFullYear(),
    plantingDateObj.getMonth(),
    plantingDateObj.getDate(),
  );
  const refDayUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );

  const diffDays = Math.floor((refDayUtc - plantDayUtc) / 86_400_000);
  const diffHoursRaw = Math.floor(
    (referenceDate.getTime() - plantingDateObj.getTime()) / 3_600_000,
  );
  const harvestDate = new Date(
    plantingDateObj.getFullYear(),
    plantingDateObj.getMonth(),
    plantingDateObj.getDate() + totalDurationDays - 1,
  );
  const hy = harvestDate.getFullYear();
  const hm = String(harvestDate.getMonth() + 1).padStart(2, "0");
  const hd = String(harvestDate.getDate()).padStart(2, "0");
  const targetHarvestDateIso = `${hy}-${hm}-${hd}`;
  const targetHarvestLabel = harvestDate.toLocaleDateString("en-US", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  if (diffDays < 0) {
    return {
      dayNumber: 0,
      elapsedHours: 0,
      daysUntilPlanting: Math.abs(diffDays),
      totalDurationDays,
      progressPct: 0,
      stage: "Seedling",
      targetHarvestDateIso,
      targetHarvestLabel,
      daysToHarvest: Math.abs(diffDays) + totalDurationDays,
      plantingDateObj,
    };
  }

  const dayNumber = diffDays + 1;
  const ratio = dayNumber / Math.max(1, totalDurationDays);
  const stage: DetailedGrowthStage =
    ratio <= 0.2
      ? "Seedling"
      : ratio <= 0.52
        ? "Vegetative"
        : ratio <= 0.8
          ? "Flowering"
          : "Maturity/Harvest";

  return {
    dayNumber,
    elapsedHours: Math.max(0, diffHoursRaw),
    daysUntilPlanting: 0,
    totalDurationDays,
    progressPct: Math.min(100, Math.round(ratio * 100)),
    stage,
    targetHarvestDateIso,
    targetHarvestLabel,
    daysToHarvest: Math.max(0, totalDurationDays - dayNumber),
    plantingDateObj,
  };
}
