import {
  Calendar,
  Clock,
  Compass,
  Crosshair,
  Loader2,
  MapPin,
  Sprout,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CatalogCropEntry,
  CropCycleStatus,
  CropSeasonAlignment,
  DetectedSeasonInfo,
} from "@/services/cropCareAndSeasonEngine";

export type GpsLockMode = "map-fallback" | "gps-locked" | "lan-fallback" | "locating";

interface SeasonIndicatorWidgetProps {
  season: DetectedSeasonInfo;
  crop: CatalogCropEntry;
  cycle: CropCycleStatus;
  alignment: CropSeasonAlignment;
  isTimeScrubbed: boolean;
  gpsMode?: GpsLockMode;
  onSyncGps?: () => void;
  onJumpToMyCrop?: () => void;
  compact?: boolean;
  className?: string;
}

export function SeasonIndicatorWidget({
  season,
  crop,
  cycle,
  alignment,
  isTimeScrubbed,
  gpsMode = "map-fallback",
  onSyncGps,
  onJumpToMyCrop,
  compact = false,
  className,
}: SeasonIndicatorWidgetProps) {
  const zone = season.agroClimaticZone;

  return (
    <div
      data-testid="season-indicator-widget"
      className={cn(
        compact
          ? "flex min-w-0 shrink-0 items-center gap-1.5"
          : "flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--surface-glass)] px-3 py-2 shadow-[var(--shadow-hud)] backdrop-blur-xl",
        className,
      )}
    >
      {/* Left: Auto-detected Season + 15-Zone Agro-Climatic Badge + GPS Sync */}
      <div
        className={cn(
          "flex min-w-0 items-center gap-1.5",
          compact ? "flex-nowrap" : "flex-wrap sm:gap-2",
        )}
      >
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] border px-2.5 py-1 font-sans text-xs font-medium"
          style={{
            borderColor: "color-mix(in oklab, var(--accent) 32%, transparent)",
            backgroundColor: "color-mix(in oklab, var(--accent) 10%, var(--bg-surface))",
            color: "var(--accent)",
          }}
        >
          <Clock className="size-3.5 shrink-0" />
          <span>{isTimeScrubbed ? "Scrubbed" : "Auto Season"}</span>
        </span>

        <div className="flex shrink-0 items-center gap-1.5 font-sans text-xs sm:text-sm">
          <span className="font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap">
            {season.name}
          </span>
          {!compact && (
            <span className="font-sans text-xs text-[var(--text-muted)]">({season.monthRange})</span>
          )}
        </div>

        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] px-2 py-0.5 font-mono text-xs tabular-nums text-[var(--text-secondary)]"
          title={season.systemLabel}
        >
          <Calendar className="size-3 text-[var(--text-muted)]" />
          <span>{season.daysRemaining}d left</span>
        </span>

        {zone ? (
          <span
            data-testid="agro-zone-badge"
            className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] px-2.5 py-0.5 font-sans text-xs font-medium text-[var(--text-primary)]"
            title={`${zone.description} · States: ${zone.statesCovered.join(", ")} · Soil: ${zone.dominantSoil}`}
          >
            <MapPin className="size-3 shrink-0 text-[var(--accent)]" />
            <span className={cn("whitespace-nowrap", !compact && "truncate font-semibold")}>
              Zone {zone.zoneNumber} ({zone.code}){compact ? "" : ` · ${zone.name}`}
            </span>
          </span>
        ) : (
          <span
            data-testid="agro-zone-badge"
            className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] px-2.5 py-0.5 font-sans text-xs text-[var(--text-muted)]"
          >
            <Compass className="size-3 shrink-0 text-[var(--accent)]" />
            <span className="whitespace-nowrap">{season.hemisphere}</span>
          </span>
        )}

        {onSyncGps && (
          <button
            type="button"
            data-testid="season-bar-gps-sync"
            onClick={onSyncGps}
            disabled={gpsMode === "locating"}
            title={
              gpsMode === "lan-fallback"
                ? "LAN HTTP fallback active (using map coordinates). Click to retry geolocation."
                : "Detect browser GPS coordinates and update Agro-Climatic Zone"
            }
            className="btn-secondary shrink-0 whitespace-nowrap"
          >
            {gpsMode === "locating" ? (
              <Loader2 className="size-3 animate-spin text-[var(--accent)]" />
            ) : (
              <Crosshair
                className="size-3"
                style={{
                  color: gpsMode === "gps-locked" ? "var(--status-ok)" : "var(--accent)",
                }}
              />
            )}
            <span>
              {gpsMode === "locating"
                ? "GPS…"
                : gpsMode === "gps-locked"
                  ? "GPS Live"
                  : gpsMode === "lan-fallback"
                    ? "Map Coords"
                    : "Sync GPS"}
            </span>
          </button>
        )}
      </div>

      {/* Right: Synced Crop + In-Season / Off-Season Badge */}
      <div className={cn("flex min-w-0 items-center gap-1.5", compact ? "flex-nowrap" : "flex-wrap gap-2")}>
        <button
          type="button"
          onClick={onJumpToMyCrop}
          className="btn-secondary shrink-0 whitespace-nowrap"
          title="Jump to My Crop & Daily Care module"
        >
          <Sprout className="size-3.5 shrink-0 text-[var(--status-ok)]" />
          <span className="font-semibold">{crop.name}</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="shrink-0 font-mono tabular-nums text-[var(--accent)]">
            {cycle.isEstimatedDay
              ? `~Day ${cycle.dayNumber}`
              : cycle.dayNumber === 0
                ? "Pre-sow"
                : `Day ${cycle.dayNumber}`}
          </span>
        </button>

        <span
          data-testid="season-alignment-badge"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-full)] border px-2.5 py-1 font-sans text-xs font-medium"
          style={{
            borderColor: alignment.isInSeason
              ? "color-mix(in oklab, var(--status-ok) 35%, transparent)"
              : "color-mix(in oklab, var(--status-warn) 38%, transparent)",
            backgroundColor: alignment.isInSeason
              ? "color-mix(in oklab, var(--status-ok) 12%, var(--bg-surface))"
              : "color-mix(in oklab, var(--status-warn) 14%, var(--bg-surface))",
            color: alignment.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
          }}
          title={alignment.summary}
        >
          {alignment.isInSeason ? (
            <CheckCircle2 className="size-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="size-3.5 shrink-0" />
          )}
          <span className="whitespace-nowrap">
            {compact ? alignment.shortBadge : alignment.badgeText}
          </span>
        </span>
      </div>
    </div>
  );
}
