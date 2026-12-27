import { Sprout, Droplets, Gauge } from "lucide-react";
import { cn } from "@/lib/utils";
import { HudCard, Readout } from "@/components/agro/hud";
import type { CropRecommendation } from "@/types/agroSpace";
import { LocalizedText } from "@/components/i18n/LocalizedText";

export function CropEngineSlot({ crop }: { crop: CropRecommendation }) {
  const stressTone =
    crop.waterStressIndex > 0.5
      ? "text-[var(--status-danger)]"
      : crop.waterStressIndex > 0.2
        ? "text-[var(--status-warn)]"
        : "text-[var(--status-ok)]";

  const coverage = Math.min(
    100,
    Math.round((crop.seasonalAvailable / Math.max(1, crop.seasonalETc)) * 100),
  );

  return (
    <section id="crop-engine-slot" aria-label="Crop engine">
      <HudCard
        title="Crop & Biomass Engine"
        subtitle="NASA ETc · Water Balance · Yield Telemetry"
        icon={<Sprout />}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 sm:gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-lg sm:text-xl font-bold tracking-tight text-[var(--status-ok)] break-words">
              {crop.crop}
            </span>
            <span
              className="rounded-[var(--radius-full)] border px-2 py-0.5 font-mono text-xs font-semibold shrink-0"
              style={{
                borderColor: "color-mix(in srgb, var(--status-ok) 45%, transparent)",
                backgroundColor: "color-mix(in srgb, var(--status-ok) 12%, var(--bg-surface))",
                color: "var(--status-ok)",
              }}
            >
              <LocalizedText text="Recommended Sow" />
            </span>
          </div>
          <div className="max-w-full truncate rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-xs text-[var(--accent)]">
            <LocalizedText text="Window: Sow " />
            {crop.sowingWindow}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-4">
          <Readout
            label="Yield est."
            value={Number(crop.yieldTPerHa.toFixed(2))}
            unit="t/ha"
            tone="text-[var(--status-ok)]"
          />
          <Readout
            label="Water stress"
            value={crop.waterStressIndex.toFixed(2)}
            tone={stressTone}
          />
          <Readout
            label="Deficit"
            value={Math.round(crop.deficitMm)}
            unit="mm"
            tone={crop.deficitMm > 0 ? "text-[var(--status-warn)]" : "text-[var(--status-ok)]"}
          />
          <Readout
            label="Borewell yield"
            value={Math.round(crop.borewellYieldLph).toLocaleString("en-US")}
            unit="L/h"
            tone="text-[var(--accent)]"
          />
        </div>

        {/* Budget Coverage Meter */}
        <div className="mt-4 min-w-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 font-mono text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-[var(--text-muted)] min-w-0">
              <Droplets className="size-3 shrink-0 text-[var(--accent)]" />
              <LocalizedText text="Water Budget Coverage" />
            </span>
            <span className={cn("tabular-nums font-bold", stressTone)}>
              {Math.round(crop.seasonalAvailable)} / {Math.round(crop.seasonalETc)}
              <LocalizedText text=" mm · " />
              {coverage}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-[var(--radius-full)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
            <div
              className="h-full rounded-[var(--radius-full)] transition-all duration-500"
              style={{
                width: `${coverage}%`,
                backgroundColor:
                  coverage >= 100
                    ? "var(--status-ok)"
                    : coverage >= 60
                      ? "var(--accent)"
                      : "var(--status-warn)",
              }}
            />
          </div>
        </div>

        {/* Advisory Callout */}
        <div className="mt-3.5 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed text-[var(--text-primary)]">
          <Gauge className="mt-0.5 size-4 shrink-0 text-[var(--accent)]" />
          <p>{crop.advisory}</p>
        </div>
      </HudCard>
    </section>
  );
}
