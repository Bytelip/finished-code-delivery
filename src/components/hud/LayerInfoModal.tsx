import React, { useState } from "react";
import { X, CheckCircle2, Sparkles, HelpCircle } from "lucide-react";
import {
  type ZoomEarthLayerId,
  type SubLayerId,
  ZOOM_EARTH_LAYERS_META,
} from "@/types/zoomEarthLayers";
import { cn } from "@/lib/utils";
import { LocalizedText, useLocalizedValue } from "@/components/i18n/LocalizedText";

interface LayerInfoModalProps {
  layerId: ZoomEarthLayerId | null;
  subLayerId?: SubLayerId;
  open: boolean;
  onClose: () => void;
  dontShowAgain?: boolean;
  onToggleDontShowAgain?: (val: boolean) => void;
}

export function LayerInfoModal({
  layerId,
  subLayerId,
  open,
  onClose,
  dontShowAgain = false,
  onToggleDontShowAgain,
}: LayerInfoModalProps) {
  const closeDialogTitle = useLocalizedValue("Close Dialog");
  if (!open || !layerId) return null;

  const meta = ZOOM_EARTH_LAYERS_META[layerId] || ZOOM_EARTH_LAYERS_META["satellite"]!;
  const activeSub = meta.subOptions?.find((s) => s.id === subLayerId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60 p-4 sm:p-6 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[85vh] w-full max-w-md flex-col overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center text-[var(--text-primary)] shadow-[var(--shadow-hud)] backdrop-blur-2xl animate-in zoom-in-95 duration-200 select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Icon Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label={closeDialogTitle}
          className="btn-icon absolute top-4 right-4"
          title={closeDialogTitle}
        >
          <X className="size-4 text-[var(--text-muted)]" />
        </button>

        {/* Large Decorative Icon / Emoji */}
        <div className="mx-auto size-16 rounded-[var(--radius-md)] bg-white/5 border border-white/10 flex items-center justify-center text-3xl shadow-[0_0_25px_rgba(255,255,255,0.06)] mb-3">
          {meta.emoji}
        </div>

        {/* Category Pill */}
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[var(--radius-full)] bg-[var(--accent-surface)] border border-[var(--accent)]/30 text-xs font-mono text-[var(--accent)] mb-2">
          <Sparkles className="size-2.5" />
          <LocalizedText
            text={
              meta.category === "atmospheric"
                ? "Forecast & atmospheric map"
                : meta.category === "live"
                  ? "Live geospatial observation"
                  : "NASA agro-climatic telemetry"
            }
          />
        </div>

        {/* Title */}
        <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] font-sans">
          <LocalizedText text={activeSub ? `${meta.name} • ${activeSub.label}` : meta.title} />
        </h2>

        {/* Scientific Description */}
        <p className="mt-3 text-sm text-[var(--text-secondary)] leading-relaxed font-sans px-2">
          <LocalizedText text={meta.description} />
        </p>

        {activeSub && (
          <div className="mt-2.5 px-3 py-1.5 rounded-[var(--radius-md)] bg-white/5 border border-white/10 text-xs text-[var(--accent)] font-mono inline-block">
            <LocalizedText text="Mode: " />
            <LocalizedText text={activeSub.description} />
          </div>
        )}

        {/* Model Resolution Badge */}
        <div className="mt-4 flex items-center justify-center gap-2 text-xs font-mono text-[var(--text-muted)]">
          <span className="size-1.5 rounded-[var(--radius-full)] bg-emerald-400 animate-pulse" />
          <span><LocalizedText text="Resolution: ICON 13 km • GFS 22 km • NASA GIBS" /></span>
        </div>

        {/* Primary "OK" Button */}
        <button
          type="button"
          onClick={onClose}
          className="btn-primary mt-5 w-full"
        >
          <LocalizedText text="OK" />
        </button>

        {/* Don't show again toggle */}
        {onToggleDontShowAgain && (
          <label className="mt-3.5 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => onToggleDontShowAgain(e.target.checked)}
              className="rounded-[var(--radius-sm)] border-white/20 bg-black/40 accent-[var(--accent)] size-3.5"
            />
            <span><LocalizedText text="Don't show automatically when switching layers" /></span>
          </label>
        )}
      </div>
    </div>
  );
}
