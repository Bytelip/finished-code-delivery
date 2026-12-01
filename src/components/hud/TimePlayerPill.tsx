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
      })} (${isLive ? "LIVE" : customDate ? "CUSTOM" : currentStep.label})`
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
      className={cn("pointer-events-auto flex flex-wrap items-center gap-2 select-none", className)}
    >
      {/* Center Player Pill */}
      <div className="flex flex-wrap items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-2 py-1 text-xs font-mono text-[var(--text-primary)] shadow-[var(--shadow-hud)] backdrop-blur-xl">
        {/* Play / Pause Button */}
        <button
          type="button"
          onClick={onTogglePlay}
          aria-label={isPlaying ? "Pause Timeline Animation" : "Play Timeline Animation"}
          title={isPlaying ? "Pause Timeline Animation" : "Play Timeline Animation"}
          className="flex size-7 shrink-0 items-center justify-center rounded-full shadow-sm transition-all cursor-pointer"
          style={{
            backgroundColor: "var(--accent)",
            color: "var(--primary-foreground)",
          }}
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
          className="grid size-7 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-surface)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <SkipBack className="size-3.5" />
        </button>

        {/* Current Timestamp Display */}
        <div className="min-w-[9.5rem] px-1.5 py-0.5 text-center">
          <span
            data-testid="time-player-date"
            className="block truncate font-semibold tracking-wide text-xs text-[var(--text-primary)]"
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
          className="grid size-7 place-items-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--accent-surface)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <SkipForward className="size-3.5" />
        </button>

        {/* Optional Date Scrubber Jump */}
        {onCustomDateChange && (
          <label
            className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] text-[var(--text-muted)] cursor-pointer hover:border-[var(--accent)]"
            title="Scrub season clock to any date"
          >
            <Calendar className="size-3 text-[var(--accent)]" />
            <input
              type="date"
              aria-label="Scrub timeline to specific date"
              value={customDate ?? ""}
              onChange={(e) => onCustomDateChange(e.target.value)}
              className="w-[6.75rem] bg-transparent font-mono text-[11px] text-[var(--text-primary)] outline-none"
            />
          </label>
        )}

        {/* LIVE Badge Button */}
        <button
          type="button"
          onClick={handleJumpLive}
          title="Jump to Live System Clock"
          className="flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold tracking-wider uppercase transition-all cursor-pointer"
          style={{
            borderColor: isLive
              ? "color-mix(in srgb, var(--status-ok) 50%, transparent)"
              : "var(--border-subtle)",
            backgroundColor: isLive
              ? "color-mix(in srgb, var(--status-ok) 15%, var(--bg-surface))"
              : "var(--bg-surface)",
            color: isLive ? "var(--status-ok)" : "var(--text-muted)",
          }}
        >
          <span
            className={cn("size-1.5 rounded-full", isLive && "animate-pulse")}
            style={{
              backgroundColor: isLive ? "var(--status-ok)" : "var(--text-muted)",
            }}
          />
          <LocalizedText text="LIVE" />
        </button>
      </div>

      {showModelBadge && (
        <div className="hidden lg:flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-3 py-1 text-xs font-mono text-[var(--text-muted)] shadow-sm backdrop-blur-md">
          <Layers className="size-3 text-[var(--accent)]" />
          <LocalizedText text="NASA GIBS · Open-Meteo 7D" />
        </div>
      )}
    </div>
  );
}
