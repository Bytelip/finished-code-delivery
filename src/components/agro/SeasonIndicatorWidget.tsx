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
  className,
}: SeasonIndicatorWidgetProps) {
  const zone = season.agroClimaticZone;

  return (
    <div
      data-testid="season-indicator-widget"
      className={cn(
        "flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-3 py-2 shadow-[var(--shadow-hud)] backdrop-blur-xl",
        className,
      )}
    >
      {/* Left: Auto-detected Season + 15-Zone Agro-Climatic Badge + GPS Sync */}
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
        <span
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold"
          style={{
            borderColor: "color-mix(in srgb, var(--accent) 42%, transparent)",
            backgroundColor: "color-mix(in srgb, var(--accent) 12%, var(--bg-surface))",
            color: "var(--accent)",
          }}
        >
          <Clock className="size-3.5 shrink-0" />
          <span>{isTimeScrubbed ? "Scrubbed Clock" : "Auto Season"}</span>
        </span>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5 font-sans text-xs sm:text-sm">
          <span className="font-semibold tracking-tight text-[var(--text-primary)]">
            {season.name}
          </span>
          <span className="font-mono text-xs text-[var(--text-muted)]">({season.monthRange})</span>
        </div>

        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-xs tabular-nums text-[var(--text-primary)]"
          title={season.systemLabel}
        >
          <Calendar className="size-3 text-[var(--text-muted)]" />
          <span>{season.daysRemaining}d remaining</span>
        </span>

        {zone ? (
          <span
            data-testid="agro-zone-badge"
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-xs text-[var(--text-primary)]"
            title={`${zone.description} · States: ${zone.statesCovered.join(", ")} · Soil: ${zone.dominantSoil}`}
          >
            <MapPin className="size-3 shrink-0 text-[var(--accent)]" />
            <span className="truncate font-semibold">
              Zone {zone.zoneNumber} ({zone.code}) · {zone.name}
            </span>
          </span>
        ) : (
          <span
            data-testid="agro-zone-badge"
            className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-xs text-[var(--text-muted)]"
          >
            <Compass className="size-3 shrink-0 text-[var(--accent)]" />
            <span>{season.hemisphere} Hemisphere</span>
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
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer disabled:opacity-60"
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
                ? "Detecting GPS…"
                : gpsMode === "gps-locked"
                  ? "GPS Live"
                  : gpsMode === "lan-fallback"
                    ? "Map Coords (LAN)"
                    : "Sync GPS"}
            </span>
          </button>
        )}
      </div>

      {/* Right: Synced Crop + In-Season / Off-Season Badge */}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onJumpToMyCrop}
          className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] cursor-pointer"
          title="Jump to My Crop & Daily Care module"
        >
          <Sprout className="size-3.5 shrink-0 text-[var(--status-ok)]" />
          <span className="truncate font-semibold">{crop.name}</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="shrink-0 tabular-nums text-[var(--accent)]">
            {cycle.isEstimatedDay
              ? `~Day ${cycle.dayNumber}`
              : cycle.dayNumber === 0
                ? "Pre-sow"
                : `Day ${cycle.dayNumber}`}
          </span>
        </button>

        <span
          data-testid="season-alignment-badge"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold"
          style={{
            borderColor: alignment.isInSeason
              ? "color-mix(in srgb, var(--status-ok) 45%, transparent)"
              : "color-mix(in srgb, var(--status-warn) 50%, transparent)",
            backgroundColor: alignment.isInSeason
              ? "color-mix(in srgb, var(--status-ok) 14%, var(--bg-surface))"
              : "color-mix(in srgb, var(--status-warn) 16%, var(--bg-surface))",
            color: alignment.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
          }}
          title={alignment.summary}
        >
          {alignment.isInSeason ? (
            <CheckCircle2 className="size-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="size-3.5 shrink-0" />
          )}
          <span className="whitespace-nowrap">{alignment.badgeText}</span>
        </span>
      </div>
    </div>
  );
}
