import {
  type ZoomEarthLayerId,
  type SubLayerId,
  ZOOM_EARTH_LAYERS_META,
} from "@/types/zoomEarthLayers";
import { cn } from "@/lib/utils";
import { LocalizedText } from "@/components/i18n/LocalizedText";

interface DynamicColorScaleBarProps {
  activeLayer: ZoomEarthLayerId;
  activeSubLayer?: SubLayerId;
  hoverValue?: number | string | null;
  className?: string;
}

export function DynamicColorScaleBar({
  activeLayer,
  activeSubLayer,
  hoverValue,
  className,
}: DynamicColorScaleBarProps) {
  const meta = ZOOM_EARTH_LAYERS_META[activeLayer] || ZOOM_EARTH_LAYERS_META["satellite"]!;
  const scale = meta.colorScale;

  const isWetBulb = activeLayer === "humidity" && activeSubLayer === "hum_wetbulb";
  const stops = isWetBulb
    ? [
        { value: "16", color: "#10b981", label: "16" },
        { value: "22", color: "#84cc16", label: "22" },
        { value: "26", color: "#eab308", label: "26" },
        { value: "30", color: "#f97316", label: "30" },
        { value: "34", color: "#ef4444", label: "34" },
        { value: "36+", color: "#831843", label: "36" },
      ]
    : scale.stops;

  const gradient = isWetBulb
    ? "linear-gradient(to right, #10b981, #84cc16, #eab308, #f97316, #ef4444, #831843)"
    : scale.gradientCss;

  const unit = isWetBulb ? "°C Wet-Bulb" : scale.unit;

  return (
    <div
      data-hud-overlay="dynamic-color-scale"
      className={cn(
        "pointer-events-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-3 py-2 text-[var(--text-primary)] shadow-[var(--shadow-hud)] backdrop-blur-xl select-none transition-all duration-200",
        className,
      )}
    >
      {/* Title & Unit Header */}
      <div className="mb-1 flex items-center justify-between gap-2 font-mono text-xs">
        <span className="flex items-center gap-1 font-semibold text-[var(--text-primary)]">
          <span>{meta.emoji}</span>
          <span>{isWetBulb ? "Wet-Bulb Heat Stress" : scale.title}</span>
        </span>
        <span className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs font-bold text-[var(--accent)]">
          {unit}
        </span>
      </div>

      {/* Gradient Bar */}
      <div className="relative h-2.5 w-44 sm:w-52 overflow-hidden rounded-[var(--radius-full)] border border-[var(--border-subtle)]">
        <div className="h-full w-full" style={{ background: gradient }} />
      </div>

      {/* Stop Labels */}
      <div className="mt-1 flex w-44 sm:w-52 justify-between px-0.5 font-mono text-xs text-[var(--text-muted)]">
        {stops.map((stop, idx) => (
          <span
            key={idx}
            className={cn(
              "tracking-tighter",
              idx === 0 ? "text-left" : idx === stops.length - 1 ? "text-right" : "text-center",
            )}
          >
            {stop.label || stop.value}
          </span>
        ))}
      </div>

      {/* Optional Hover / Live Value Tag */}
      {hoverValue !== undefined && hoverValue !== null && (
        <div className="mt-1.5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-1.5 font-mono text-xs text-[var(--text-muted)]">
          <LocalizedText text="Live reading:" />
          <span className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-bold text-[var(--accent)] tabular-nums">
            {hoverValue} {unit}
          </span>
        </div>
      )}
    </div>
  );
}
