import { Calendar, Clock, Sprout, CheckCircle2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CatalogCropEntry,
  CropCycleStatus,
  CropSeasonAlignment,
  DetectedSeasonInfo,
} from "@/services/cropCareAndSeasonEngine";

interface SeasonIndicatorWidgetProps {
  season: DetectedSeasonInfo;
  crop: CatalogCropEntry;
  cycle: CropCycleStatus;
  alignment: CropSeasonAlignment;
  isTimeScrubbed: boolean;
  onJumpToMyCrop?: () => void;
  className?: string;
}

export function SeasonIndicatorWidget({
  season,
  crop,
  cycle,
  alignment,
  isTimeScrubbed,
  onJumpToMyCrop,
  className,
}: SeasonIndicatorWidgetProps) {
  return (
    <div
      data-testid="season-indicator-widget"
      className={cn(
        "flex w-full min-w-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-3 py-2 shadow-[var(--shadow-hud)] backdrop-blur-xl",
        className,
      )}
    >
      {/* Left: Auto-detected Active Season */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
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
      </div>

      {/* Right: Synced My Crop + In-Season / Off-Season Badge */}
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
                ? `Pre-sow`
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
