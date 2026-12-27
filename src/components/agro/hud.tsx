import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { Severity } from "@/types/agroSpace";
import { LocalizedText } from "@/components/i18n/LocalizedText";

export function HudCard({
  title,
  subtitle,
  icon,
  right,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "hud-card flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--surface-glass)] p-4 sm:p-5 shadow-[var(--shadow-hud)] backdrop-blur-xl transition-all duration-200",
        className,
      )}
    >
      <header className="mb-3.5 flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div className="flex min-w-0 items-start gap-2.5">
          {icon && (
            <div className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] text-[var(--accent)] [&_svg]:size-4">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="truncate font-sans text-sm sm:text-base font-semibold tracking-tight text-[var(--text-primary)]">
              <LocalizedText text={title} />
            </h3>
            {subtitle && (
              <p className="mt-0.5 truncate font-sans text-xs text-[var(--text-muted)]">
                <LocalizedText text={subtitle} />
              </p>
            )}
          </div>
        </div>
        {right && <div className="shrink-0">{right}</div>}
      </header>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export const SEVERITY_STYLES: Record<
  Severity,
  { label: string; text: string; chip: string; dot: string; ring: string; glow: string }
> = {
  nominal: {
    label: "Nominal",
    text: "text-[var(--status-ok)]",
    chip: "border-[var(--border-hairline)] bg-[var(--surface-tile)] text-[var(--status-ok)]",
    dot: "bg-[var(--status-ok)]",
    ring: "border-[var(--border-hairline)]",
    glow: "",
  },
  watch: {
    label: "Watch",
    text: "text-[var(--accent)]",
    chip: "border-[var(--border-hairline)] bg-[var(--surface-tile)] text-[var(--accent)]",
    dot: "bg-[var(--accent)]",
    ring: "border-[var(--border-hairline)]",
    glow: "",
  },
  warning: {
    label: "Warning",
    text: "text-[var(--status-warn)]",
    chip: "border-amber/40 bg-amber/10 text-[var(--status-warn)]",
    dot: "bg-[var(--status-warn)]",
    ring: "border-amber/35",
    glow: "",
  },
  critical: {
    label: "Critical",
    text: "text-[var(--status-danger)]",
    chip: "border-crimson/45 bg-crimson/15 text-[var(--status-danger)]",
    dot: "bg-[var(--status-danger)]",
    ring: "border-crimson/45",
    glow: "",
  },
};

export function SeverityChip({ severity }: { severity: Severity }) {
  const s = SEVERITY_STYLES[severity];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border px-2.5 py-0.5 font-sans text-xs font-medium backdrop-blur-md transition-shadow",
        s.chip,
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-[var(--radius-full)]",
          s.dot,
          (severity === "critical" || severity === "warning") && "animate-pulse",
        )}
      />
      <LocalizedText text={s.label} />
    </span>
  );
}

export function Readout({
  label,
  value,
  unit,
  tone = "text-[var(--text-primary)]",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: string;
}) {
  const formattedValue =
    typeof value === "number" && Number.isFinite(value)
      ? Number.isInteger(value)
        ? value
        : Number(value.toFixed(2))
      : value;

  return (
    <div className="min-w-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-2.5">
      <div className="truncate font-sans text-xs font-medium text-[var(--text-muted)]">
        <LocalizedText text={label} />
      </div>
      <div
        className={cn(
          "mt-1 font-mono text-base sm:text-lg font-semibold leading-tight tabular-nums break-words text-[var(--text-primary)]",
          tone,
        )}
      >
        {formattedValue}
        {unit && (
          <span className="ml-1 text-xs font-normal text-[var(--text-muted)]">
            <LocalizedText text={unit} />
          </span>
        )}
      </div>
    </div>
  );
}

export const formatCoord = (v: number, axis: "lat" | "lon") => {
  const dir = axis === "lat" ? (v >= 0 ? "N" : "S") : v >= 0 ? "E" : "W";
  return `${Math.abs(v).toFixed(4)}°${dir}`;
};
