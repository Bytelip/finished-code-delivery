import { Play, Pause, SkipBack, SkipForward, Layers, Calendar } from "lucide-react";
import { cn } from "@/lib/utils";
import { LocalizedText } from "@/components/i18n/LocalizedText";

export interface TimeStep {
  id: string;
  label: string;
  dateLabel: string;
  timestamp: string;
  offsetDays?: number;
}

export const ZOOM_EARTH_TIME_STEPS: TimeStep[] = [
  { id: "-90d", label: "-90D", dateLabel: "-90d", timestamp: "90 Days Ago", offsetDays: -90 },
  { id: "-60d", label: "-60D", dateLabel: "-60d", timestamp: "60 Days Ago", offsetDays: -60 },
  { id: "-30d", label: "-30D", dateLabel: "-30d", timestamp: "30 Days Ago", offsetDays: -30 },
  { id: "-7d", label: "-7D", dateLabel: "-7d", timestamp: "7 Days Ago", offsetDays: -7 },
  {
    id: "live",
    label: "LIVE",
    dateLabel: "Today (LIVE)",
    timestamp: "Today (LIVE)",
    offsetDays: 0,
  },
  { id: "+7d", label: "+7D", dateLabel: "+7d", timestamp: "+7 Days", offsetDays: 7 },
  { id: "+30d", label: "+30D", dateLabel: "+30d", timestamp: "+30 Days", offsetDays: 30 },
  { id: "+60d", label: "+60D", dateLabel: "+60d", timestamp: "+60 Days", offsetDays: 60 },
  { id: "+90d", label: "+90D", dateLabel: "+90d", timestamp: "+90 Days", offsetDays: 90 },
  { id: "+150d", label: "+150D", dateLabel: "+150d", timestamp: "+150 Days", offsetDays: 150 },
];

export const LIVE_TIME_STEP_INDEX = ZOOM_EARTH_TIME_STEPS.findIndex((s) => s.id === "live");

export function formatOffsetDate(baseDate: Date, offsetDays: number): Date {
  return new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + offsetDays,
    baseDate.getHours(),
    baseDate.getMinutes(),
    baseDate.getSeconds(),
  );
}

interface TimePlayerPillProps {
  currentStepIndex: number;
  onStepChange: (index: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  referenceDate?: Date;
  customDate?: string;
  onCustomDateChange?: (isoDate: string) => void;
  showModelBadge?: boolean;
  compact?: boolean;
  className?: string;
}

export function TimePlayerPill({
  currentStepIndex,
  onStepChange,
  isPlaying,
  onTogglePlay,
  referenceDate,
  customDate,
  onCustomDateChange,
  showModelBadge = false,
  compact = false,
  className,
}: TimePlayerPillProps) {
  const currentStep =
    ZOOM_EARTH_TIME_STEPS[currentStepIndex] ?? ZOOM_EARTH_TIME_STEPS[LIVE_TIME_STEP_INDEX]!;
  const isLive = currentStep.id === "live" && !customDate;

  const displayDateLabel = referenceDate
    ? `${referenceDate.toLocaleDateString("en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })} (${isLive ? "Live" : customDate ? "Custom" : currentStep.label})`
    : currentStep.timestamp;

  const handlePrev = () => {
    onCustomDateChange?.("");
    onStepChange(currentStepIndex > 0 ? currentStepIndex - 1 : ZOOM_EARTH_TIME_STEPS.length - 1);
  };

  const handleNext = () => {
    onCustomDateChange?.("");
    onStepChange((currentStepIndex + 1) % ZOOM_EARTH_TIME_STEPS.length);
  };

  const handleJumpLive = () => {
    onCustomDateChange?.("");
    if (LIVE_TIME_STEP_INDEX !== -1) onStepChange(LIVE_TIME_STEP_INDEX);
  };

  return (
    <div
      data-hud-overlay="time-player-dock"
      className={cn(
        "pointer-events-auto flex shrink-0 items-center gap-1.5 select-none",
        !compact && "flex-wrap gap-2",
        className,
      )}
    >
      {/* Center Player Pill */}
      <div
        className={cn(
          "flex items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border-hairline)] px-1.5 py-0.5 text-xs font-mono text-[var(--text-primary)]",
          compact ? "flex-nowrap bg-[var(--surface-tile)]" : "flex-wrap bg-[var(--surface-glass)] px-2 py-1 shadow-[var(--shadow-hud)] backdrop-blur-xl",
        )}
      >
        {/* Play / Pause Button */}
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? "Pause Timeline Animation" : "Play Timeline Animation"}
          title={isPlaying ? "Pause Timeline Animation" : "Play Timeline Animation"}
          className="btn-primary"
        >
          {isPlaying ? (
            <Pause className="size-3.5 fill-current" />
          ) : (
            <Play className="size-3.5 fill-current ml-0.5" />
          )}
        </button>

        {/* Step Backward */}
        <button
          type="button"
          onClick={handlePrev}
          aria-label="Step Backward"
          title="Step Backward"
          className="btn-icon"
        >
          <SkipBack className="size-3.5 text-[var(--text-muted)]" />
        </button>

        {/* Current Timestamp Display */}
        <div className={cn("px-1.5 py-0.5 text-center", compact ? "min-w-[8.25rem]" : "min-w-[9.5rem]")}>
          <span
            data-testid="time-player-date"
            className="block truncate font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]"
          >
            {displayDateLabel}
          </span>
        </div>

        {/* Step Forward */}
        <button
          type="button"
          onClick={handleNext}
          aria-label="Step Forward"
          title="Step Forward"
          className="btn-icon"
        >
          <SkipForward className="size-3.5 text-[var(--text-muted)]" />
        </button>

        {/* Optional Date Scrubber Jump */}
        {onCustomDateChange && !compact && (
          <label
            className="hidden sm:inline-flex min-h-[36px] items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] px-2.5 text-xs text-[var(--text-muted)] cursor-pointer hover:border-[var(--accent)]"
            title="Scrub season clock to any date"
          >
            <Calendar className="size-3 text-[var(--accent)]" />
            <input
              type="date"
              aria-label="Scrub timeline to specific date"
              value={customDate ?? ""}
              onChange={(e) => onCustomDateChange(e.target.value)}
              className="w-[7.25rem] bg-transparent font-mono text-xs text-[var(--text-primary)] outline-none"
            />
          </label>
        )}

        {/* LIVE Badge Button */}
        <button
          type="button"
          onClick={handleJumpLive}
          aria-pressed={isLive}
          title="Jump to Live System Clock"
          className={cn(
            isLive ? "btn-primary" : "btn-secondary",
            "shrink-0 whitespace-nowrap",
          )}
        >
          <span
            className={cn("size-1.5 rounded-[var(--radius-full)]", isLive && "animate-pulse")}
            style={{
              backgroundColor: isLive ? "var(--status-ok)" : "var(--text-muted)",
            }}
          />
          <span className={isLive ? "text-[var(--status-ok)]" : "text-[var(--text-primary)]"}>
            <LocalizedText text="Live" />
          </span>
        </button>
      </div>

      {showModelBadge && (
        <div className="hidden lg:flex items-center gap-1.5 rounded-[var(--radius-full)] border border-[var(--border-hairline)] bg-[var(--surface-glass)] px-3 py-1 font-sans text-xs text-[var(--text-muted)] shadow-sm backdrop-blur-md">
          <Layers className="size-3 text-[var(--accent)]" />
          <LocalizedText text="NASA GIBS · Open-Meteo 7D" />
        </div>
      )}
    </div>
  );
}
