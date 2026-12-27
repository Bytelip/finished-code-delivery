import { ArrowRight, Calendar, MapPin, Sprout, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  computeDetailedAccountCycle,
  resolveCleanRegionLabel,
  type CropAccount,
} from "@/services/cropAccountsService";
import {
  evaluateCropSeasonAlignment,
  getCatalogCropById,
  type DetectedSeasonInfo,
} from "@/services/cropCareAndSeasonEngine";

interface CropAccountsStripProps {
  accounts: CropAccount[];
  detectedSeason: DetectedSeasonInfo;
  referenceDate: Date;
  onOpenPicker: () => void;
  onOpenAccount: (accountId: string) => void;
  onDeleteAccount: (accountId: string) => void;
  compact?: boolean;
  className?: string;
}

export function CropAccountsStrip({
  accounts,
  detectedSeason,
  referenceDate,
  onOpenPicker,
  onOpenAccount,
  onDeleteAccount,
  compact = false,
  className,
}: CropAccountsStripProps) {
  return (
    <div
      data-testid="crop-accounts-strip"
      className={cn(
        compact
          ? "flex min-w-0 shrink-0 items-center gap-1.5"
          : "flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--surface-glass)] p-3 shadow-[var(--shadow-hud)] backdrop-blur-xl sm:flex-row sm:items-center",
        className,
      )}
    >
      {/* Primary CTA: + Choose / Add Crop */}
      <button
        type="button"
        data-testid="choose-add-crop-btn"
        onClick={onOpenPicker}
        className="btn-primary shrink-0 whitespace-nowrap"
      >
        <Sprout className="size-4 shrink-0" />
        <span>{compact ? "+ Crop Account" : "+ Choose / Add Crop"}</span>
      </button>

      {/* Horizontal Card Strip of Saved Active Crop Accounts */}
      <div
        className={cn(
          "flex min-w-0 items-center gap-1.5",
          compact ? "flex-nowrap" : "flex-1 gap-2.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar",
        )}
      >
        {accounts.length === 0 ? (
          !compact && (
            <div className="flex min-w-0 items-center gap-2 px-2 font-sans text-xs text-[var(--text-muted)]">
              <Sprout className="size-4 shrink-0 text-[var(--accent)]" />
              <span>
                No active crop accounts yet — click &ldquo;+ Choose / Add Crop&rdquo; to create your
                first field crop profile.
              </span>
            </div>
          )
        ) : (
          accounts.map((acc) => {
            const crop = getCatalogCropById(acc.cropId);
            const cycle = computeDetailedAccountCycle(crop, acc.plantingDateTime, referenceDate);
            const alignment = evaluateCropSeasonAlignment(crop, detectedSeason);

            if (compact) {
              return (
                <div
                  key={acc.id}
                  data-testid={`crop-account-card-${acc.id}`}
                  className="group flex shrink-0 items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-0.5 pl-1 transition-colors hover:border-[var(--accent)]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenAccount(acc.id)}
                    className="btn-ghost whitespace-nowrap"
                    title={`${acc.cropName} · ${resolveCleanRegionLabel(acc.regionLabel, acc.lat, acc.lon)} · ${acc.acres} Acres`}
                  >
                    <span className="font-sans text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                      {acc.cropName}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                      {cycle.dayNumber > 0 ? `D${cycle.dayNumber}` : "Pre"} · {acc.acres}ac
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${acc.cropName} account`}
                    title={`Remove ${acc.cropName} account`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteAccount(acc.id);
                    }}
                    className="btn-icon shrink-0"
                  >
                    <Trash2 className="size-3.5 text-[var(--text-muted)]" />
                  </button>
                </div>
              );
            }

            return (
              <div
                key={acc.id}
                data-testid={`crop-account-card-${acc.id}`}
                className="group flex shrink-0 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--surface-tile)] p-1.5 transition-all hover:border-[var(--accent)]"
              >
                <button
                  type="button"
                  onClick={() => onOpenAccount(acc.id)}
                  className="btn-card min-w-[13.5rem] max-w-[17rem] gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-sans text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                      {acc.cropName}
                    </span>
                    <span
                      className="shrink-0 rounded-[var(--radius-full)] border px-1.5 py-0.5 font-sans text-xs font-medium"
                      style={{
                        borderColor: alignment.isInSeason
                          ? "color-mix(in oklab, var(--status-ok) 35%, transparent)"
                          : "color-mix(in oklab, var(--status-warn) 35%, transparent)",
                        color: alignment.isInSeason ? "var(--status-ok)" : "var(--status-warn)",
                      }}
                    >
                      {alignment.shortBadge}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent)]">
                      <Calendar className="size-3 shrink-0" />
                      {cycle.dayNumber > 0 ? `Day ${cycle.dayNumber}` : `Pre-sow`} · {cycle.stage}
                    </span>
                    <span>·</span>
                    <span>{acc.acres} Acres</span>
                  </div>

                  <div className="flex items-center justify-between gap-2 font-sans text-xs text-[var(--text-muted)]">
                    <span className="inline-flex min-w-0 items-center gap-1 truncate">
                      <MapPin className="size-2.5 shrink-0" />
                      <span className="truncate">
                        {resolveCleanRegionLabel(acc.regionLabel, acc.lat, acc.lon)}
                      </span>
                    </span>
                    <ArrowRight className="size-3 shrink-0 text-[var(--accent)] opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </div>
                </button>

                <button
                  type="button"
                  aria-label={`Delete ${acc.cropName} account`}
                  title={`Remove ${acc.cropName} account`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteAccount(acc.id);
                  }}
                  className="btn-icon shrink-0"
                >
                  <Trash2 className="size-3.5 text-[var(--text-muted)]" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
