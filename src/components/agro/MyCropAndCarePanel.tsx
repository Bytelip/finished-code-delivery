import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Droplets,
  Gauge,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Thermometer,
  Wind,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgroTelemetry } from "@/types/agroSpace";
import type { DailyForecastSource, DailyMeteorologyPoint } from "@/services/openMeteoDailyService";
import {
  GROWTH_STAGES,
  MY_CROP_CATALOG,
  computeCropCycleStatus,
  evaluateCatalogCropSuitability,
  evaluateCropSeasonAlignment,
  evaluateDailyCropSafeguards,
  filterCatalogCrops,
  getAtlasCategories,
  getCatalogCropById,
  type DetectedSeasonInfo,
  type GrowthStageSelection,
  type MyCropState,
  type SafeguardLevel,
} from "@/services/cropCareAndSeasonEngine";

interface MyCropAndCarePanelProps {
  telemetry: AgroTelemetry;
  cropState: MyCropState;
  onCropStateChange: (next: MyCropState) => void;
  detectedSeason: DetectedSeasonInfo;
  referenceDate: Date;
  forecast: DailyMeteorologyPoint[];
  forecastSource: DailyForecastSource;
  forecastLoading: boolean;
  onRefreshForecast?: () => void;
  className?: string;
}

function levelStyles(level: SafeguardLevel): {
  color: string;
  border: string;
  bg: string;
} {
  if (level === "Safeguard Alert") {
    return {
      color: "var(--status-danger)",
      border: "color-mix(in srgb, var(--status-danger) 48%, transparent)",
      bg: "color-mix(in srgb, var(--status-danger) 14%, var(--bg-surface))",
    };
  }
  if (level === "Caution") {
    return {
      color: "var(--status-warn)",
      border: "color-mix(in srgb, var(--status-warn) 48%, transparent)",
      bg: "color-mix(in srgb, var(--status-warn) 14%, var(--bg-surface))",
    };
  }
  return {
    color: "var(--status-ok)",
    border: "color-mix(in srgb, var(--status-ok) 45%, transparent)",
    bg: "color-mix(in srgb, var(--status-ok) 13%, var(--bg-surface))",
  };
}

function LevelBadge({ level, label }: { level: SafeguardLevel; label?: string }) {
  const s = levelStyles(level);
  const Icon =
    level === "Safeguard Alert" ? ShieldAlert : level === "Caution" ? AlertTriangle : ShieldCheck;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold"
      style={{ borderColor: s.border, backgroundColor: s.bg, color: s.color }}
    >
      <Icon className="size-3 shrink-0" />
      <span>{label ?? level}</span>
    </span>
  );
}

export function MyCropAndCarePanel({
  telemetry,
  cropState,
  onCropStateChange,
  detectedSeason,
  referenceDate,
  forecast,
  forecastSource,
  forecastLoading,
  onRefreshForecast,
  className,
}: MyCropAndCarePanelProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [atlasScope, setAtlasScope] = useState<"india" | "all">("india");
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);

  const selectedCrop = useMemo(() => getCatalogCropById(cropState.cropId), [cropState.cropId]);

  const cycle = useMemo(
    () =>
      computeCropCycleStatus(
        selectedCrop,
        cropState.plantingDate,
        cropState.growthStage,
        referenceDate,
      ),
    [selectedCrop, cropState.plantingDate, cropState.growthStage, referenceDate],
  );

  const alignment = useMemo(
    () => evaluateCropSeasonAlignment(selectedCrop, detectedSeason),
    [selectedCrop, detectedSeason],
  );

  const suitability = useMemo(
    () => evaluateCatalogCropSuitability(selectedCrop, telemetry),
    [selectedCrop, telemetry],
  );

  const rawSmap = telemetry.layers?.["SMAP Moisture"]?.value ?? telemetry.soil[0]?.sm0_5 ?? 32;
  const soilMoisturePct = typeof rawSmap === "number" && rawSmap <= 1 ? rawSmap * 100 : rawSmap;

  const safeguardReport = useMemo(
    () =>
      evaluateDailyCropSafeguards(selectedCrop, forecast, {
        stage: cycle.activeStage,
        soilMoisturePct,
        irrigation: telemetry.input.irrigation,
        alignment,
      }),
    [
      selectedCrop,
      forecast,
      cycle.activeStage,
      soilMoisturePct,
      telemetry.input.irrigation,
      alignment,
    ],
  );

  const activeDayPlan = safeguardReport.days[selectedDayIndex] ?? safeguardReport.today;

  const categories = useMemo(() => getAtlasCategories(atlasScope), [atlasScope]);
  const filteredCrops = useMemo(
    () => filterCatalogCrops(searchQuery, categoryFilter, atlasScope),
    [searchQuery, categoryFilter, atlasScope],
  );

  const indiaAtlasCount = useMemo(
    () =>
      MY_CROP_CATALOG.filter((c) => c.source === "india-atlas" || c.globalEntry?.commercialInIndia)
        .length,
    [],
  );

  const chartData = useMemo(
    () =>
      safeguardReport.days.map((d) => ({
        day: d.shortDay,
        tempMax: d.tempMaxC,
        tempMin: d.tempMinC,
        humidity: d.humidityMeanPct,
        waterNeed: d.cropWaterNeedMm,
        rain: d.rainMm,
      })),
    [safeguardReport.days],
  );

  const updateCropId = (cropId: string) => {
    onCropStateChange({ ...cropState, cropId });
    setPickerOpen(false);
    setSelectedDayIndex(0);
  };

  const updatePlantingDate = (plantingDate: string) => {
    onCropStateChange({ ...cropState, plantingDate });
  };

  const updateStage = (growthStage: GrowthStageSelection) => {
    onCropStateChange({ ...cropState, growthStage });
  };

  const suitColor =
    suitability.score >= 82
      ? "var(--status-ok)"
      : suitability.score >= 65
        ? "var(--accent)"
        : suitability.score >= 50
          ? "var(--status-warn)"
          : "var(--status-danger)";

  return (
    <section
      id="my-crop-module"
      data-testid="my-crop-panel"
      aria-label="My Crop Profile and Daily Maintenance Engine"
      className={cn(
        "min-w-0 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-3.5 sm:p-5 shadow-[var(--shadow-hud)] backdrop-blur-xl space-y-4",
        className,
      )}
    >
      {/* Top Header Row: Selected Crop + Status + Picker Trigger */}
      <div className="flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="grid size-8 shrink-0 place-items-center rounded-xl border"
              style={{
                borderColor: "color-mix(in srgb, var(--status-ok) 45%, transparent)",
                backgroundColor: "color-mix(in srgb, var(--status-ok) 14%, var(--bg-surface))",
                color: "var(--status-ok)",
              }}
            >
              <Sprout className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)]">
                  My Crop: {selectedCrop.name}
                </h2>
                {selectedCrop.localName && (
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    ({selectedCrop.localName})
                  </span>
                )}
              </div>
              <p className="font-mono text-xs text-[var(--text-muted)]">
                {selectedCrop.category} · {selectedCrop.season} crop · {selectedCrop.durationDays}{" "}
                days · Target zone:{" "}
                <span className="font-semibold text-[var(--text-primary)]">
                  {suitability.zoneName}
                </span>
              </p>
            </div>
          </div>

          {/* Live Badges: Day X, Season Alignment, Zone Suitability */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span
              data-testid="my-crop-cycle-badge"
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
              style={{
                borderColor: "color-mix(in srgb, var(--accent) 42%, transparent)",
                backgroundColor: "color-mix(in srgb, var(--accent) 12%, var(--bg-surface))",
                color: "var(--accent)",
              }}
            >
              <Calendar className="size-3 shrink-0" />
              <span>{cycle.stageBadgeLabel}</span>
            </span>

            <span
              data-testid="my-crop-season-badge"
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold"
              style={{
                borderColor: alignment.isInSeason
                  ? "color-mix(in srgb, var(--status-ok) 45%, transparent)"
                  : "color-mix(in srgb, var(--status-warn) 50%, transparent)",
                backgroundColor: alignment.isInSeason
                  ? "color-mix(in srgb, var(--status-ok) 14%, var(--bg-surface))"
                  : "color-mix(in srgb, var(--status-warn) 16%, var(--bg-surface))",
                color: alignment.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
              }}
            >
              {alignment.isInSeason ? (
                <CheckCircle2 className="size-3 shrink-0" />
              ) : (
                <AlertTriangle className="size-3 shrink-0" />
              )}
              <span>{alignment.badgeText}</span>
            </span>

            <span
              data-testid="my-crop-suitability-badge"
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
              style={{
                borderColor: `color-mix(in srgb, ${suitColor} 45%, transparent)`,
                backgroundColor: `color-mix(in srgb, ${suitColor} 12%, var(--bg-surface))`,
                color: suitColor,
              }}
            >
              <Gauge className="size-3 shrink-0" />
              <span>
                Map Fit: {suitability.score}/100 ({suitability.tier})
              </span>
            </span>
          </div>
        </div>

        {/* Picker Button + Source Refresh */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="toggle-crop-picker"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((o) => !o)}
            className="inline-flex h-9 items-center gap-2 rounded-xl px-3.5 font-sans text-xs font-semibold shadow-sm transition-all cursor-pointer"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--primary-foreground)",
            }}
          >
            <Search className="size-3.5 shrink-0" />
            <span>{pickerOpen ? "Close Crop Picker" : "Change Crop"}</span>
            {pickerOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>

          {onRefreshForecast && (
            <button
              type="button"
              onClick={onRefreshForecast}
              disabled={forecastLoading}
              aria-label="Refresh 7-day forecast"
              title={`Source: ${forecastSource}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-mono text-xs text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={cn("size-3.5 text-[var(--accent)]", forecastLoading && "animate-spin")}
              />
              <span className="hidden sm:inline">{forecastSource}</span>
            </button>
          )}
        </div>
      </div>

      {/* Expandable Searchable Crop Picker */}
      {pickerOpen && (
        <div
          data-testid="crop-picker-drawer"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4 space-y-3"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                aria-label="Search crops by name, local name, or category"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search crops (e.g. Ragi, Wheat, Tomato, Groundnut, Kharif)..."
                className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-8 font-sans text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear crop search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 font-mono text-xs">
              <button
                type="button"
                onClick={() => {
                  setAtlasScope("india");
                  setCategoryFilter("ALL");
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 transition-colors cursor-pointer",
                  atlasScope === "india"
                    ? "border-[var(--accent)] bg-[var(--accent-surface)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]",
                )}
              >
                India Atlas ({indiaAtlasCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setAtlasScope("all");
                  setCategoryFilter("ALL");
                }}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 transition-colors cursor-pointer",
                  atlasScope === "all"
                    ? "border-[var(--accent)] bg-[var(--accent-surface)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]",
                )}
              >
                Global ({MY_CROP_CATALOG.length})
              </button>
            </div>
          </div>

          {/* Category Filter Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            {["ALL", ...categories].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer",
                  categoryFilter === cat
                    ? "border-[var(--accent)] bg-[var(--accent-surface)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                )}
              >
                {cat === "ALL" ? `All (${filteredCrops.length})` : cat}
              </button>
            ))}
          </div>

          {/* Matching Crops Grid */}
          <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {filteredCrops.slice(0, 60).map((crop) => {
              const selected = crop.id === selectedCrop.id;
              return (
                <button
                  key={crop.id}
                  type="button"
                  data-testid={`crop-option-${crop.id}`}
                  onClick={() => updateCropId(crop.id)}
                  className={cn(
                    "flex flex-col items-start rounded-xl border p-2.5 text-left transition-all cursor-pointer",
                    selected
                      ? "border-[var(--accent)] bg-[var(--accent-surface)] shadow-sm"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--accent)]/60",
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="truncate font-sans text-xs font-semibold text-[var(--text-primary)]">
                      {crop.name}
                    </span>
                    <span className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {crop.season}
                    </span>
                  </div>
                  <div className="mt-1 flex w-full items-center justify-between gap-2 font-mono text-[11px] text-[var(--text-muted)]">
                    <span className="truncate">{crop.localName || crop.category}</span>
                    <span className="shrink-0 tabular-nums">{crop.waterRequirementMm}mm</span>
                  </div>
                </button>
              );
            })}
            {filteredCrops.length === 0 && (
              <div className="col-span-full py-6 text-center font-mono text-xs text-[var(--text-muted)]">
                No crops match &ldquo;{searchQuery}&rdquo;. Try clearing the filter.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Crop Timeline / Planting Date + Growth Stage Controls */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 lg:grid-cols-[minmax(0,220px)_1fr_minmax(0,260px)] lg:items-center">
        {/* Planting Date */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor="my-crop-planting-date"
              className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Planting Date (Optional)
            </label>
            {cropState.plantingDate && (
              <button
                type="button"
                onClick={() => updatePlantingDate("")}
                className="font-mono text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <input
            id="my-crop-planting-date"
            type="date"
            value={cropState.plantingDate}
            onChange={(e) => updatePlantingDate(e.target.value)}
            className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />
        </div>

        {/* Growth Stage Buttons */}
        <div className="space-y-1 min-w-0">
          <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Growth Stage ({cropState.plantingDate ? "Override / Auto from date" : "Manual stage"})
          </span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Growth stage selector">
            {(["Auto", ...GROWTH_STAGES] as const).map((st) => {
              const active = cropState.growthStage === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateStage(st)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer",
                    active
                      ? "border-[var(--accent)] bg-[var(--accent-surface)] text-[var(--accent)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {st}
                </button>
              );
            })}
          </div>
        </div>

        {/* Cycle Progress + Season Care Summary */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center justify-between font-mono text-[11px]">
            <span className="text-[var(--text-muted)]">
              Cycle Progress ({cycle.targetDurationDays}d)
            </span>
            <span className="font-semibold tabular-nums text-[var(--text-primary)]">
              {cycle.progressPct}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${Math.max(4, cycle.progressPct)}%`,
                backgroundColor: alignment.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
              }}
            />
          </div>
          <p
            className="truncate font-mono text-[11px] text-[var(--text-muted)]"
            title={alignment.careNotes[0]}
          >
            {alignment.careNotes[0]}
          </p>
        </div>
      </div>

      {/* Selected Day Maintenance & Safeguard Engine Cards (Today by default, or clicked forecast day) */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-sans text-sm font-semibold text-[var(--text-primary)]">
              Daily Maintenance & Safeguards —{" "}
              <span className="text-[var(--accent)]">{activeDayPlan.dayLabel}</span>
            </h3>
            <LevelBadge level={activeDayPlan.status} />
          </div>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
            <span>
              7d Water Need:{" "}
              <strong className="text-[var(--text-primary)]">
                {safeguardReport.weeklyWaterNeedMm} mm
              </strong>
            </span>
            <span>·</span>
            <span>
              7d Rain:{" "}
              <strong className="text-[var(--text-primary)]">
                {safeguardReport.weeklyRainMm} mm
              </strong>
            </span>
            <span>·</span>
            <span>
              Safeguard Alerts:{" "}
              <strong
                style={{
                  color:
                    safeguardReport.alertCount > 0 ? "var(--status-danger)" : "var(--status-ok)",
                }}
              >
                {safeguardReport.alertCount}d
              </strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {/* Water Card */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--text-primary)]">
                <Droplets className="size-3.5 text-[var(--accent)]" /> Water & Irrigation
              </span>
              <LevelBadge level={activeDayPlan.water.level} label={activeDayPlan.water.badge} />
            </div>
            <p className="text-xs font-medium leading-relaxed text-[var(--text-primary)]">
              {activeDayPlan.water.action}
            </p>
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              {activeDayPlan.water.detail}
            </p>
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              <span>ETc: {activeDayPlan.cropWaterNeedMm} mm</span>
              <span>Rain: {activeDayPlan.rainMm} mm</span>
              <span className="font-semibold text-[var(--accent)]">
                Irrig: {activeDayPlan.netIrrigationMm} mm
              </span>
            </div>
          </div>

          {/* Temperature Safeguard Card */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--text-primary)]">
                <Thermometer className="size-3.5 text-[var(--status-warn)]" /> Temperature
              </span>
              <LevelBadge
                level={activeDayPlan.temperature.level}
                label={activeDayPlan.temperature.badge}
              />
            </div>
            <p className="text-xs font-medium leading-relaxed text-[var(--text-primary)]">
              {activeDayPlan.temperature.action}
            </p>
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              {activeDayPlan.temperature.detail}
            </p>
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              <span>Min: {activeDayPlan.tempMinC}°C</span>
              <span>Max: {activeDayPlan.tempMaxC}°C</span>
              <span>
                Safe: {safeguardReport.thresholds.optimalTempMinC}–
                {safeguardReport.thresholds.optimalTempMaxC}°C
              </span>
            </div>
          </div>

          {/* Humidity Safeguard Card */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--text-primary)]">
                <Wind className="size-3.5 text-[var(--status-ok)]" /> Humidity & Canopy
              </span>
              <LevelBadge
                level={activeDayPlan.humidity.level}
                label={activeDayPlan.humidity.badge}
              />
            </div>
            <p className="text-xs font-medium leading-relaxed text-[var(--text-primary)]">
              {activeDayPlan.humidity.action}
            </p>
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              {activeDayPlan.humidity.detail}
            </p>
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
              <span>Mean RH: {activeDayPlan.humidityMeanPct}%</span>
              <span>
                Safe: {safeguardReport.thresholds.optimalRhMin}–
                {safeguardReport.thresholds.optimalRhMax}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Today + 7-Day Daily Card Strip */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Today + 7-Day Safeguard Strip (Click any day to inspect)
          </span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {telemetry.meta.regionLabel}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {safeguardReport.days.map((day, idx) => {
            const selected = idx === selectedDayIndex;
            const st = levelStyles(day.status);
            return (
              <button
                key={day.date}
                type="button"
                data-testid={`daily-care-card-${idx}`}
                onClick={() => setSelectedDayIndex(idx)}
                className={cn(
                  "flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all cursor-pointer",
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-surface)] ring-1 ring-[var(--accent)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-mono text-xs font-bold text-[var(--text-primary)]">
                    {day.isToday ? "Today" : day.dayLabel}
                  </span>
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: st.color }}
                    title={day.status}
                  />
                </div>

                <div className="mt-1.5">
                  <span
                    className="inline-block rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                    style={{ borderColor: st.border, backgroundColor: st.bg, color: st.color }}
                  >
                    {day.status}
                  </span>
                </div>

                <div className="mt-2 space-y-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  <div className="flex items-center justify-between">
                    <span>Temp</span>
                    <span className="text-[var(--text-primary)] font-semibold">
                      {Math.round(day.tempMinC)}–{Math.round(day.tempMaxC)}°
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>RH</span>
                    <span className="text-[var(--text-primary)]">{day.humidityMeanPct}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-0.5">
                      <CloudRain className="size-2.5" />
                      {day.rainMm}
                    </span>
                    <span style={{ color: "var(--accent)" }}>+{day.netIrrigationMm}mm</span>
                  </div>
                </div>

                <div className="mt-1.5 truncate border-t border-[var(--border-subtle)] pt-1 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                  {day.water.badge}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Recharts 7-Day Trend Mini-Chart */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
            7-Day Temperature, Humidity & Water Need Trend
          </span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            °C · % RH · mm/day ETc
          </span>
        </div>
        <div className="h-52 w-full min-w-[240px]">
          <ResponsiveContainer width="100%" height={208} minWidth={240}>
            <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 4" vertical={false} />
              <XAxis
                dataKey="day"
                tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                axisLine={{ stroke: "var(--border-subtle)" }}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                domain={[0, 100]}
                tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 10,
                  boxShadow: "var(--shadow-hud)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 12,
                  color: "var(--text-primary)",
                }}
              />
              <Legend
                wrapperStyle={{
                  fontSize: 11,
                  fontFamily: "var(--font-mono)",
                  color: "var(--text-muted)",
                }}
              />
              <Area
                yAxisId="right"
                type="monotone"
                dataKey="humidity"
                name="Mean Humidity (%)"
                stroke="var(--status-ok)"
                fill="var(--status-ok)"
                fillOpacity={0.14}
                strokeWidth={2}
              />
              <Bar
                yAxisId="left"
                dataKey="waterNeed"
                name="Crop Water Need (mm)"
                fill="var(--accent)"
                fillOpacity={0.65}
                radius={[4, 4, 0, 0]}
                barSize={16}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="tempMax"
                name="Max Temp (°C)"
                stroke="var(--status-warn)"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="tempMin"
                name="Min Temp (°C)"
                stroke="var(--accent)"
                strokeWidth={1.8}
                strokeDasharray="4 3"
                dot={{ r: 2.5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
