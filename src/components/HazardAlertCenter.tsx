/**
 * AgroSpace Nexus — Hazard Alert Center & Tactical Multi-Hazard Matrix
 * Mounts inside <section id="hazard-matrix-slot">.
 *
 * Renders 8 live & simulated tactical alert cards with farmer mitigation checklists:
 * 1. Cyclone & Severe Storm (NASA EONET, wind shear, crop lodging)
 * 2. Earthquake & Liquefaction (USGS magnitude, borewell casing, canal breaches)
 * 3. Solar Winds, CME & Geomagnetic Storm (NASA DONKI GST/FLR, Kp-Index, RTK-GPS drift, LoRaWAN drop)
 * 4. Solar Eclipse Photoperiod Dip (USNO Eclipse v4, PAR drop, stomatal closure, pollinator pause)
 * 5. Stubble Fire & Smoke Dimming (NASA FIRMS VIIRS 375m, FRP, MAIAC AOD sunlight reduction)
 * 6. Flood & Root Hypoxia (GPM IMERG 24h rain > 65mm or GWETROOT > 0.85, root rot)
 * 7. Heatwave, Frost & Fungal Blight (Canopy fever TS - T2M > 3°C, frost < 4°C, RH2M > 85%)
 * 8. High Wind Spray Drift (NASA POWER WS2M > 6.5 m/s pesticide spray halt)
 *
 * Includes multi-language toggle (English | हिंदी | ಕನ್ನಡ) and Print/PDF Farmer Advisory Bulletin.
 */

import { Fragment, useEffect, useMemo, useState } from "react";
import {
  Wind,
  Mountain,
  Sun,
  SunDim,
  Flame,
  Waves,
  ThermometerSnowflake,
  ShieldAlert,
  Printer,
  FileText,
  CheckCircle2,
  Circle,
  Check,
  AlertTriangle,
  ChevronDown,
  X,
  Gauge,
  Sparkles,
  Radio,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SEVERITY_STYLES, SeverityChip } from "@/components/agro/hud";
import { useLanguage } from "@/context/LanguageContext";
import { translations, type SupportedLanguage, type HazardTranslation } from "@/i18n/translations";
import type { AgroTelemetry, HazardAlert, Severity } from "@/types/agroSpace";
import {
  GLOBAL_CROP_ATLAS_600,
  resolveAgroZoneAndWorldRegion,
  evaluateCrop600Suitability,
  getCropSuitabilityColor,
} from "@/data/globalCropAtlas600";
import { LocalizedText } from "@/components/i18n/LocalizedText";
import {
  onActiveUserChange,
  readUserStorageJson,
  writeUserStorageJson,
} from "@/services/userStorage";

export interface TacticalHazardItem {
  key:
  | "cyclone"
  | "earthquake"
  | "solarStorm"
  | "eclipse"
  | "stubbleFire"
  | "flood"
  | "heatBlight"
  | "sprayDrift";
  icon: typeof Wind;
  severity: Severity;
  metric: string;
  source: string;
  detail: string;
  translation: HazardTranslation;
}

export interface HazardAlertCenterProps {
  telemetry?: AgroTelemetry | undefined;
  hazards?: HazardAlert[];
  variant?: "summary" | "full";
  initialLanguage?: SupportedLanguage;
}

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 4,
  warning: 3,
  watch: 2,
  nominal: 1,
};

export function HazardAlertCenter({
  telemetry,
  hazards,
  variant = "full",
  initialLanguage,
}: HazardAlertCenterProps) {
  const { language: appLanguage } = useLanguage();
  const language = initialLanguage ?? appLanguage;
  const translationLanguage: SupportedLanguage =
    language === "hi" || language === "kn" ? language : "en";
  const [showBulletin, setShowBulletin] = useState(false);
  const [filterSeverity, setFilterSeverity] = useState<Severity | "all">("all");
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});

  // Re-hydrate hazard checklist strictly from active user's isolated namespace
  useEffect(() => {
    const hydrate = () => {
      const saved = readUserStorageJson<Record<string, boolean>>("checklists");
      setCheckedSteps(saved && typeof saved === "object" ? saved : {});
    };
    hydrate();
    return onActiveUserChange(() => hydrate());
  }, []);

  const t = translations[translationLanguage];
  const localize = (text: string) => <LocalizedText text={text} />;

  // Derive the 8 tactical hazard feeds from telemetry or hazards prop
  const tacticalHazards: TacticalHazardItem[] = useMemo(() => {
    const rawHazards = telemetry?.hazards ?? hazards ?? [];
    const scenario = telemetry?.input?.scenario ?? "Nominal";
    const power = telemetry?.power ?? [];
    const soil = telemetry?.soil ?? [];
    const layers = telemetry?.layers;
    const plantHealth = telemetry?.plantHealth;

    // Helper finders
    const findRaw = (type: string) => rawHazards.find((h) => h.type === type);

    // 1. Cyclone & Severe Storm
    const rawCyclone = findRaw("cyclone");
    let cycloneSev: Severity = rawCyclone?.severity ?? "nominal";
    let cycloneMetric = rawCyclone?.metric ?? "No systems in 1,000 km";
    let cycloneDetail = rawCyclone?.detail ?? "No tropical depression detected.";
    if (scenario === "Cat-4 Cyclone") {
      cycloneSev = "critical";
      cycloneMetric = "Cat-4 · 230 km/h · Eye 68 km offshore";
      cycloneDetail = "Landfall T-14h. Destructive wind shear and storm surge imminent.";
    }

    // 2. Earthquake & Liquefaction
    const rawQuake = findRaw("earthquake");
    let quakeSev: Severity = rawQuake?.severity ?? "nominal";
    let quakeMetric = rawQuake?.metric ?? "M1.8 max background";
    let quakeDetail = rawQuake?.detail ?? "Background micro-seismicity only.";
    if (scenario === "M6.2 Earthquake") {
      quakeSev = "critical";
      quakeMetric = "M6.2 · 18 km depth · 42 km epicentre";
      quakeDetail =
        "Significant lateral shear. Aquifer displacement and borewell casing breach risk.";
    }

    // 3. Solar Winds, CME & Geomagnetic Storm
    const rawSolar = findRaw("solar-storm");
    let solarSev: Severity = rawSolar?.severity ?? "nominal";
    let solarMetric = rawSolar?.metric ?? "Kp 1.8 · Quiet Field";
    let solarDetail = rawSolar?.detail ?? "Quiet geomagnetic field. GNSS nominal.";
    if (scenario === "G4 Solar Storm") {
      solarSev = "critical";
      solarMetric = "Kp 8 · G4 Severe Storm";
      solarDetail = "RTK auto-steer drift ±3 m. High LoRaWAN packet loss and elevated UV-B flux.";
    }

    // 4. Solar Eclipse Photoperiod Dip
    const rawEclipse = findRaw("eclipse");
    let eclipseSev: Severity = rawEclipse?.severity ?? "nominal";
    let eclipseMetric = rawEclipse?.metric ?? "None in 30 d";
    let eclipseDetail = rawEclipse?.detail ?? "Clear solar trajectory without eclipse path.";
    if (scenario === "Solar Eclipse") {
      eclipseSev = "watch";
      eclipseMetric = "78% obscuration · PAR -62%";
      eclipseDetail = "Total obscuration duration 2h 14m. Stomatal transpiration pause expected.";
    }

    // 5. Stubble Fire & Smoke Dimming
    const fireHotspots = layers?.["FIRMS Fires"]?.value ?? (scenario === "Severe Drought" ? 18 : 2);
    const smokeAod = layers?.["Smoke AOD"]?.value ?? (scenario === "Severe Drought" ? 1.45 : 0.28);
    let fireSev: Severity = "nominal";
    if (fireHotspots >= 12 || smokeAod >= 1.2) fireSev = "critical";
    else if (fireHotspots >= 6 || smokeAod >= 0.7) fireSev = "warning";
    else if (fireHotspots >= 3 || smokeAod >= 0.4) fireSev = "watch";
    const fireMetric = `${fireHotspots} hotspots / 50 km · AOD ${smokeAod.toFixed(2)}`;
    const fireDetail =
      fireSev === "nominal"
        ? "Negligible thermal anomalies. Photosynthetically active radiation optimal."
        : `Upwind agricultural residue burning detected. Aerosol optical depth τ=${smokeAod.toFixed(2)} reducing solar irradiance.`;

    // 6. Flood & Root Hypoxia
    const rawFlood = findRaw("flood");
    const maxRain = power.length ? Math.max(...power.map((p) => p.PRECTOTCORR)) : 0;
    const latestSoil = soil.at(-1);
    const rootMoisture = latestSoil?.sm28_100 ?? 42;
    let floodSev: Severity = rawFlood?.severity ?? "nominal";
    let floodMetric = `${Math.round(maxRain)} mm/24h · Root ${Math.round(rootMoisture)}%`;
    let floodDetail = "Soil drainage within balanced absorption range.";
    if (scenario === "Flash Flood" || maxRain > 65 || rootMoisture > 85) {
      floodSev = scenario === "Flash Flood" || maxRain > 100 ? "critical" : "warning";
      floodMetric = `${Math.round(maxRain || 128)} mm/24h · Root 94% Saturation`;
      floodDetail = "Root zone fully submerged. Anaerobic hypoxia and Pythium root rot threat.";
    }

    // 7. Heatwave, Frost & Fungal Blight
    const blightPillar = plantHealth?.pillars.find((p) => p.key === "blight");
    const blightRisk = blightPillar ? 100 - blightPillar.score : 28;
    let heatBlightSev: Severity = "nominal";
    let heatBlightMetric = "Canopy TS - T2M +0.8°C · Safe";
    let heatBlightDetail = "Canopy temperature balanced with ambient air. Blight risk nominal.";
    if (scenario === "Severe Drought") {
      heatBlightSev = "critical";
      heatBlightMetric = "TS - T2M +4.2°C (Canopy Fever)";
      heatBlightDetail =
        "Extreme transpirational shutdown. Crop canopy fever exceeds critical threshold (>3°C).";
    } else if (blightRisk > 60 || scenario === "Flash Flood") {
      heatBlightSev = "warning";
      heatBlightMetric = `Spore Index ${Math.round(blightRisk)}/100 · RH2M > 88%`;
      heatBlightDetail =
        "Prolonged humidity and dew point convergence creating prime spore germination environment.";
    }

    // 8. High Wind Spray Drift
    let spraySev: Severity = "nominal";
    let sprayMetric = "3.2 m/s (11.5 km/h) · Spray Safe";
    let sprayDetail = "Wind velocity ideal for drone and tractor boom pesticide application.";
    if (scenario === "Cat-4 Cyclone") {
      spraySev = "critical";
      sprayMetric = "64.0 m/s (230 km/h) · HALT SPRAY";
      sprayDetail =
        "Severe hurricane-force gusts. Complete halt to all field operations and sprayers.";
    } else if (cycloneSev === "warning" || cycloneSev === "critical") {
      spraySev = "critical";
      sprayMetric = "9.4 m/s (33.8 km/h) · HALT SPRAY";
      sprayDetail =
        "Wind exceeds safe threshold (>6.5 m/s). Extreme risk of off-target pesticide drift.";
    } else if (telemetry?.input?.season === "Kharif" && telemetry?.input?.lat < 18) {
      spraySev = "warning";
      sprayMetric = "7.2 m/s (25.9 km/h) · Drift Alert";
      sprayDetail =
        "Southwest monsoon gusting above 6.5 m/s. Halt pesticide spraying to protect adjacent plots.";
    }

    const items: TacticalHazardItem[] = [
      {
        key: "cyclone",
        icon: Wind,
        severity: cycloneSev,
        metric: cycloneMetric,
        source: t.hazards.items.cyclone.source,
        detail: cycloneDetail,
        translation: t.hazards.items.cyclone,
      },
      {
        key: "earthquake",
        icon: Mountain,
        severity: quakeSev,
        metric: quakeMetric,
        source: t.hazards.items.earthquake.source,
        detail: quakeDetail,
        translation: t.hazards.items.earthquake,
      },
      {
        key: "solarStorm",
        icon: Sun,
        severity: solarSev,
        metric: solarMetric,
        source: t.hazards.items.solarStorm.source,
        detail: solarDetail,
        translation: t.hazards.items.solarStorm,
      },
      {
        key: "eclipse",
        icon: SunDim,
        severity: eclipseSev,
        metric: eclipseMetric,
        source: t.hazards.items.eclipse.source,
        detail: eclipseDetail,
        translation: t.hazards.items.eclipse,
      },
      {
        key: "stubbleFire",
        icon: Flame,
        severity: fireSev,
        metric: fireMetric,
        source: t.hazards.items.stubbleFire.source,
        detail: fireDetail,
        translation: t.hazards.items.stubbleFire,
      },
      {
        key: "flood",
        icon: Waves,
        severity: floodSev,
        metric: floodMetric,
        source: t.hazards.items.flood.source,
        detail: floodDetail,
        translation: t.hazards.items.flood,
      },
      {
        key: "heatBlight",
        icon: ThermometerSnowflake,
        severity: heatBlightSev,
        metric: heatBlightMetric,
        source: t.hazards.items.heatBlight.source,
        detail: heatBlightDetail,
        translation: t.hazards.items.heatBlight,
      },
      {
        key: "sprayDrift",
        icon: Gauge,
        severity: spraySev,
        metric: sprayMetric,
        source: t.hazards.items.sprayDrift.source,
        detail: sprayDetail,
        translation: t.hazards.items.sprayDrift,
      },
    ];

    // Sort tactical hazards with critical & warnings first
    return items.sort((a, b) => SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity]);
  }, [telemetry, hazards, t]);

  // Aggregate severity counts
  const counts = useMemo(() => {
    return tacticalHazards.reduce(
      (acc, item) => {
        acc[item.severity] = (acc[item.severity] || 0) + 1;
        return acc;
      },
      { critical: 0, warning: 0, watch: 0, nominal: 0 } as Record<Severity, number>,
    );
  }, [tacticalHazards]);

  // Filtered items
  const filteredItems = useMemo(() => {
    const list =
      filterSeverity === "all"
        ? tacticalHazards
        : tacticalHazards.filter((item) => item.severity === filterSeverity);

    return variant === "summary" ? list.slice(0, 4) : list;
  }, [tacticalHazards, filterSeverity, variant]);

  const toggleStep = (stepId: string) => {
    setCheckedSteps((prev) => {
      const next = { ...prev, [stepId]: !prev[stepId] };
      writeUserStorageJson("checklists", next);
      return next;
    });
  };

  return (
    <section id="hazard-matrix-slot" aria-label="Hazard matrix" className="space-y-4">
      {/* ---------------- CARD CONTAINER ---------------- */}
      <div className="hud-card p-4 sm:p-5 border border-cyan/40 shadow-[0_0_30px_rgba(0,0,0,0.7)] backdrop-blur-2xl">
        {/* Top Header: Title, Feeds, Language Selector & Bulletin Button */}
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-md)] border border-[var(--accent)]/60 bg-[var(--accent-surface)] text-[var(--accent)] shadow-[0_0_15px_rgba(0,240,255,0.35)]">
              <ShieldAlert className="size-5 drop-shadow-[0_0_6px_#00f0ff]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                  {localize(t.hazards.matrixTitle)}
                </h2>
                <span className="hidden items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--accent)]/50 bg-[var(--accent-surface)] px-2 py-0.5 font-mono text-xs font-bold text-[var(--accent)] sm:inline-flex shadow-[0_0_8px_rgba(0,240,255,0.2)]">
                  <Radio className="size-2.5 animate-pulse text-[var(--accent)]" />{" "}
                  <LocalizedText text="8 live feeds" />
                </span>
              </div>
              {(() => {
                const feeds = t.hazards.tacticalSubtitle
                  .split("·")
                  .map((item) => item.trim())
                  .filter(Boolean);
                return (
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-xs normal-case tracking-normal text-[var(--accent)]">
                    <span className="text-[var(--text-muted)]">{localize("Feeds:")}</span>
                    <ul
                      aria-label="Active hazard data feeds"
                      className="flex flex-wrap items-center gap-1.5 normal-case tracking-normal"
                    >
                      {feeds.map((feed, idx) => (
                        <Fragment key={feed}>
                          {idx > 0 && (
                            <li aria-hidden="true" className="text-[var(--text-muted)]">
                              ·
                            </li>
                          )}
                          <li>{localize(feed)}</li>
                        </Fragment>
                      ))}
                    </ul>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Action Tools: Multi-language Toggle + Print/Advisory Bulletin Trigger */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Farmer Advisory Bulletin Modal Trigger */}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setShowBulletin(true)}
            >
              <FileText className="mr-1.5 size-3.5 text-[var(--accent)]" />
              <span>{localize(t.hazards.viewAdvisory)}</span>
            </Button>
          </div>
        </header>

        {/* Severity Metric Filter Chips */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setFilterSeverity("all")}
              aria-pressed={filterSeverity === "all"}
            >
              <LocalizedText text="All Alerts (8)" />
            </Button>
            {(["critical", "warning", "watch", "nominal"] as Severity[]).map((s) => (
              <Button
                key={s}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setFilterSeverity(s)}
                aria-pressed={filterSeverity === s}
              >
                <span className={cn("size-2 rounded-[var(--radius-full)]", SEVERITY_STYLES[s].dot)} />
                <span className="capitalize">{localize(s)}</span>
                <span className="ml-0.5 rounded-[var(--radius-full)] bg-background/80 px-1.5 py-0.5 text-xs tabular-nums">
                  {counts[s]}
                </span>
              </Button>
            ))}
          </div>

          <div className="font-sans text-xs text-[var(--text-muted)]">
            {variant === "summary" ? (
              <LocalizedText text="Top 4 priority alerts" />
            ) : (
              <LocalizedText text="8 tactical systems monitored" />
            )}
          </div>
        </div>

        {/* ---------------- 8 TACTICAL ALERT CARDS ---------------- */}
        <div
          className={cn(
            "grid gap-4 p-4",
            variant === "full" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1 sm:grid-cols-2",
          )}
        >
          {filteredItems.map((item) => {
            const Icon = item.icon;
            const style = SEVERITY_STYLES[item.severity];
            const steps = item.translation.mitigationSteps;
            const completedCount = steps.filter((_, idx) =>
              Boolean(checkedSteps[`${item.key}-${idx}`]),
            ).length;

            return (
              <article
                key={item.key}
                data-severity={item.severity}
                className={cn(
                  "relative flex flex-col gap-3 overflow-hidden rounded-[var(--radius-md)] border bg-[var(--surface-tile)] p-4 transition-all duration-200 backdrop-blur-md",
                  item.severity === "critical" &&
                    "border-crimson/45 bg-crimson/10",
                  item.severity === "warning" &&
                    "border-amber/40 bg-amber/10",
                  item.severity === "watch" &&
                    "border-[var(--border-hairline)] hover:border-[var(--accent)]/40",
                  item.severity === "nominal" &&
                    "border-[var(--border-hairline)] hover:border-[var(--border-subtle)]",
                )}
              >
                {/* Tactical Corner Hazard Accent Bar */}
                <div
                  className={cn(
                    "absolute top-0 left-0 right-0 h-0.5",
                    item.severity === "critical"
                      ? "bg-[var(--status-danger)]"
                      : item.severity === "warning"
                        ? "bg-[var(--status-warn)]"
                        : item.severity === "watch"
                          ? "bg-[var(--accent)]/60"
                          : "bg-transparent",
                  )}
                />
                {/* Card Header: Icon, Titles & Severity Badge */}
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={cn(
                          "mt-0.5 grid size-7 shrink-0 place-items-center rounded-[var(--radius-sm)] border",
                          style.chip,
                        )}
                      >
                        <Icon className="size-4" />
                      </div>
                      <div>
                        <h3 className="font-sans text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                          {localize(item.translation.title)}
                        </h3>
                        <div className="mt-0.5 font-sans text-xs text-[var(--text-muted)]">
                          {localize(item.source)}
                        </div>
                      </div>
                    </div>
                    <SeverityChip severity={item.severity} />
                  </div>

                  {/* Telemetry Metric Highlight */}
                  <div className="mt-3 flex flex-col gap-1 rounded-[var(--radius-md)] border border-border/50 bg-background/80 px-3 py-2">
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      <LocalizedText text="Telemetry" />
                    </span>
                    <span
                      className={cn("font-mono text-sm font-semibold tabular-nums", style.text)}
                    >
                      {item.metric}
                    </span>
                  </div>

                  {/* Detail description */}
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {localize(item.detail)}
                  </p>
                </div>

                {/* Tactical Farmer Mitigation Checklist */}
                <details className="group mt-2.5 border-t border-border/50 pt-2.5">
                  <summary className="flex min-h-[36px] cursor-pointer list-none items-center justify-between gap-2 rounded-[var(--radius-md)] text-sm font-mono font-medium text-[var(--text-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
                    <span className="flex items-center gap-2">
                      <span>{localize(t.hazards.actionChecklist)}</span>
                      <span className="rounded-[var(--radius-full)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-secondary)]">
                        {completedCount}/{steps.length} {localize(t.hazards.completed)}
                      </span>
                    </span>
                    {completedCount === steps.length && (
                      <span className="flex items-center gap-1 font-mono text-xs text-[var(--status-ok)]">
                        <Check className="size-3.5" /> <LocalizedText text="All Done" />
                      </span>
                    )}
                    <ChevronDown
                      className="size-4 shrink-0 text-[var(--text-secondary)] transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <ul className="mt-2 space-y-2">
                    {steps.map((step, idx) => {
                      const stepKey = `${item.key}-${idx}`;
                      const isDone = Boolean(checkedSteps[stepKey]);

                      return (
                        <li key={stepKey}>
                          <button
                            type="button"
                            aria-pressed={isDone}
                            onClick={() => toggleStep(stepKey)}
                            className={cn(
                              "btn-card w-full flex-row items-start justify-start gap-2",
                              isDone && "line-through",
                            )}
                          >
                            <span className="mt-0.5 shrink-0 text-[var(--accent)]">
                              {isDone ? (
                                <CheckCircle2 className="size-4 text-[var(--status-ok)]" />
                              ) : (
                                <Circle className="size-4 text-[var(--text-muted)]" />
                              )}
                            </span>
                            <span
                              className={cn(
                                "flex-1 leading-snug",
                                isDone && "line-through text-[var(--text-muted)]",
                              )}
                            >
                              <span className="mr-1 font-mono text-xs font-semibold text-[var(--text-muted)]">
                                {idx + 1}.
                              </span>
                              {localize(step)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </details>
              </article>
            );
          })}
        </div>
      </div>

      {/* ---------------- PRINTABLE FARMER ADVISORY BULLETIN MODAL ---------------- */}
      {showBulletin && (
        <FarmerAdvisoryModal
          telemetry={telemetry}
          tacticalHazards={tacticalHazards}
          checkedSteps={checkedSteps}
          onClose={() => setShowBulletin(false)}
        />
      )}
    </section>
  );
}

/**
 * Print & PDF-Optimized Farmer Advisory Report Modal
 */
export function FarmerAdvisoryModal({
  telemetry,
  tacticalHazards,
  checkedSteps,
  onClose,
}: {
  telemetry?: AgroTelemetry | undefined;
  tacticalHazards: TacticalHazardItem[];
  checkedSteps: Record<string, boolean>;
  onClose: () => void;
}) {
  const { language } = useLanguage();
  const translationLanguage: SupportedLanguage =
    language === "hi" || language === "kn" ? language : "en";
  const t = translations[translationLanguage];
  const b = t.bulletin;
  const localize = (text: string) => <LocalizedText text={text} />;

  const lat = telemetry?.input?.lat ?? 13.13;
  const lon = telemetry?.input?.lon ?? 78.13;
  const region = telemetry?.meta?.regionLabel ?? "Bengaluru / Kolar Agro-Zone";
  const climateZone = telemetry?.meta?.climateZone ?? "Semi-Arid Tropics";
  const cropName = telemetry?.crop?.crop ?? "Finger Millet (Ragi)";
  const cropTranslated = t.crops[cropName] ?? cropName;
  const yieldEst = telemetry?.crop?.yieldTPerHa ?? 2.6;
  const deficit = telemetry?.crop?.deficitMm ?? 34;
  const borewellFlow = telemetry?.crop?.borewellYieldLph ?? 3400;
  const healthScore = telemetry?.plantHealth?.overall ?? 78;

  // Resolve Agro-Climatic Zone & World Region for this field
  const zoneInfo = useMemo(() => {
    return resolveAgroZoneAndWorldRegion(
      lat,
      lon,
      region,
      "India",
      telemetry?.meta?.elevationM || 500,
    );
  }, [lat, lon, region, telemetry]);

  // Resolve Top 5 Climate-Resilient Recommended Crops from 600-Crop Atlas
  const topCrops = useMemo(() => {
    const evalContext = {
      lat,
      lon,
      indiaZone: zoneInfo.indiaZone,
      worldRegion: zoneInfo.worldRegion,
      smapMoisture: 25,
      ecostressESI: 0.75,
      elevationM: telemetry?.meta?.elevationM || 500,
    };
    return GLOBAL_CROP_ATLAS_600.map((c) => evaluateCrop600Suitability(c, evalContext))
      .sort((a, b) => b.adjustedScore - a.adjustedScore)
      .slice(0, 5);
  }, [lat, lon, zoneInfo, deficit, telemetry]);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60 p-4 sm:p-6 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      {/* Modal Card */}
      <div
        className="relative flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-[var(--shadow-hud)] printable-bulletin"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header Actions (Hidden in Print View) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-5 py-3.5 no-print">
          <span className="font-sans text-xs font-medium text-[var(--accent)]">
            {localize(b.officialSubtitle)}
          </span>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={handlePrint}
            >
              <Printer className="mr-1.5 size-3.5" />
              {localize(b.printAction)}
            </Button>
            <Button
              type="button"
              size="icon"
              variant="icon"
              onClick={onClose}
              aria-label={t.hazards.close}
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* ---------------- OFFICIAL BULLETIN PRINTABLE CONTENT ---------------- */}
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-6 printable-paper text-[var(--text-primary)]">
          {/* Official Emblem & Header */}
          <div className="border-b-2 border-[var(--accent)]/40 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="grid size-12 place-items-center rounded-[var(--radius-md)] border-2 border-[var(--accent)] bg-[var(--accent-surface)] text-[var(--accent)]">
                  <ShieldAlert className="size-7" />
                </div>
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
                    {localize(b.officialTitle)}
                  </h2>
                  <p className="font-mono text-xs text-[var(--text-muted)]">
                    {localize(b.governmentAuth)}
                  </p>
                </div>
              </div>
              <div className="text-right font-mono text-xs text-[var(--text-muted)]">
                <div className="font-semibold text-[var(--accent)]">{localize(b.bulletinRef)}</div>
                <div>
                  {new Date().toLocaleDateString(
                    `${language}-${language === "zh" ? "CN" : language === "ar" ? "SA" : language === "ru" ? "RU" : language === "ja" ? "JP" : language === "ko" ? "KR" : language === "de" ? "DE" : language === "fr" ? "FR" : language === "es" ? "ES" : "IN"}`,
                    { dateStyle: "long" },
                  )}
                </div>
                <div>
                  <LocalizedText text="GPS: " />
                  {lat.toFixed(4)}
                  <LocalizedText text="°N, " />
                  {lon.toFixed(4)}
                  <LocalizedText text="°E" />
                </div>
              </div>
            </div>
          </div>

          {/* Location & Field Health Vitals Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-[var(--radius-md)] border border-border/60 bg-background/40 p-4">
            <div>
              <div className="font-mono text-xs text-[var(--text-muted)]">{localize(t.hud.climateZone)}</div>
              <div className="font-semibold text-sm">{region}</div>
              <div className="font-mono text-xs text-[var(--text-muted)]">
                <LocalizedText text={climateZone} />
              </div>
              <div className="font-mono text-xs text-[var(--accent)] mt-0.5">
                <LocalizedText text="Zone: " />
                {zoneInfo.zoneDisplay} · {zoneInfo.worldRegion}
              </div>
            </div>
            <div>
              <div className="font-mono text-xs text-[var(--text-muted)]">{localize(t.hud.recommendedCrop)}</div>
              <div className="font-semibold text-sm text-[var(--status-ok)]">
                <LocalizedText text={cropTranslated} />
              </div>
              <div className="font-mono text-xs text-[var(--text-muted)]">
                <LocalizedText text="Est. " />
                {yieldEst} <LocalizedText text=" T/ha" />
              </div>
            </div>
            <div>
              <div className="font-mono text-xs text-[var(--text-muted)]">{localize(t.hud.fieldHealth)}</div>
              <div className="font-mono text-xl font-bold text-[var(--status-ok)]">
                {healthScore}
                <span className="text-xs text-[var(--text-muted)]">/100</span>
              </div>
              <div className="font-mono text-xs text-[var(--text-muted)]">
                <LocalizedText text="NASA Satellite Ingest" />
              </div>
            </div>
            <div>
              <div className="font-mono text-xs text-[var(--text-muted)]">{localize(t.hud.borewellYield)}</div>
              <div className="font-mono text-sm font-semibold text-[var(--accent)]">
                {borewellFlow.toLocaleString()} <LocalizedText text=" LPH" />
              </div>
              <div className="font-mono text-xs text-[var(--text-muted)]">
                <LocalizedText text="Deficit: " />
                {deficit} <LocalizedText text=" mm" />
              </div>
            </div>
          </div>

          {/* Top 5 Climate-Resilient Recommended Crops (600-Crop Atlas) */}
          <div className="rounded-[var(--radius-md)] border border-border/60 bg-background/30 p-4">
            <div className="flex items-center justify-between border-b border-border/40 pb-2 mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="size-4 text-[var(--accent)]" />
                <h3 className="text-xs font-bold text-[var(--accent)]">
                  <LocalizedText
                    text="Top 5 climate-resilient recommended crops (Global Atlas 600)"
                  />
                </h3>
              </div>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                <LocalizedText text="Zonal suitability engine · Geo-resolved" />
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead>
                  <tr className="border-b border-border/40 text-xs text-[var(--text-muted)]">
                    <th className="py-1.5 px-2">#</th>
                    <th className="py-1.5 px-2">
                      <LocalizedText text="Crop & Botanical Name" />
                    </th>
                    <th className="py-1.5 px-2"><LocalizedText text="Category" /></th>
                    <th className="py-1.5 px-2"><LocalizedText text="Suitability" /></th>
                    <th className="py-1.5 px-2"><LocalizedText text="Water Need" /></th>
                    <th className="py-1.5 px-2"><LocalizedText text="Cycle" /></th>
                    <th className="py-1.5 px-2">
                      <LocalizedText text="Key Resilience Trait" />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/20">
                  {topCrops.map((c, idx) => {
                    const color = getCropSuitabilityColor(c.adjustedScore);
                    return (
                      <tr key={c.id} className="hover:bg-white/5 transition-colors">
                        <td className="py-2 px-2 font-bold text-[var(--text-muted)]">{idx + 1}</td>
                        <td className="py-2 px-2">
                          <span className="font-bold text-[var(--text-primary)] text-xs">{c.name}</span>
                          <span className="block text-xs italic text-[var(--text-muted)]">
                            {c.botanicalName}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-[var(--text-muted)] text-xs capitalize">
                          <LocalizedText text={c.category} />
                        </td>
                        <td className="py-2 px-2">
                          <span
                            className={cn(
                              "inline-block rounded-[var(--radius-sm)] px-2 py-0.5 font-bold text-xs",
                              color.text,
                              color.bg,
                              color.border,
                              "border",
                            )}
                          >
                            {c.adjustedScore}/100
                          </span>
                        </td>
                        <td className="py-2 px-2 text-[var(--accent)] font-semibold">
                          {c.waterRequirementMm} <LocalizedText text=" mm" />
                        </td>
                        <td className="py-2 px-2 text-[var(--text-muted)]">
                          {c.durationDays} <LocalizedText text=" days" />
                        </td>
                        <td className="py-2 px-2 text-[var(--text-muted)] text-xs max-w-[200px]">
                          <LocalizedText text={c.agronomicNotes || "High zonal resilience"} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tactical Hazard Alerts & Action Checklists */}
          <div>
            <h3 className="mb-3 text-sm font-bold text-[var(--accent)]">
              {localize(b.hazardMitigationMatrix)}
            </h3>

            <div className="space-y-4">
              {tacticalHazards.map((item, idx) => {
                const style = SEVERITY_STYLES[item.severity];
                const steps = item.translation.mitigationSteps;

                return (
                  <div
                    key={item.key}
                    className={cn(
                      "rounded-[var(--radius-md)] border p-3.5",
                      style.ring,
                      item.severity === "critical" ? "bg-crimson/5" : "bg-background/40",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/40 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[var(--text-muted)]">
                          {idx + 1}.
                        </span>
                        <h4 className="font-semibold text-sm">
                          {localize(item.translation.title)}
                        </h4>
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          ({localize(item.source)})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={cn("font-mono text-xs font-semibold", style.text)}>
                          {item.metric}
                        </span>
                        <SeverityChip severity={item.severity} />
                      </div>
                    </div>

                    <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                      {localize(item.detail)}
                    </p>

                    {/* Mitigation Checklist */}
                    <div className="mt-3">
                      <div className="font-mono text-xs font-semibold text-[var(--accent)] mb-1.5">
                        {localize(t.hazards.actionChecklist)}:
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {steps.map((st, sIdx) => {
                          const isDone = Boolean(checkedSteps[`${item.key}-${sIdx}`]);
                          return (
                            <div
                              key={sIdx}
                              className={cn(
                                "flex items-start gap-1.5 rounded-[var(--radius-sm)] border p-1.5 text-xs",
                                isDone
                                  ? "border-emerald/40 bg-emerald/5 text-[var(--status-ok)] font-medium"
                                  : "border-border/30 bg-background/50",
                              )}
                            >
                              <span className="mt-0.5 shrink-0">
                                {isDone ? (
                                  <Check className="size-3 text-[var(--status-ok)] font-bold" />
                                ) : (
                                  <span className="block size-2.5 rounded-[var(--radius-sm)] border border-[var(--text-muted)]" />
                                )}
                              </span>
                              <span className="leading-snug">{localize(st)}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Official Endorsement & Signatures Section */}
          <div className="border-t-2 border-[var(--accent)]/30 pt-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center font-mono text-xs text-[var(--text-muted)]">
              <div className="border-t border-dashed border-border/80 pt-2">
                <div className="h-8" />
                <div className="font-medium text-[var(--text-primary)]">
                  {localize(b.signatures.officerTitle)}
                </div>
              </div>
              <div className="border-t border-dashed border-border/80 pt-2">
                <div className="h-8" />
                <div className="font-medium text-[var(--text-primary)]">
                  {localize(b.signatures.leadAgronomist)}
                </div>
              </div>
              <div className="border-t border-dashed border-border/80 pt-2">
                <div className="h-8" />
                <div className="font-medium text-[var(--text-primary)]">
                  {localize(b.signatures.farmerAcknowledgment)}
                </div>
              </div>
              <div className="border-t border-dashed border-border/80 pt-2">
                <div className="h-8" />
                <div className="font-medium text-[var(--text-primary)]">
                  {localize(b.signatures.dateStamped)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
