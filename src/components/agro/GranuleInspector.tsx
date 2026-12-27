import { Database, Radio } from "lucide-react";
import { cn } from "@/lib/utils";
import { HudCard } from "@/components/agro/hud";
import { MAP_LAYERS, type AgroTelemetry, type NasaGranule } from "@/types/agroSpace";
import { LocalizedText } from "@/components/i18n/LocalizedText";

const STATUS: Record<NasaGranule["status"], string> = {
  ingested:
    "border-emerald/50 bg-emerald/15 text-[var(--status-ok)]",
  processing: "border-amber/50 bg-amber/15 text-[var(--status-warn)]",
  stale: "border-crimson/50 bg-crimson/15 text-[var(--status-danger)]",
};

export function GranuleInspector({ telemetry }: { telemetry: AgroTelemetry }) {
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <HudCard
        title="NASA Earthdata Granule Catalog"
        subtitle="Active Satellite Telemetry Feeds"
        icon={<Database />}
        className="xl:col-span-2 border-cyan/40 shadow-[0_0_30px_rgba(0,0,0,0.6)]"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 pb-2 font-mono text-xs text-[var(--accent)] font-bold">
                <th className="py-2.5 pr-3 font-semibold">
                  <LocalizedText text="Granule ID / Orbit" />
                </th>
                <th className="py-2.5 pr-3 font-semibold">
                  <LocalizedText text="Product & Sensor" />
                </th>
                <th className="py-2.5 pr-3 font-semibold"><LocalizedText text="Res." /></th>
                <th className="py-2.5 pr-3 font-semibold"><LocalizedText text="Acquired" /></th>
                <th className="py-2.5 pr-3 text-right font-semibold">
                  <LocalizedText text="Latency" />
                </th>
                <th className="py-2.5 text-right font-semibold">
                  <LocalizedText text="Status" />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/30">
              {telemetry.granules.map((g) => (
                <tr key={g.id} className="transition-colors hover:bg-cyan/5 align-top">
                  <td className="max-w-[260px] break-all py-3 pr-3 font-mono text-xs font-bold text-[var(--accent)]">
                    {g.id}
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-semibold text-[var(--text-primary)]">{g.product}</div>
                    <div className="font-mono text-xs text-[var(--text-muted)]">{g.instrument}</div>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-3 font-mono text-xs text-[var(--text-primary)]">
                    {g.resolution}
                  </td>
                  <td className="py-3 pr-3 font-mono text-xs text-[var(--text-muted)]">
                    {g.acquired}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                    {g.latencyH} <LocalizedText text=" h" />
                  </td>
                  <td className="py-3 text-right">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-[var(--radius-full)] border px-2.5 py-0.5 font-mono text-xs font-semibold",
                        STATUS[g.status],
                      )}
                    >
                      <span className="size-1.5 rounded-[var(--radius-full)] bg-current animate-pulse" />
                      {g.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </HudCard>

      <HudCard
        title="Field Point Telemetry"
        subtitle={`TARGET LOCK: ${telemetry.input.lat.toFixed(4)}°, ${telemetry.input.lon.toFixed(4)}°`}
        className="border-cyan/40 shadow-[0_0_30px_rgba(0,0,0,0.6)]"
      >
        <dl className="divide-y divide-border/40">
          {MAP_LAYERS.map((l) => {
            const r = telemetry.layers[l];
            return (
              <div
                key={l}
                className="flex items-center justify-between py-2.5 transition-colors hover:bg-cyan/5 px-1 rounded-[var(--radius-sm)]"
              >
                <dt className="text-xs font-semibold text-[var(--text-muted)] flex items-center gap-1.5">
                  <span className="size-1.5 rounded-[var(--radius-full)] bg-cyan" />
                  {l}
                </dt>
                <dd className="shrink-0 font-mono text-xs font-bold tabular-nums text-[var(--text-primary)]">
                  <span className="text-[var(--accent)]">
                    {typeof r.value === "number" && Number.isFinite(r.value)
                      ? Number.isInteger(r.value)
                        ? r.value
                        : Number(r.value.toFixed(2))
                      : r.value}
                  </span>{" "}
                  <span className="text-[var(--text-muted)] font-normal">{r.unit}</span>
                </dd>
              </div>
            );
          })}
        </dl>
      </HudCard>
    </div>
  );
}
