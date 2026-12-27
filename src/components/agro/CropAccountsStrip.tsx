import { ArrowRight, Calendar, MapPin, Sprout, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { computeDetailedAccountCycle, type CropAccount } from "@/services/cropAccountsService";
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
  className?: string;
}

export function CropAccountsStrip({
  accounts,
  detectedSeason,
  referenceDate,
  onOpenPicker,
  onOpenAccount,
  onDeleteAccount,
  className,
}: CropAccountsStripProps) {
  return (
    <div
      data-testid="crop-accounts-strip"
      className={cn(
        "flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-glass)] p-3 shadow-[var(--shadow-hud)] backdrop-blur-xl sm:flex-row sm:items-center",
        className,
      )}
    >
      {/* Primary CTA: + Choose / Add Crop */}
      <button
        type="button"
        data-testid="choose-add-crop-btn"
        onClick={onOpenPicker}
        className="btn-primary shrink-0 px-4 font-sans sm:text-sm"
      >
        <Sprout className="size-4 shrink-0" />
        <span>+ Choose / Add Crop</span>
      </button>

      {/* Horizontal Card Strip of Saved Active Crop Accounts */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar">
        {accounts.length === 0 ? (
          <div className="flex min-w-0 items-center gap-2 px-2 font-mono text-xs text-[var(--text-muted)]">
            <Sprout className="size-4 shrink-0 text-[var(--accent)]" />
            <span>
              No active crop accounts yet — click &ldquo;+ Choose / Add Crop&rdquo; to create your
              first field crop profile.
            </span>
          </div>
        ) : (
          accounts.map((acc) => {
            const crop = getCatalogCropById(acc.cropId);
            const cycle = computeDetailedAccountCycle(crop, acc.plantingDateTime, referenceDate);
            const alignment = evaluateCropSeasonAlignment(crop, detectedSeason);

            return (
              <div
                key={acc.id}
                data-testid={`crop-account-card-${acc.id}`}
                className="group flex shrink-0 items-stretch rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-all hover:border-[var(--accent)]"
              >
                <button
                  type="button"
                  onClick={() => onOpenAccount(acc.id)}
                  className="btn-ghost flex min-w-[13.5rem] max-w-[17rem] flex-col items-stretch justify-start gap-1 px-3 py-2 text-left font-normal"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-sans text-xs font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)]">
                      {acc.cropName}
                    </span>
                    <span
                      className="shrink-0 rounded-[var(--radius-full)] border px-1.5 py-0.5 font-mono text-xs font-semibold"
                      style={{
                        borderColor: alignment.isInSeason
                          ? "color-mix(in srgb, var(--status-ok) 45%, transparent)"
                          : "color-mix(in srgb, var(--status-warn) 45%, transparent)",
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

                  <div className="flex items-center justify-between gap-2 font-mono text-xs text-[var(--text-muted)]">
                    <span className="inline-flex min-w-0 items-center gap-1 truncate">
                      <MapPin className="size-2.5 shrink-0" />
                      <span className="truncate">{acc.regionLabel}</span>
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
                  className="btn-icon h-auto rounded-none rounded-r-[var(--radius-md)] border-y-0 border-r-0 border-l border-[var(--border-subtle)] bg-transparent text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
