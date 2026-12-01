import { useMemo, useState } from "react";
import { CheckCircle2, Droplets, Gauge, Search, Sprout, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { AgroTelemetry } from "@/types/agroSpace";
import {
  MY_CROP_CATALOG,
  evaluateCatalogCropSuitability,
  evaluateCropSeasonAlignment,
  filterCatalogCrops,
  getAtlasCategories,
  type CatalogCropEntry,
  type DetectedSeasonInfo,
} from "@/services/cropCareAndSeasonEngine";

interface CropPickerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  telemetry: AgroTelemetry;
  detectedSeason: DetectedSeasonInfo;
  onSelectCrop: (crop: CatalogCropEntry) => void;
}

export function CropPickerModal({
  open,
  onOpenChange,
  telemetry,
  detectedSeason,
  onSelectCrop,
}: CropPickerModalProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("ALL");
  const [scope, setScope] = useState<"india" | "all">("india");

  const categories = useMemo(() => getAtlasCategories(scope), [scope]);

  const indiaAtlasCount = useMemo(
    () =>
      MY_CROP_CATALOG.filter((c) => c.source === "india-atlas" || c.globalEntry?.commercialInIndia)
        .length,
    [],
  );

  const crops = useMemo(() => filterCatalogCrops(query, category, scope), [query, category, scope]);

  const rankedCrops = useMemo(() => {
    return crops.slice(0, 72).map((crop) => {
      const alignment = evaluateCropSeasonAlignment(crop, detectedSeason);
      const suitability = evaluateCatalogCropSuitability(crop, telemetry);
      const matchBadge = alignment.isInSeason
        ? crop.season === "Perennial" || crop.season === "Multi-season"
          ? "Year-Round Match"
          : `${detectedSeason.id} Match`
        : `${crop.season} Crop`;
      return { crop, alignment, suitability, matchBadge };
    });
  }, [crops, detectedSeason, telemetry]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="crop-picker-modal"
        className="max-w-3xl border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] backdrop-blur-2xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text-primary)]">
            <Sprout className="size-5 text-[var(--status-ok)]" />
            <span>Choose / Add Crop Account</span>
          </DialogTitle>
          <DialogDescription className="font-mono text-xs text-[var(--text-muted)]">
            Target: {telemetry.meta.regionLabel} · Active Season: {detectedSeason.name} (
            {detectedSeason.monthRange})
            {detectedSeason.agroClimaticZone
              ? ` · Zone ${detectedSeason.agroClimaticZone.zoneNumber} (${detectedSeason.agroClimaticZone.name})`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {/* Search + Scope Row */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              autoFocus
              aria-label="Search crop suitability atlas"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search crop by name, local name, botanical name, or season…"
              className="h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-9 pr-9 font-sans text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear modal search"
                onClick={() => setQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 font-mono text-xs">
            <button
              type="button"
              onClick={() => {
                setScope("india");
                setCategory("ALL");
              }}
              className={cn(
                "rounded-xl border px-3 py-2 transition-colors cursor-pointer",
                scope === "india"
                  ? "border-[var(--accent)] bg-[var(--accent-surface)] font-semibold text-[var(--accent)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]",
              )}
            >
              India Atlas ({indiaAtlasCount})
            </button>
            <button
              type="button"
              onClick={() => {
                setScope("all");
                setCategory("ALL");
              }}
              className={cn(
                "rounded-xl border px-3 py-2 transition-colors cursor-pointer",
                scope === "all"
                  ? "border-[var(--accent)] bg-[var(--accent-surface)] font-semibold text-[var(--accent)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]",
              )}
            >
              Global ({MY_CROP_CATALOG.length})
            </button>
          </div>
        </div>

        {/* Categories */}
        <div className="flex flex-wrap gap-1.5">
          {["ALL", ...categories].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "rounded-full border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer",
                category === cat
                  ? "border-[var(--accent)] bg-[var(--accent-surface)] font-semibold text-[var(--accent)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              {cat === "ALL" ? `All (${crops.length})` : cat}
            </button>
          ))}
        </div>

        {/* Scrollable Crop Grid */}
        <div className="grid max-h-[min(56dvh,420px)] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
          {rankedCrops.map(({ crop, alignment, suitability, matchBadge }) => (
            <button
              key={crop.id}
              type="button"
              data-testid={`modal-crop-option-${crop.id}`}
              onClick={() => {
                onSelectCrop(crop);
                onOpenChange(false);
              }}
              className="group flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-left transition-all hover:border-[var(--accent)] hover:bg-[var(--accent-surface)] cursor-pointer"
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-sans text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                    {crop.name}
                  </div>
                  <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                    {crop.localName ? `${crop.localName} · ` : ""}
                    {crop.category}
                  </div>
                </div>
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    borderColor: alignment.isInSeason
                      ? "color-mix(in srgb, var(--status-ok) 45%, transparent)"
                      : "color-mix(in srgb, var(--status-warn) 45%, transparent)",
                    backgroundColor: alignment.isInSeason
                      ? "color-mix(in srgb, var(--status-ok) 13%, var(--bg-surface))"
                      : "color-mix(in srgb, var(--status-warn) 13%, var(--bg-surface))",
                    color: alignment.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
                  }}
                >
                  {alignment.isInSeason && <CheckCircle2 className="size-2.5" />}
                  {matchBadge}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Gauge className="size-3 text-[var(--accent)]" />
                  Fit {suitability.score}/100
                </span>
                <span className="inline-flex items-center gap-1">
                  <Droplets className="size-3 text-[var(--accent)]" />
                  {crop.waterRequirementMm} mm
                </span>
                <span>{crop.durationDays}d</span>
              </div>
            </button>
          ))}
          {rankedCrops.length === 0 && (
            <div className="col-span-full py-10 text-center font-mono text-xs text-[var(--text-muted)]">
              No matching crops found for &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
