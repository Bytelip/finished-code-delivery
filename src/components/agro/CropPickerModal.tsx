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
        className="flex max-h-[85vh] w-[calc(100vw-2rem)] max-w-3xl flex-col overflow-hidden border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6 text-[var(--text-primary)] backdrop-blur-2xl"
      >
        <DialogHeader className="shrink-0 pr-10 text-left">
          <DialogTitle className="flex items-center gap-2 font-sans text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            <Sprout className="size-5 shrink-0 text-[var(--status-ok)]" />
            <span>Choose / Add Crop Account</span>
          </DialogTitle>
          <DialogDescription className="font-sans text-xs text-[var(--text-muted)]">
            Target: {telemetry.meta.regionLabel} · Active season: {detectedSeason.name} (
            {detectedSeason.monthRange})
            {detectedSeason.agroClimaticZone
              ? ` · Zone ${detectedSeason.agroClimaticZone.zoneNumber} (${detectedSeason.agroClimaticZone.name})`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {/* Search + Scope Row */}
        <div className="flex shrink-0 flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              autoFocus
              aria-label="Search crop suitability atlas"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search crop by name, local name, botanical name, or season…"
              className="h-10 w-full rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] pl-9 pr-10 font-sans text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear modal search"
                onClick={() => setQuery("")}
                className="btn-icon absolute right-0.5 top-1/2 -translate-y-1/2"
              >
                <X className="size-4 text-[var(--text-muted)]" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 font-sans text-xs">
            <button
              type="button"
              aria-pressed={scope === "india"}
              onClick={() => {
                setScope("india");
                setCategory("ALL");
              }}
              className={scope === "india" ? "btn-primary" : "btn-secondary"}
            >
              India Atlas ({indiaAtlasCount})
            </button>
            <button
              type="button"
              aria-pressed={scope === "all"}
              onClick={() => {
                setScope("all");
                setCategory("ALL");
              }}
              className={scope === "all" ? "btn-primary" : "btn-secondary"}
            >
              Global ({MY_CROP_CATALOG.length})
            </button>
          </div>
        </div>

        {/* Categories */}
        <div className="flex shrink-0 flex-wrap gap-1.5">
          {["ALL", ...categories].map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
              className={category === cat ? "btn-primary" : "btn-secondary"}
            >
              {cat === "ALL" ? `All (${crops.length})` : cat}
            </button>
          ))}
        </div>

        {/* Scrollable Crop Grid */}
        <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
          {rankedCrops.map(({ crop, alignment, suitability, matchBadge }) => (
            <button
              key={crop.id}
              type="button"
              data-testid={`modal-crop-option-${crop.id}`}
              onClick={() => {
                onSelectCrop(crop);
                onOpenChange(false);
              }}
              className="btn-card group flex flex-col items-stretch justify-start text-left h-auto min-h-[88px] w-full p-3 gap-1.5 whitespace-normal"
            >
              <div className="flex w-full items-start justify-between gap-2 leading-snug">
                <span className="min-w-0 flex-1 whitespace-normal font-sans text-sm font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                  {crop.name}
                </span>
                <span
                  className="inline-flex max-w-[48%] shrink-0 items-center gap-1 rounded-[var(--radius-full)] border px-2 py-0.5 font-sans text-xs font-medium leading-snug whitespace-normal"
                  style={{
                    borderColor: alignment.isInSeason
                      ? "color-mix(in oklab, var(--status-ok) 35%, transparent)"
                      : "color-mix(in oklab, var(--status-warn) 35%, transparent)",
                    backgroundColor: alignment.isInSeason
                      ? "color-mix(in oklab, var(--status-ok) 12%, var(--bg-surface))"
                      : "color-mix(in oklab, var(--status-warn) 12%, var(--bg-surface))",
                    color: alignment.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
                  }}
                >
                  {alignment.isInSeason && <CheckCircle2 className="size-3 shrink-0" />}
                  {matchBadge}
                </span>
              </div>

              <div className="w-full whitespace-normal font-sans text-xs leading-snug text-[var(--text-muted)]">
                {crop.localName ? `${crop.localName} · ` : ""}
                {crop.category}
              </div>

              <div className="mt-1.5 flex w-full flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2 font-mono text-xs leading-snug text-[var(--text-secondary)] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Gauge className="size-3 shrink-0 text-[var(--accent)]" />
                  Fit {suitability.score}/100
                </span>
                <span className="inline-flex items-center gap-1">
                  <Droplets className="size-3 shrink-0 text-[var(--accent)]" />
                  {crop.waterRequirementMm} mm
                </span>
                <span>{crop.durationDays} days</span>
              </div>
            </button>
          ))}
          {rankedCrops.length === 0 && (
            <div className="col-span-full py-10 text-center font-sans text-xs text-[var(--text-muted)]">
              No matching crops found for &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
