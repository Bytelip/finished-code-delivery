import {
  CROP_SUITABILITY_ATLAS,
  detectAgroClimaticZone,
  evaluateCropSuitability,
  type AgroClimaticZone,
  type CropAtlasEntry,
  type CropCategory,
  type CropSeason,
  type LiveTelemetryContext,
} from "@/data/cropSuitabilityAtlas";
import { GLOBAL_CROP_ATLAS_600, type CropAtlas600Entry } from "@/data/globalCropAtlas600";
import type { AgroTelemetry, Irrigation, Season } from "@/types/agroSpace";
import type { DailyMeteorologyPoint } from "@/services/openMeteoDailyService";

export const GROWTH_STAGES = ["Seedling", "Vegetative", "Flowering", "Fruiting/Harvest"] as const;

export type GrowthStage = (typeof GROWTH_STAGES)[number];
export type GrowthStageSelection = GrowthStage | "Auto";

export interface MyCropState {
  cropId: string;
  plantingDate: string; // YYYY-MM-DD or ""
  growthStage: GrowthStageSelection;
}

export const MY_CROP_STORAGE_KEY = "agrospace_my_crop_v1";
export const DEFAULT_MY_CROP_ID = "finger-millet";

export interface CatalogCropEntry {
  id: string;
  name: string;
  localName?: string | undefined;
  botanicalName?: string | undefined;
  category: string;
  season: CropSeason;
  durationDays: string;
  waterRequirementMm: number;
  droughtTolerance: "High" | "Moderate" | "Low";
  agronomicNotes: string;
  source: "india-atlas" | "global-atlas";
  indiaEntry?: CropAtlasEntry | undefined;
  globalEntry?: CropAtlas600Entry | undefined;
}

function buildCropCatalog(): CatalogCropEntry[] {
  const seenNames = new Set<string>();
  const items: CatalogCropEntry[] = [];

  for (const c of CROP_SUITABILITY_ATLAS) {
    seenNames.add(c.name.toLowerCase());
    items.push({
      id: c.id,
      name: c.name,
      localName: c.localName,
      botanicalName: c.botanicalName,
      category: c.category,
      season: c.season,
      durationDays: c.durationDays,
      waterRequirementMm: c.waterRequirementMm,
      droughtTolerance: c.droughtTolerance,
      agronomicNotes: c.agronomicNotes,
      source: "india-atlas",
      indiaEntry: c,
    });
  }

  for (const g of GLOBAL_CROP_ATLAS_600) {
    const key = g.name.toLowerCase();
    if (seenNames.has(key) || items.some((x) => x.id === g.id)) continue;
    seenNames.add(key);
    items.push({
      id: g.id,
      name: g.name,
      botanicalName: g.botanicalName,
      category: g.category,
      season: g.season,
      durationDays: g.durationDays,
      waterRequirementMm: g.waterRequirementMm,
      droughtTolerance: g.droughtTolerance,
      agronomicNotes: g.agronomicNotes,
      source: "global-atlas",
      globalEntry: g,
    });
  }

  return items;
}

export const MY_CROP_CATALOG: readonly CatalogCropEntry[] = buildCropCatalog();

const MY_CROP_BY_ID = new Map(MY_CROP_CATALOG.map((c) => [c.id, c]));

export function getCatalogCropById(cropId: string): CatalogCropEntry {
  return MY_CROP_BY_ID.get(cropId) ?? MY_CROP_BY_ID.get(DEFAULT_MY_CROP_ID) ?? MY_CROP_CATALOG[0]!;
}

export function loadMyCropState(): MyCropState {
  const fallback: MyCropState = {
    cropId: DEFAULT_MY_CROP_ID,
    plantingDate: "",
    growthStage: "Auto",
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(MY_CROP_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<MyCropState>;
    const cropId =
      typeof parsed.cropId === "string" && MY_CROP_BY_ID.has(parsed.cropId)
        ? parsed.cropId
        : DEFAULT_MY_CROP_ID;
    const plantingDate =
      typeof parsed.plantingDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.plantingDate)
        ? parsed.plantingDate
        : "";
    const growthStage: GrowthStageSelection =
      parsed.growthStage === "Auto" ||
      (GROWTH_STAGES as readonly string[]).includes(String(parsed.growthStage))
        ? (parsed.growthStage as GrowthStageSelection)
        : "Auto";
    return { cropId, plantingDate, growthStage };
  } catch {
    return fallback;
  }
}

export function saveMyCropState(state: MyCropState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MY_CROP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function filterCatalogCrops(
  query: string,
  categoryFilter: string = "ALL",
  atlasScope: "india" | "all" = "india",
): CatalogCropEntry[] {
  let list =
    atlasScope === "india"
      ? MY_CROP_CATALOG.filter(
          (c) => c.source === "india-atlas" || c.globalEntry?.commercialInIndia,
        )
      : [...MY_CROP_CATALOG];

  if (categoryFilter !== "ALL") {
    list = list.filter((c) => c.category === categoryFilter);
  }

  const trimmed = query.trim().toLowerCase();
  if (trimmed) {
    list = list.filter(
      (c) =>
        c.name.toLowerCase().includes(trimmed) ||
        (c.localName?.toLowerCase().includes(trimmed) ?? false) ||
        (c.botanicalName?.toLowerCase().includes(trimmed) ?? false) ||
        c.category.toLowerCase().includes(trimmed) ||
        c.season.toLowerCase().includes(trimmed),
    );
  }

  return list;
}

export function getAtlasCategories(atlasScope: "india" | "all" = "india"): string[] {
  const sourceList =
    atlasScope === "india"
      ? MY_CROP_CATALOG.filter(
          (c) => c.source === "india-atlas" || c.globalEntry?.commercialInIndia,
        )
      : MY_CROP_CATALOG;
  return Array.from(new Set(sourceList.map((c) => c.category)));
}

export function parseCropDurationDays(durationStr: string): number {
  const nums = durationStr.match(/\d+/g)?.map((n) => Number.parseInt(n, 10)) ?? [];
  if (nums.length >= 2) {
    return Math.round(((nums[0] ?? 90) + (nums[1] ?? 90)) / 2);
  }
  if (nums.length === 1) {
    return Math.min(365, Math.max(45, nums[0] ?? 100));
  }
  return 110;
}

export interface CropCycleStatus {
  dayNumber: number;
  isEstimatedDay: boolean;
  daysUntilPlanting: number;
  targetDurationDays: number;
  progressPct: number;
  derivedStage: GrowthStage;
  activeStage: GrowthStage;
  stageBadgeLabel: string;
}

const STAGE_PROGRESS_REPRESENTATIVE: Record<GrowthStage, number> = {
  Seedling: 0.12,
  Vegetative: 0.36,
  Flowering: 0.65,
  "Fruiting/Harvest": 0.88,
};

export function computeCropCycleStatus(
  crop: CatalogCropEntry,
  plantingDate: string,
  selectedStage: GrowthStageSelection,
  referenceDate: Date = new Date(),
): CropCycleStatus {
  const targetDurationDays = parseCropDurationDays(crop.durationDays);
  const refUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );

  if (plantingDate && /^\d{4}-\d{2}-\d{2}$/.test(plantingDate)) {
    const parts = plantingDate.split("-").map((n) => Number.parseInt(n, 10));
    const py = parts[0] ?? 2026;
    const pm = (parts[1] ?? 1) - 1;
    const pd = parts[2] ?? 1;
    const plantUtc = Date.UTC(py, pm, pd);
    const diffDays = Math.floor((refUtc - plantUtc) / 86_400_000);

    if (diffDays < 0) {
      const daysUntilPlanting = Math.abs(diffDays);
      const activeStage: GrowthStage = selectedStage === "Auto" ? "Seedling" : selectedStage;
      return {
        dayNumber: 0,
        isEstimatedDay: false,
        daysUntilPlanting,
        targetDurationDays,
        progressPct: 0,
        derivedStage: "Seedling",
        activeStage,
        stageBadgeLabel: `Pre-sow (-${daysUntilPlanting}d) · ${activeStage}`,
      };
    }

    const dayNumber = diffDays + 1;
    const ratio = dayNumber / Math.max(1, targetDurationDays);
    const derivedStage: GrowthStage =
      ratio <= 0.2
        ? "Seedling"
        : ratio <= 0.52
          ? "Vegetative"
          : ratio <= 0.8
            ? "Flowering"
            : "Fruiting/Harvest";
    const activeStage: GrowthStage = selectedStage === "Auto" ? derivedStage : selectedStage;
    const progressPct = Math.min(100, Math.round(ratio * 100));

    return {
      dayNumber,
      isEstimatedDay: false,
      daysUntilPlanting: 0,
      targetDurationDays,
      progressPct,
      derivedStage,
      activeStage,
      stageBadgeLabel: `Day ${dayNumber} · ${activeStage}`,
    };
  }

  const activeStage: GrowthStage = selectedStage === "Auto" ? "Vegetative" : selectedStage;
  const estRatio = STAGE_PROGRESS_REPRESENTATIVE[activeStage];
  const dayNumber = Math.max(1, Math.round(targetDurationDays * estRatio));
  const progressPct = Math.round(estRatio * 100);

  return {
    dayNumber,
    isEstimatedDay: true,
    daysUntilPlanting: 0,
    targetDurationDays,
    progressPct,
    derivedStage: activeStage,
    activeStage,
    stageBadgeLabel: `Est. Day ${dayNumber} · ${activeStage}`,
  };
}

/**
 * Evaluates current map coordinate suitability for any CatalogCropEntry (live sync across 3D/2D).
 */
export function evaluateCatalogCropSuitability(
  crop: CatalogCropEntry,
  telemetry: AgroTelemetry,
): {
  score: number;
  tier: "Optimal" | "Favourable" | "Moderate" | "High Risk";
  zoneName: string;
  note: string;
} {
  const zone = detectAgroClimaticZone(telemetry.input.lat, telemetry.input.lon);
  const rawSmap = telemetry.layers?.["SMAP Moisture"]?.value ?? telemetry.soil[0]?.sm0_5 ?? 32;
  const smapMoisture = typeof rawSmap === "number" && rawSmap <= 1 ? rawSmap * 100 : rawSmap;
  const ecostressESI = telemetry.layers?.["ECOSTRESS ESI"]?.value ?? 0.72;
  const ctx: LiveTelemetryContext = {
    smapMoisture,
    borewellDepthM: telemetry.input.borewellDepth,
    ecostressESI,
    scenario: telemetry.input.scenario,
    isDrought:
      telemetry.input.scenario === "Severe Drought" ||
      smapMoisture < 26 ||
      telemetry.hazards.some((h) => h.id === "drought" && h.severity !== "nominal"),
  };

  if (crop.indiaEntry) {
    const evalRes = evaluateCropSuitability(crop.indiaEntry, zone, ctx);
    const tier =
      evalRes.adjustedScore >= 82
        ? "Optimal"
        : evalRes.adjustedScore >= 68
          ? "Favourable"
          : evalRes.adjustedScore >= 52
            ? "Moderate"
            : "High Risk";
    return {
      score: Math.round(evalRes.adjustedScore),
      tier,
      zoneName: zone.name,
      note: evalRes.hardFilterMessage ?? `Zone ${zone.zoneNumber} (${zone.name}) baseline`,
    };
  }

  // Fallback calculation for extended Global Atlas entries using the exact same weighted factors
  const g = crop.globalEntry;
  if (!g) {
    return { score: 70, tier: "Favourable", zoneName: zone.name, note: zone.description };
  }
  const pseudoAtlas: CropAtlasEntry = {
    id: g.id,
    name: g.name,
    botanicalName: g.botanicalName,
    category: "Cereals & Millets" as CropCategory,
    season: g.season,
    durationDays: g.durationDays,
    waterRequirementMm: g.waterRequirementMm,
    factors: g.factors,
    baseScore: g.baseScore,
    primaryZones: [zone.zoneNumber],
    droughtTolerance: g.droughtTolerance,
    agronomicNotes: g.agronomicNotes,
  };
  const evalRes = evaluateCropSuitability(pseudoAtlas, zone, ctx);
  const tier =
    evalRes.adjustedScore >= 82
      ? "Optimal"
      : evalRes.adjustedScore >= 68
        ? "Favourable"
        : evalRes.adjustedScore >= 52
          ? "Moderate"
          : "High Risk";
  return {
    score: Math.round(evalRes.adjustedScore),
    tier,
    zoneName: zone.name,
    note: evalRes.hardFilterMessage ?? `${g.section} · ${zone.name}`,
  };
}

// ============================================================================
// 2. AUTOMATIC TIME-BASED SEASON DETECTION
// ============================================================================

export type ActiveSeasonId = "Kharif" | "Rabi" | "Zaid" | "Spring" | "Summer" | "Autumn" | "Winter";

export interface DetectedSeasonInfo {
  id: ActiveSeasonId;
  name: string;
  hydroSeason: Season;
  monthRange: string;
  daysRemaining: number;
  totalDays: number;
  progressPct: number;
  isIndia: boolean;
  hemisphere: "Northern" | "Southern";
  systemLabel: string;
  agroClimaticZone: AgroClimaticZone | null;
}

const NON_INDIA_HINTS = [
  "usa",
  "united states",
  "uk",
  "united kingdom",
  "brazil",
  "australia",
  "france",
  "germany",
  "canada",
  "japan",
  "kenya",
  "mexico",
  "spain",
  "italy",
  "argentina",
  "chile",
];

export function isIndiaLocation(lat: number, lon: number, regionLabel?: string): boolean {
  const lower = (regionLabel ?? "").toLowerCase();
  if (lower.includes("india")) return true;
  if (NON_INDIA_HINTS.some((hint) => lower.includes(hint))) return false;
  return lat >= 6.5 && lat <= 37.5 && lon >= 68.0 && lon <= 97.5;
}

function utcDaysInclusive(startUtc: number, endUtc: number): number {
  return Math.max(1, Math.floor((endUtc - startUtc) / 86_400_000) + 1);
}

export function detectActiveSeason(
  lat: number,
  lon: number,
  referenceDate: Date = new Date(),
  regionLabel?: string,
): DetectedSeasonInfo {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1; // 1..12
  const day = referenceDate.getDate();
  const currentUtc = Date.UTC(year, month - 1, day);
  const hemisphere: "Northern" | "Southern" = lat >= 0 ? "Northern" : "Southern";
  const inIndia = isIndiaLocation(lat, lon, regionLabel);
  const agroClimaticZone = inIndia ? detectAgroClimaticZone(lat, lon) : null;

  if (inIndia) {
    // Kharif: June 1 – October 31
    if (month >= 6 && month <= 10) {
      const startUtc = Date.UTC(year, 5, 1);
      const endUtc = Date.UTC(year, 9, 31);
      const totalDays = utcDaysInclusive(startUtc, endUtc);
      const daysRemaining = utcDaysInclusive(currentUtc, endUtc);
      const elapsed = totalDays - daysRemaining + 1;
      return {
        id: "Kharif",
        name: "Kharif",
        hydroSeason: "Kharif",
        monthRange: "June–October",
        daysRemaining,
        totalDays,
        progressPct: Math.min(100, Math.max(1, Math.round((elapsed / totalDays) * 100))),
        isIndia: true,
        hemisphere,
        systemLabel: "India Crop Calendar (Kharif · Monsoon)",
        agroClimaticZone,
      };
    }

    // Zaid / Summer: March 16 – May 31
    if ((month === 3 && day >= 16) || month === 4 || month === 5) {
      const startUtc = Date.UTC(year, 2, 16);
      const endUtc = Date.UTC(year, 4, 31);
      const totalDays = utcDaysInclusive(startUtc, endUtc);
      const daysRemaining = utcDaysInclusive(currentUtc, endUtc);
      const elapsed = totalDays - daysRemaining + 1;
      return {
        id: "Zaid",
        name: "Zaid / Summer",
        hydroSeason: "Zaid",
        monthRange: "March–May",
        daysRemaining,
        totalDays,
        progressPct: Math.min(100, Math.max(1, Math.round((elapsed / totalDays) * 100))),
        isIndia: true,
        hemisphere,
        systemLabel: "India Crop Calendar (Zaid · Dry Summer)",
        agroClimaticZone,
      };
    }

    // Rabi: November 1 – March 15
    const rabiStartYear = month >= 11 ? year : year - 1;
    const rabiEndYear = month >= 11 ? year + 1 : year;
    const startUtc = Date.UTC(rabiStartYear, 10, 1);
    const endUtc = Date.UTC(rabiEndYear, 2, 15);
    const totalDays = utcDaysInclusive(startUtc, endUtc);
    const daysRemaining = utcDaysInclusive(currentUtc, endUtc);
    const elapsed = totalDays - daysRemaining + 1;
    return {
      id: "Rabi",
      name: "Rabi",
      hydroSeason: "Rabi",
      monthRange: "November–March",
      daysRemaining,
      totalDays,
      progressPct: Math.min(100, Math.max(1, Math.round((elapsed / totalDays) * 100))),
      isIndia: true,
      hemisphere,
      systemLabel: "India Crop Calendar (Rabi · Cool Winter)",
      agroClimaticZone,
    };
  }

  // Global Fallback: Climate Meteorological Seasons by Hemisphere
  let id: ActiveSeasonId;
  let monthRange: string;
  let startUtc: number;
  let endUtc: number;
  let hydroSeason: Season;

  if (month >= 3 && month <= 5) {
    id = hemisphere === "Northern" ? "Spring" : "Autumn";
    monthRange = "March–May";
    startUtc = Date.UTC(year, 2, 1);
    endUtc = Date.UTC(year, 4, 31);
    hydroSeason = hemisphere === "Northern" ? "Zaid" : "Kharif";
  } else if (month >= 6 && month <= 8) {
    id = hemisphere === "Northern" ? "Summer" : "Winter";
    monthRange = "June–August";
    startUtc = Date.UTC(year, 5, 1);
    endUtc = Date.UTC(year, 7, 31);
    hydroSeason = hemisphere === "Northern" ? "Kharif" : "Rabi";
  } else if (month >= 9 && month <= 11) {
    id = hemisphere === "Northern" ? "Autumn" : "Spring";
    monthRange = "September–November";
    startUtc = Date.UTC(year, 8, 1);
    endUtc = Date.UTC(year, 10, 30);
    hydroSeason = hemisphere === "Northern" ? (month >= 11 ? "Rabi" : "Kharif") : "Zaid";
  } else {
    id = hemisphere === "Northern" ? "Winter" : "Summer";
    monthRange = "December–February";
    const startY = month === 12 ? year : year - 1;
    const febEndDay = new Date(startY + 1, 2, 0).getDate();
    startUtc = Date.UTC(startY, 11, 1);
    endUtc = Date.UTC(startY + 1, 1, febEndDay);
    hydroSeason = hemisphere === "Northern" ? "Rabi" : "Kharif";
  }

  const totalDays = utcDaysInclusive(startUtc, endUtc);
  const daysRemaining = utcDaysInclusive(currentUtc, endUtc);
  const elapsed = totalDays - daysRemaining + 1;

  return {
    id,
    name: id,
    hydroSeason,
    monthRange,
    daysRemaining,
    totalDays,
    progressPct: Math.min(100, Math.max(1, Math.round((elapsed / totalDays) * 100))),
    isIndia: false,
    hemisphere,
    systemLabel: `${hemisphere} Hemisphere Meteorological Season`,
    agroClimaticZone: null,
  };
}

export interface CropSeasonAlignment {
  isInSeason: boolean;
  badgeText: "In-Season" | "Off-Season — Extra Safeguards Needed";
  shortBadge: "In-Season" | "Off-Season";
  summary: string;
  careNotes: string[];
}

export function evaluateCropSeasonAlignment(
  crop: CatalogCropEntry,
  detected: DetectedSeasonInfo,
): CropSeasonAlignment {
  if (crop.season === "Perennial" || crop.season === "Multi-season") {
    const seasonalNote =
      detected.hydroSeason === "Kharif"
        ? "Focus on drainage channels, fungal canopy spacing, and monsoon weed control."
        : detected.hydroSeason === "Zaid"
          ? "Prioritize straw mulching, drip irrigation splits, and heat shielding during midday hours."
          : "Maintain steady moisture around active feeder roots and guard sensitive blooms against cold nights.";

    return {
      isInSeason: true,
      badgeText: "In-Season",
      shortBadge: "In-Season",
      summary: `${crop.name} (${crop.season}) actively produces across ${detected.name} (${detected.monthRange}).`,
      careNotes: [
        seasonalNote,
        `${detected.daysRemaining} days left in the current seasonal window.`,
      ],
    };
  }

  let aligned = false;
  if (detected.isIndia) {
    aligned = crop.season === detected.hydroSeason;
  } else {
    // Global season alignment mapping
    if (crop.season === "Rabi") {
      aligned = detected.id === "Winter" || detected.id === "Autumn" || detected.id === "Spring";
    } else if (crop.season === "Kharif") {
      aligned = detected.id === "Summer" || detected.id === "Spring" || detected.id === "Autumn";
    } else if (crop.season === "Zaid") {
      aligned = detected.id === "Summer" || detected.id === "Spring";
    }
  }

  if (aligned) {
    return {
      isInSeason: true,
      badgeText: "In-Season",
      shortBadge: "In-Season",
      summary: `${crop.name} (${crop.season}) matches the active ${detected.name} window (${detected.monthRange}).`,
      careNotes: [
        `Calendar alignment is favorable for field establishment and target ETc (${crop.waterRequirementMm} mm seasonal).`,
        `${detected.daysRemaining} days left before the next seasonal shift.`,
      ],
    };
  }

  const safeguardSpecific =
    detected.hydroSeason === "Zaid" || detected.id === "Summer"
      ? `Off-season high heat/evaporation risk: install 35–50% shade net, mulch soil 5 cm deep, and irrigate at dawn/dusk.`
      : detected.hydroSeason === "Rabi" || detected.id === "Winter"
        ? `Off-season cool nights risk: use protective row fleece or light evening thermal watering for warm-season crop vigor.`
        : `Off-season monsoon humidity risk: raise planting ridges/beds, clear runoff drains, and scout foliage for blight daily.`;

  return {
    isInSeason: false,
    badgeText: "Off-Season — Extra Safeguards Needed",
    shortBadge: "Off-Season",
    summary: `${crop.name} prefers ${crop.season}, whereas field clock is in ${detected.name} (${detected.monthRange}).`,
    careNotes: [
      safeguardSpecific,
      "Avoid heavy synthetic nitrogen pushes until microclimate stability is confirmed.",
    ],
  };
}

// ============================================================================
// 3. DAILY MAINTENANCE & SAFEGUARD ENGINE (WATER, TEMP, HUMIDITY)
// ============================================================================

export interface CropClimateThresholds {
  optimalTempMinC: number;
  optimalTempMaxC: number;
  criticalHeatC: number;
  criticalColdC: number;
  optimalRhMin: number;
  optimalRhMax: number;
  fungalRhThreshold: number;
  dryRhThreshold: number;
  baseKc: number;
}

const COOL_CROPS = [
  "wheat",
  "barley",
  "chickpea",
  "lentil",
  "mustard",
  "safflower",
  "onion",
  "coriander",
  "potato",
  "saffron",
  "apple",
  "pea",
  "garlic",
  "oat",
];

const HEAT_HARDY_CROPS = [
  "pearl-millet",
  "sorghum",
  "foxtail-millet",
  "moth-bean",
  "guar",
  "sesame",
  "castor",
  "cotton",
  "pomegranate",
  "date",
];

const HUMID_SENSITIVE_CROPS = [
  "tomato",
  "chilli",
  "onion",
  "potato",
  "grapes",
  "chickpea",
  "lentil",
];

export function getCropThresholds(crop: CatalogCropEntry): CropClimateThresholds {
  const key = `${crop.id} ${crop.name.toLowerCase()}`;
  const isCool = COOL_CROPS.some((k) => key.includes(k)) || crop.season === "Rabi";
  const isHeatHardy =
    HEAT_HARDY_CROPS.some((k) => key.includes(k)) || crop.droughtTolerance === "High";
  const isHumidSensitive =
    HUMID_SENSITIVE_CROPS.some((k) => key.includes(k)) ||
    crop.category.includes("Horticulture") ||
    crop.category.includes("Vegetables");

  let optimalTempMinC = isCool ? 12 : 18;
  let optimalTempMaxC = isCool ? 28 : isHeatHardy ? 36 : 33;
  let criticalHeatC = isCool ? 31 : isHeatHardy ? 40 : 36;
  let criticalColdC = isCool ? 5 : 11;

  if (key.includes("rice")) {
    optimalTempMinC = 20;
    optimalTempMaxC = 34;
    criticalHeatC = 37;
    criticalColdC = 14;
  } else if (key.includes("banana") || key.includes("sugarcane")) {
    optimalTempMinC = 20;
    optimalTempMaxC = 35;
    criticalHeatC = 39;
    criticalColdC = 12;
  }

  const optimalRhMin = isHumidSensitive ? 40 : 35;
  const optimalRhMax = isHumidSensitive ? 74 : 78;
  const fungalRhThreshold = isHumidSensitive ? 78 : 83;
  const dryRhThreshold = crop.droughtTolerance === "High" ? 24 : 32;
  const baseKc = Math.min(1.3, Math.max(0.55, crop.waterRequirementMm / 440));

  return {
    optimalTempMinC,
    optimalTempMaxC,
    criticalHeatC,
    criticalColdC,
    optimalRhMin,
    optimalRhMax,
    fungalRhThreshold,
    dryRhThreshold,
    baseKc,
  };
}

export type SafeguardLevel = "Optimal" | "Caution" | "Safeguard Alert";

export interface SafeguardDomainAdvice {
  level: SafeguardLevel;
  badge: string;
  action: string;
  detail: string;
}

export interface DailyCropCarePlan {
  date: string;
  dayLabel: string;
  shortDay: string;
  isToday: boolean;
  status: SafeguardLevel;
  tempMaxC: number;
  tempMinC: number;
  tempMeanC: number;
  humidityMeanPct: number;
  rainMm: number;
  et0Mm: number;
  cropWaterNeedMm: number;
  netIrrigationMm: number;
  water: SafeguardDomainAdvice;
  temperature: SafeguardDomainAdvice;
  humidity: SafeguardDomainAdvice;
  conciseActions: string[];
}

export interface DailyCropSafeguardReport {
  today: DailyCropCarePlan;
  days: DailyCropCarePlan[];
  alertCount: number;
  cautionCount: number;
  optimalCount: number;
  weeklyWaterNeedMm: number;
  weeklyRainMm: number;
  weeklyDeficitMm: number;
  thresholds: CropClimateThresholds;
}

const STAGE_KC_MULTIPLIER: Record<GrowthStage, number> = {
  Seedling: 0.65,
  Vegetative: 0.94,
  Flowering: 1.12,
  "Fruiting/Harvest": 0.85,
};

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function higherLevel(a: SafeguardLevel, b: SafeguardLevel): SafeguardLevel {
  const rank: Record<SafeguardLevel, number> = {
    Optimal: 0,
    Caution: 1,
    "Safeguard Alert": 2,
  };
  return rank[a] >= rank[b] ? a : b;
}

export function evaluateDailyCropSafeguards(
  crop: CatalogCropEntry,
  days: readonly DailyMeteorologyPoint[],
  options: {
    stage: GrowthStage;
    soilMoisturePct?: number;
    irrigation?: Irrigation;
    alignment?: CropSeasonAlignment;
  },
): DailyCropSafeguardReport {
  const thresholds = getCropThresholds(crop);
  const stageFactor = STAGE_KC_MULTIPLIER[options.stage];
  const irrigationEff =
    options.irrigation === "Borewell" ? 0.85 : options.irrigation === "Canal" ? 0.72 : 0.7;
  const smapPct = options.soilMoisturePct ?? 32;
  const soilLowBuffer = smapPct < 24;

  const evaluatedDays: DailyCropCarePlan[] = days.map((day) => {
    const cropWaterNeedMm = round1(Math.max(0.8, day.et0Mm * thresholds.baseKc * stageFactor));
    const effectiveRainMm = round1(day.rainMm * 0.78);
    const rawDeficit = Math.max(0, cropWaterNeedMm - effectiveRainMm);
    const adjustedNeed = soilLowBuffer ? rawDeficit * 1.15 : rawDeficit;
    const netIrrigationMm =
      day.rainMm >= 8 || effectiveRainMm >= cropWaterNeedMm
        ? 0
        : round1(adjustedNeed / irrigationEff);

    // 1. WATER ADVICE
    let water: SafeguardDomainAdvice;
    if (day.rainMm >= 25) {
      water = {
        level: "Safeguard Alert",
        badge: "Drain Excess Rain",
        action: `Skip irrigation; open drainage furrows (${day.rainMm} mm rain).`,
        detail: "Heavy precipitation saturates root zone and threatens collar rot.",
      };
    } else if (day.rainMm >= 8 || effectiveRainMm >= cropWaterNeedMm * 0.95) {
      water = {
        level: "Optimal",
        badge: "Skip Irrigation",
        action: `Skip irrigation today (${day.rainMm} mm rain covers ${cropWaterNeedMm} mm ETc).`,
        detail: "Natural rainfall satisfies crop evapotranspiration demand.",
      };
    } else if (
      cropWaterNeedMm >= 5.5 ||
      day.tempMaxC >= thresholds.criticalHeatC - 1.5 ||
      soilLowBuffer
    ) {
      water = {
        level: netIrrigationMm >= 7.5 || soilLowBuffer ? "Caution" : "Optimal",
        badge: "Boost + Mulch",
        action: `Apply ${netIrrigationMm} mm water (+25% split) & mulch (${day.et0Mm} mm ET0).`,
        detail: soilLowBuffer
          ? `Root-zone SMAP low (${Math.round(smapPct)}%); split dawn/dusk drip reduces evaporation.`
          : `High evaporative demand requires mulch retention around active roots.`,
      };
    } else {
      water = {
        level: "Optimal",
        badge: "Standard Irrigation",
        action: `Irrigate ${netIrrigationMm} mm via morning schedule (ETc ${cropWaterNeedMm} mm).`,
        detail: "Balanced soil-atmosphere moisture budget.",
      };
    }

    // 2. TEMPERATURE SAFEGUARDS
    let temperature: SafeguardDomainAdvice;
    if (day.tempMaxC >= thresholds.criticalHeatC + 2.5) {
      temperature = {
        level: "Safeguard Alert",
        badge: "Heat Stress Alert",
        action: `Deploy 35–50% shade net & evening irrigation (${day.tempMaxC}°C max > ${thresholds.criticalHeatC}°C).`,
        detail: `${crop.name} faces blossom drop or leaf scorch above ${thresholds.criticalHeatC}°C; halt midday sprays.`,
      };
    } else if (day.tempMaxC >= thresholds.criticalHeatC) {
      temperature = {
        level: "Caution",
        badge: "Heat Watch",
        action: `Mulch ridges & irrigate before 08:00 (${day.tempMaxC}°C peak).`,
        detail: `Approaching upper thermal limit (${thresholds.criticalHeatC}°C) for ${options.stage} stage.`,
      };
    } else if (day.tempMinC <= thresholds.criticalColdC - 2.5) {
      temperature = {
        level: "Safeguard Alert",
        badge: "Frost / Cold Alert",
        action: `Cover young rows & give light evening soil watering (${day.tempMinC}°C min).`,
        detail: `Chilling injury below ${thresholds.criticalColdC}°C; straw/fleece cover preserves canopy warmth.`,
      };
    } else if (day.tempMinC <= thresholds.criticalColdC) {
      temperature = {
        level: "Caution",
        badge: "Cool Night Watch",
        action: `Avoid evening overhead wetting; mulch soil surface (${day.tempMinC}°C min).`,
        detail: `Nighttime temperatures dip near ${thresholds.criticalColdC}°C lower comfort limit.`,
      };
    } else {
      temperature = {
        level: "Optimal",
        badge: "Thermal Safe",
        action: `Maintain standard field tasks (${day.tempMinC}–${day.tempMaxC}°C within band).`,
        detail: `Optimal range: ${thresholds.optimalTempMinC}–${thresholds.optimalTempMaxC}°C.`,
      };
    }

    // 3. HUMIDITY SAFEGUARDS
    let humidity: SafeguardDomainAdvice;
    if (day.humidityMeanPct >= thresholds.fungalRhThreshold + 5) {
      humidity = {
        level: "Safeguard Alert",
        badge: "Fungal / Blight Risk",
        action: `Prune lower foliage for airflow; stop overhead watering (${day.humidityMeanPct}% RH).`,
        detail: `Sustained RH >= ${thresholds.fungalRhThreshold}% elevates downy mildew & leaf blight pressure.`,
      };
    } else if (day.humidityMeanPct >= thresholds.fungalRhThreshold) {
      humidity = {
        level: "Caution",
        badge: "High RH Watch",
        action: `Scout lower leaves at dawn & switch strictly to root drip (${day.humidityMeanPct}% RH).`,
        detail: `Moist canopy slows dew drying; inspect for early spots.`,
      };
    } else if (day.humidityMeanPct <= thresholds.dryRhThreshold) {
      humidity = {
        level:
          options.stage === "Seedling" || options.stage === "Flowering"
            ? "Safeguard Alert"
            : "Caution",
        badge: "Low-RH Desiccation",
        action: `Apply anti-transpirant mulch / windbreak & light dawn misting (${day.humidityMeanPct}% RH).`,
        detail: `Dry air raises VPD and can desiccate ${options.stage.toLowerCase()} tissues.`,
      };
    } else {
      humidity = {
        level: "Optimal",
        badge: "Humidity Balanced",
        action: `Ideal canopy transpiration window (${day.humidityMeanPct}% mean RH).`,
        detail: `Target RH band ${thresholds.optimalRhMin}–${thresholds.optimalRhMax}%.`,
      };
    }

    let status = higherLevel(water.level, higherLevel(temperature.level, humidity.level));
    if (options.alignment && !options.alignment.isInSeason && status === "Optimal") {
      // Off-season crops should at minimum show Caution on calm days unless climate fits naturally,
      // OR keep climate status pure and show Off-Season badge clearly alongside it. Keeping weather Safeguard clean!
      status = "Optimal";
    }

    const conciseActions = [water.action, temperature.action, humidity.action];

    return {
      date: day.date,
      dayLabel: day.dayLabel,
      shortDay: day.shortDay,
      isToday: day.isToday,
      status,
      tempMaxC: day.tempMaxC,
      tempMinC: day.tempMinC,
      tempMeanC: day.tempMeanC,
      humidityMeanPct: day.humidityMeanPct,
      rainMm: day.rainMm,
      et0Mm: day.et0Mm,
      cropWaterNeedMm,
      netIrrigationMm,
      water,
      temperature,
      humidity,
      conciseActions,
    };
  });

  const alertCount = evaluatedDays.filter((d) => d.status === "Safeguard Alert").length;
  const cautionCount = evaluatedDays.filter((d) => d.status === "Caution").length;
  const optimalCount = evaluatedDays.filter((d) => d.status === "Optimal").length;
  const weeklyWaterNeedMm = round1(evaluatedDays.reduce((s, d) => s + d.cropWaterNeedMm, 0));
  const weeklyRainMm = round1(evaluatedDays.reduce((s, d) => s + d.rainMm, 0));
  const weeklyDeficitMm = round1(evaluatedDays.reduce((s, d) => s + d.netIrrigationMm, 0));

  return {
    today: evaluatedDays[0]!,
    days: evaluatedDays,
    alertCount,
    cautionCount,
    optimalCount,
    weeklyWaterNeedMm,
    weeklyRainMm,
    weeklyDeficitMm,
    thresholds,
  };
}
