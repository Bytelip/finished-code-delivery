import type { DailyMeteorologyPoint } from "@/services/openMeteoDailyService";
import { getCropThresholds, type CatalogCropEntry } from "@/services/cropCareAndSeasonEngine";
import type { DetailedCropCycleInfo, DetailedGrowthStage } from "@/services/cropAccountsService";
import type { Irrigation } from "@/types/agroSpace";

export const LITERS_PER_MM_PER_ACRE = 4046.856;

const STAGE_KC_MAP: Record<DetailedGrowthStage, number> = {
  Seedling: 0.65,
  Vegetative: 0.94,
  Flowering: 1.12,
  "Maturity/Harvest": 0.78,
};

export interface WaterSupplyGuide {
  nextIrrigationDate: string;
  nextIrrigationLabel: string;
  optimalWindow: string;
  mmPerDay: number;
  litersPerAcre: number;
  totalLitersForField: number;
  acres: number;
  rainExpectedMm: number;
  skipTodayRain: boolean;
  headline: string;
  adjustments: string[];
}

export interface SprayScheduleEntry {
  id: string;
  title: string;
  triggerType: "Stage Preventive" | "Weather Safeguard";
  severity: "Normal" | "Caution" | "Alert";
  recommendedDate: string;
  recommendedDayLabel: string;
  safeTimeWindow: string;
  windKmh: number;
  rainMm: number;
  volumePerAcreLiters: number;
  totalTankLiters: number;
  guidance: string;
}

export interface CultivationMilestone {
  id: string;
  dayNumber: number;
  dateIso: string;
  dateLabel: string;
  title: string;
  description: string;
  status: "completed" | "active" | "upcoming";
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function addDaysIso(base: Date, offsetDays: number): { iso: string; label: string } {
  const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return {
    iso: `${y}-${m}-${d}`,
    label: dt.toLocaleDateString("en-US", { weekday: "short", day: "2-digit", month: "short" }),
  };
}

export function computeWaterSupplyGuide(
  crop: CatalogCropEntry,
  cycle: DetailedCropCycleInfo,
  forecast: readonly DailyMeteorologyPoint[],
  acres: number,
  options?: {
    soilMoisturePct?: number;
    irrigation?: Irrigation;
  },
): WaterSupplyGuide {
  const safeAcres = Math.max(0.1, acres);
  const thresholds = getCropThresholds(crop);
  const kcFactor = STAGE_KC_MAP[cycle.stage];
  const irrigationEff =
    options?.irrigation === "Borewell" ? 0.85 : options?.irrigation === "Canal" ? 0.72 : 0.7;
  const smap = options?.soilMoisturePct ?? 32;
  const soilDryMultiplier = smap < 24 ? 1.18 : smap > 52 ? 0.85 : 1.0;

  const today = forecast[0];
  const dayNeeds = forecast.map((d) => {
    const rawEtc = Math.max(0.8, d.et0Mm * thresholds.baseKc * kcFactor);
    const heatBoost = d.tempMaxC >= thresholds.criticalHeatC ? 1.15 : 1.0;
    const rhReduction = d.humidityMeanPct >= 82 ? 0.85 : 1.0;
    const effectiveRain = d.rainMm * 0.78;
    const netMm =
      d.rainMm >= 8 || effectiveRain >= rawEtc
        ? 0
        : round1(
            (Math.max(0, rawEtc - effectiveRain) * heatBoost * rhReduction * soilDryMultiplier) /
              irrigationEff,
          );
    return { day: d, netMm, rawEtc: round1(rawEtc) };
  });

  const firstActive = dayNeeds.find((item) => item.netMm >= 0.8) ?? dayNeeds[0];
  const targetDay = firstActive?.day ?? today;
  const targetMm = firstActive?.netMm ?? 3.5;
  const skipTodayRain = Boolean(today && (dayNeeds[0]?.netMm ?? 0) === 0);

  const litersPerAcre = Math.round(targetMm * LITERS_PER_MM_PER_ACRE);
  const totalLitersForField = Math.round(litersPerAcre * safeAcres);

  const maxTemp = targetDay?.tempMaxC ?? 30;
  const minTemp = targetDay?.tempMinC ?? 18;
  const optimalWindow =
    maxTemp >= thresholds.criticalHeatC - 1
      ? "Early Morning (05:30–07:30) + Dusk Split"
      : minTemp <= thresholds.criticalColdC + 2
        ? "Late Afternoon / Early Evening (16:00–17:30)"
        : "Early Morning (06:00–08:30)";

  const adjustments: string[] = [];
  if (skipTodayRain && today) {
    adjustments.push(
      `Skipped today (${today.rainMm} mm rainfall covers daily ${round1(dayNeeds[0]?.rawEtc ?? 3)} mm ETc).`,
    );
  }
  if (maxTemp >= thresholds.criticalHeatC - 1) {
    adjustments.push(
      `+15% thermal evaporation buffer applied for ${maxTemp}°C peak heat; straw mulching cuts loss 25%.`,
    );
  }
  if ((targetDay?.humidityMeanPct ?? 60) >= 82) {
    adjustments.push(
      `Reduced surface wetting (-15%) due to ${targetDay?.humidityMeanPct}% high canopy humidity.`,
    );
  }
  if (smap < 24) {
    adjustments.push(
      `Root-zone SMAP low (${Math.round(smap)}%); prioritize deep slow pulse irrigation.`,
    );
  }
  if (adjustments.length === 0) {
    adjustments.push(
      `Calibrated for ${cycle.stage} stage (${thresholds.baseKc.toFixed(2)} Kc) across ${safeAcres} acre(s).`,
    );
  }

  return {
    nextIrrigationDate: targetDay?.date ?? "",
    nextIrrigationLabel: targetDay?.dayLabel ?? "Today",
    optimalWindow,
    mmPerDay: targetMm,
    litersPerAcre,
    totalLitersForField,
    acres: safeAcres,
    rainExpectedMm: round1(forecast.slice(0, 7).reduce((s, d) => s + d.rainMm, 0)),
    skipTodayRain,
    headline: skipTodayRain
      ? `Hold irrigation today due to rain; next cycle ${targetDay?.dayLabel ?? "in 2–3 days"}`
      : `Apply ${targetMm} mm (${totalLitersForField.toLocaleString("en-US")} L total) during ${optimalWindow}`,
    adjustments,
  };
}

function findBestSprayDay(
  forecast: readonly DailyMeteorologyPoint[],
  preferredOffsetMin = 0,
): {
  day: DailyMeteorologyPoint;
  safeWindowClock: string;
} {
  const candidates = forecast.slice(preferredOffsetMin);
  const safeDay =
    candidates.find((d) => d.rainMm < 2.0 && d.windMaxKmh <= 15) ??
    candidates.find((d) => d.rainMm < 4.0) ??
    forecast[0];

  const chosen = safeDay ?? {
    date: "",
    dayLabel: "Next Clear Dawn",
    shortDay: "Dawn",
    isToday: false,
    tempMaxC: 28,
    tempMinC: 18,
    tempMeanC: 23,
    humidityMeanPct: 60,
    rainMm: 0,
    windMaxKmh: 9,
    et0Mm: 3.5,
  };

  const safeWindowClock =
    chosen.windMaxKmh <= 12
      ? "06:00–09:00 AM (Calm Wind)"
      : chosen.windMaxKmh <= 16
        ? "05:30–07:30 AM (Pre-Breeze)"
        : "17:15–18:30 PM (Wait for Drift Drop <12 km/h)";

  return { day: chosen, safeWindowClock };
}

export function computePesticideSpraySchedule(
  crop: CatalogCropEntry,
  cycle: DetailedCropCycleInfo,
  forecast: readonly DailyMeteorologyPoint[],
  acres: number,
): SprayScheduleEntry[] {
  const safeAcres = Math.max(0.1, acres);
  const thresholds = getCropThresholds(crop);
  const volumeByStage: Record<DetailedGrowthStage, number> = {
    Seedling: 120,
    Vegetative: 160,
    Flowering: 200,
    "Maturity/Harvest": 150,
  };
  const volumePerAcreLiters = volumeByStage[cycle.stage];
  const totalTankLiters = Math.round(volumePerAcreLiters * safeAcres);

  const schedules: SprayScheduleEntry[] = [];

  // 1. Check 7-day forecast for Weather-Triggered Safeguard Alert
  const humidRiskDay = forecast.find((d) => d.humidityMeanPct >= thresholds.fungalRhThreshold);
  const hotPestDay = forecast.find(
    (d) => d.tempMaxC >= thresholds.criticalHeatC - 1.5 && d.humidityMeanPct <= 45,
  );
  const { day: clearSprayDay, safeWindowClock } = findBestSprayDay(forecast, 0);

  if (humidRiskDay) {
    schedules.push({
      id: "weather-fungal-alert",
      title: "High-Humidity Blight / Mildew Preventive",
      triggerType: "Weather Safeguard",
      severity:
        humidRiskDay.humidityMeanPct >= thresholds.fungalRhThreshold + 4 ? "Alert" : "Caution",
      recommendedDate: clearSprayDay.date || humidRiskDay.date,
      recommendedDayLabel: clearSprayDay.dayLabel,
      safeTimeWindow: safeWindowClock,
      windKmh: clearSprayDay.windMaxKmh,
      rainMm: clearSprayDay.rainMm,
      volumePerAcreLiters,
      totalTankLiters,
      guidance: `${humidRiskDay.dayLabel} forecasts ${humidRiskDay.humidityMeanPct}% RH. Scout lower leaves and apply bio-Trichoderma / copper protectant only during low-wind, zero-rain window.`,
    });
  }

  if (hotPestDay) {
    schedules.push({
      id: "weather-pest-alert",
      title: "Thermal Heat Thrips / Mite Suppression",
      triggerType: "Weather Safeguard",
      severity: "Caution",
      recommendedDate: clearSprayDay.date || hotPestDay.date,
      recommendedDayLabel: clearSprayDay.dayLabel,
      safeTimeWindow: safeWindowClock,
      windKmh: clearSprayDay.windMaxKmh,
      rainMm: clearSprayDay.rainMm,
      volumePerAcreLiters,
      totalTankLiters,
      guidance: `${hotPestDay.dayLabel} reaches ${hotPestDay.tempMaxC}°C with dry ${hotPestDay.humidityMeanPct}% air. Spray cold-pressed Neem oil (1500 ppm) at dusk to avoid phytotoxicity.`,
    });
  }

  // 2. Stage-based preventive IPM schedule based on Planting Date
  const nextStageWindowDays =
    cycle.stage === "Seedling"
      ? Math.max(0, 14 - cycle.dayNumber)
      : cycle.stage === "Vegetative"
        ? Math.max(0, Math.round(cycle.totalDurationDays * 0.38) - cycle.dayNumber)
        : cycle.stage === "Flowering"
          ? Math.max(0, Math.round(cycle.totalDurationDays * 0.62) - cycle.dayNumber)
          : Math.max(0, Math.round(cycle.totalDurationDays * 0.85) - cycle.dayNumber);

  const stageOffsetDays = Math.max(0, Math.min(28, nextStageWindowDays));
  const stageDate = addDaysIso(new Date(), stageOffsetDays);
  const stageTitle =
    cycle.stage === "Seedling"
      ? "Seedling Root & Leaf-Miner Guard (Bio-Neem)"
      : cycle.stage === "Vegetative"
        ? "Vegetative Canopy & Stem Borer IPM"
        : cycle.stage === "Flowering"
          ? "Flowering Pod/Blossom Protection (Bee-Safe Evening)"
          : "Pre-Harvest Zero-Residue Botanical Rinse / Stop Chemical Spray";

  schedules.push({
    id: "stage-preventive-ipm",
    title: stageTitle,
    triggerType: "Stage Preventive",
    severity: "Normal",
    recommendedDate: stageOffsetDays <= 6 ? clearSprayDay.date || stageDate.iso : stageDate.iso,
    recommendedDayLabel: stageOffsetDays <= 6 ? clearSprayDay.dayLabel : stageDate.label,
    safeTimeWindow: safeWindowClock,
    windKmh: clearSprayDay.windMaxKmh,
    rainMm: clearSprayDay.rainMm,
    volumePerAcreLiters,
    totalTankLiters,
    guidance:
      cycle.stage === "Maturity/Harvest"
        ? "Observe strict Pre-Harvest Interval (PHI): avoid synthetic sprays 14 days prior to picking."
        : `Calibrated at ${volumePerAcreLiters} L/acre (${totalTankLiters} L total mix for ${safeAcres} acres) under <=15 km/h wind.`,
  });

  return schedules;
}

export function computeCultivationTimeline(
  crop: CatalogCropEntry,
  cycle: DetailedCropCycleInfo,
): CultivationMilestone[] {
  const total = Math.max(60, cycle.totalDurationDays);
  const d2 = Math.max(7, Math.round(total * 0.14));
  const d3 = Math.max(18, Math.round(total * 0.28));
  const d4 = Math.max(30, Math.round(total * 0.44));
  const d5 = Math.max(45, Math.round(total * 0.65));

  const defs = [
    {
      id: "planting",
      dayNumber: 1,
      title: `Sowing / Planting (${crop.name})`,
      description: "Seed bed prep, basal NPK placement, and light initial germination watering.",
    },
    {
      id: "thinning",
      dayNumber: d2,
      title: "Gap Filling & Early Stand Check",
      description:
        "Check germination uniformity, thin weak overcrowded shoots, and clear border weeds.",
    },
    {
      id: "weeding",
      dayNumber: d3,
      title: "First Inter-Cultivation & Weeding",
      description:
        "Loosen topsoil crust for root aeration and remove competitive broadleaf/grass weeds.",
    },
    {
      id: "fertilization",
      dayNumber: d4,
      title: "Top-Dress Fertilizer & Earthing-Up",
      description:
        "Apply stage nitrogen/compost boost with moisture conservation ridges around stems.",
    },
    {
      id: "flowering-care",
      dayNumber: d5,
      title: "Flowering Nutrition & Pod Set Support",
      description:
        "Maintain uniform root moisture without waterlogging; foliar micronutrient check.",
    },
    {
      id: "harvest",
      dayNumber: total,
      title: "Physiological Maturity & Harvest",
      description: `Target harvest date (${cycle.targetHarvestLabel}). Cut irrigation 5–7 days prior if grain/dry crop.`,
    },
  ];

  const activeIndex = defs.findIndex((m) => m.dayNumber >= cycle.dayNumber);

  return defs.map((m, idx) => {
    const dt = addDaysIso(cycle.plantingDateObj, m.dayNumber - 1);
    const status: CultivationMilestone["status"] =
      cycle.dayNumber > m.dayNumber
        ? "completed"
        : idx === activeIndex || (activeIndex === -1 && idx === defs.length - 1)
          ? "active"
          : "upcoming";

    return {
      id: m.id,
      dayNumber: m.dayNumber,
      dateIso: dt.iso,
      dateLabel: dt.label,
      title: m.title,
      description: m.description,
      status,
    };
  });
}
