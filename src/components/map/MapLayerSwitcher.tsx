import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  Layers,
  Check,
  Mountain,
  Map as MapIcon,
  Moon,
  Satellite,
  Radio,
  CloudRain,
  Wind,
  Thermometer,
  Droplets,
  Gauge,
  X,
  Eye,
  Box,
  ChevronDown,
  ChevronUp,
  Info,
  Sparkles,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { LocalizedText, useLocalizedValue } from "@/components/i18n/LocalizedText";
import { ForecastAtmospherePanel } from "@/components/hud/ZoomEarthSidebar";

export type BasemapStyle =
  | "satellite"
  | "radar"
  | "precipitation"
  | "wind"
  | "temperature"
  | "humidity"
  | "pressure"
  | "terrain"
  | "default"
  | "dark";

export type SubOptionId =
  | "satellite_live"
  | "satellite_hd"
  | "wind_speed"
  | "wind_gusts"
  | "temp_actual"
  | "temp_feels"
  | "hum_relative"
  | "hum_dewpoint"
  | "hum_wetbulb";

export interface MapLayerSubOption {
  id: SubOptionId;
  label: string;
  description?: string;
}

export interface MapLayerOption {
  id: BasemapStyle;
  label: string;
  sublabel: string;
  tag: string;
  category: "live" | "atmospheric" | "terrain";
  icon: typeof Satellite;
  emoji: string;
  thumbnailBg: string;
  previewGradient: string;
  defaultSubOption?: SubOptionId;
  subOptions?: MapLayerSubOption[];
}

export const BASEMAP_OPTIONS: MapLayerOption[] = [
  // 1. LIVE MAPS
  {
    id: "satellite",
    label: "Satellite",
    sublabel: "High-Res Optical Earth",
    tag: "LIVE / HD",
    category: "live",
    icon: Satellite,
    emoji: "🛰️",
    thumbnailBg: "#0a192f",
    previewGradient: "radial-gradient(circle at center, #1e3a5f 0%, #0d1b2a 70%, #050b14 100%)",
    defaultSubOption: "satellite_live",
    subOptions: [
      {
        id: "satellite_live",
        label: "Live",
        description: "Real-time satellite imagery + cloud cover overlay",
      },
      {
        id: "satellite_hd",
        label: "HD",
        description: "Ultra-crisp Esri World Imagery + place labels",
      },
    ],
  },
  {
    id: "radar",
    label: "Radar",
    sublabel: "RainViewer & IMERG Reflectivity",
    tag: "RADAR",
    category: "live",
    icon: Radio,
    emoji: "📡",
    thumbnailBg: "#0c1f24",
    previewGradient: "radial-gradient(circle at center, #0284c7 0%, #0369a1 60%, #082f49 100%)",
  },

  // 2. ATMOSPHERIC & FORECAST BASEMAPS
  {
    id: "precipitation",
    label: "Precipitation",
    sublabel: "Rain & Cloud Intensity",
    tag: "RAIN RATE",
    category: "atmospheric",
    icon: CloudRain,
    emoji: "🌧️",
    thumbnailBg: "#052e16",
    previewGradient: "radial-gradient(circle at center, #16a34a 0%, #15803d 60%, #052e16 100%)",
  },
  {
    id: "wind",
    label: "Wind",
    sublabel: "Speed & Flow Streamlines",
    tag: "STREAMLINES",
    category: "atmospheric",
    icon: Wind,
    emoji: "💨",
    thumbnailBg: "#2e1065",
    previewGradient: "radial-gradient(circle at center, #7c3aed 0%, #5b21b6 60%, #2e1065 100%)",
    defaultSubOption: "wind_speed",
    subOptions: [
      { id: "wind_speed", label: "Wind Speed", description: "10m surface sustained wind speed" },
      { id: "wind_gusts", label: "Wind Gusts", description: "Peak instantaneous wind gusts" },
    ],
  },
  {
    id: "temperature",
    label: "Temperature",
    sublabel: "2m Air & Apparent Heat",
    tag: "THERMAL",
    category: "atmospheric",
    icon: Thermometer,
    emoji: "🌡️",
    thumbnailBg: "#451a03",
    previewGradient: "radial-gradient(circle at center, #ea580c 0%, #c2410c 60%, #451a03 100%)",
    defaultSubOption: "temp_actual",
    subOptions: [
      { id: "temp_actual", label: "Actual", description: "2m air temperature (°C)" },
      { id: "temp_feels", label: "Feels Like", description: "Apparent temperature / Heat Index" },
    ],
  },
  {
    id: "humidity",
    label: "Humidity",
    sublabel: "Relative, Dew & Wet-Bulb",
    tag: "MOISTURE",
    category: "atmospheric",
    icon: Droplets,
    emoji: "💧",
    thumbnailBg: "#083344",
    previewGradient: "radial-gradient(circle at center, #0284c7 0%, #0369a1 60%, #083344 100%)",
    defaultSubOption: "hum_relative",
    subOptions: [
      { id: "hum_relative", label: "Relative", description: "Relative humidity ratio (%)" },
      { id: "hum_dewpoint", label: "Dew Point", description: "Condensation temperature (°C)" },
      {
        id: "hum_wetbulb",
        label: "Wet-Bulb",
        description: "Thermodynamic heat-stress threshold (°C)",
      },
    ],
  },
  {
    id: "pressure",
    label: "Pressure",
    sublabel: "MSLP & Isobar Contours",
    tag: "ISOBARS",
    category: "atmospheric",
    icon: Gauge,
    emoji: "🧭",
    thumbnailBg: "#172554",
    previewGradient: "radial-gradient(circle at center, #2563eb 0%, #1d4ed8 60%, #172554 100%)",
  },

  // 3. TERRAIN & VECTOR
  {
    id: "terrain",
    label: "Terrain",
    sublabel: "Topographic & Relief",
    tag: "14% FACTOR",
    category: "terrain",
    icon: Mountain,
    emoji: "⛰️",
    thumbnailBg: "#1b281d",
    previewGradient: "radial-gradient(circle at center, #2d5a37 0%, #1a3320 60%, #0d1a10 100%)",
  },
  {
    id: "default",
    label: "Default (Map)",
    sublabel: "Street, Roads & Districts",
    tag: "STREETS",
    category: "terrain",
    icon: MapIcon,
    emoji: "🗺️",
    thumbnailBg: "#1f2937",
    previewGradient: "radial-gradient(circle at center, #374151 0%, #1f2937 60%, #111827 100%)",
  },
  {
    id: "dark",
    label: "Dark Telemetry",
    sublabel: "High-Contrast Obsidian",
    tag: "NASA CONTRAST",
    category: "terrain",
    icon: Moon,
    emoji: "🌑",
    thumbnailBg: "#05070c",
    previewGradient: "radial-gradient(circle at center, #111827 0%, #05070c 80%, #020306 100%)",
  },
];

export interface MapLayerSwitcherProps {
  currentStyle: BasemapStyle;
  onStyleChange: (style: BasemapStyle) => void;
  activeSubOption?: SubOptionId;
  onSubOptionChange?: (sub: SubOptionId) => void;
  onOpenInfoModal?: (style: BasemapStyle) => void;
  showLabels?: boolean;
  onToggleLabels?: (show: boolean) => void;
  enable3dTerrain?: boolean;
  onToggle3dTerrain?: (enable: boolean) => void;
  viewMode?: "3d" | "terrain" | "2d";
  coordinates?: { lat: number; lon: number };
  compact?: boolean;
  className?: string;
}

export function MapLayerSwitcher({
  currentStyle,
  onStyleChange,
  activeSubOption,
  onSubOptionChange,
  onOpenInfoModal,
  showLabels = true,
  onToggleLabels,
  enable3dTerrain = true,
  onToggle3dTerrain,
  viewMode = "3d",
  coordinates = { lat: 0, lon: 0 },
  compact = false,
  className,
}: MapLayerSwitcherProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [expandedOption, setExpandedOption] = useState<BasemapStyle | null>(currentStyle);
  const [menuPos, setMenuPos] = useState<{
    bottom: number;
    left: number;
    maxHeight: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const changeBasemapTitle = useLocalizedValue("Change Basemap & Terrain Layers");
  const closeMenuLabel = useLocalizedValue("Close basemap menu");
  const layerInfoLabel = useLocalizedValue("Layer info");

  // Compute portal anchor opening upward above the trigger so overflow-hidden parents never clip it.
  const updateMenuPosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn || typeof window === "undefined") return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 224; // w-56
    const bottom = Math.max(12, window.innerHeight - rect.top + 8);
    const left = Math.min(
      Math.max(12, rect.right - menuWidth),
      Math.max(12, window.innerWidth - menuWidth - 12),
    );
    const maxHeight = Math.max(180, Math.min(440, rect.top - 16));
    setMenuPos({ bottom, left, maxHeight });
  }, []);

  // Sync expanded section with active selection
  useEffect(() => {
    setExpandedOption(currentStyle);
  }, [currentStyle]);

  // Reposition on open/resize/scroll and close on outside click or Escape
  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();

    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      const inTrigger = containerRef.current?.contains(target) ?? false;
      const inMenu = menuRef.current?.contains(target) ?? false;
      if (!inTrigger && !inMenu) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [isOpen, updateMenuPosition]);

  const activeOption = BASEMAP_OPTIONS.find((o) => o.id === currentStyle) ?? BASEMAP_OPTIONS[0]!;

  const handleSelectOption = (opt: MapLayerOption) => {
    onStyleChange(opt.id);
    if (opt.subOptions && opt.subOptions.length > 0) {
      setExpandedOption((prev) => (prev === opt.id ? prev : opt.id));
      if (opt.defaultSubOption && onSubOptionChange) {
        onSubOptionChange(opt.defaultSubOption);
      }
    }
  };

  const liveMaps = BASEMAP_OPTIONS.filter((o) => o.category === "live");
  const terrainMaps = BASEMAP_OPTIONS.filter((o) => o.category === "terrain");

  return (
    <div
      ref={containerRef}
      className={cn("relative z-30 select-none pointer-events-auto", className)}
      data-hud-overlay="map-layer-switcher"
    >
      {/* ---------------- 1. COMPACT FLOATING LAYERS BUTTON (ZOOM EARTH / GOOGLE MAPS STYLE) ---------------- */}
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={() => setIsOpen((prev) => !prev)}
        className="btn-secondary"
        title={changeBasemapTitle}
        aria-label={changeBasemapTitle}
      >
        {compact ? (
          <>
            <Layers className="size-4 shrink-0 text-[var(--accent)]" />
            <span className="hidden max-w-24 truncate text-xs font-semibold text-[var(--text-primary)] sm:inline">
              {currentStyle === "satellite" ? "Satellite" : activeOption.label}
            </span>
            <ChevronDown
              className={cn(
                "size-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-200",
                isOpen && "rotate-180",
              )}
              aria-hidden="true"
            />
          </>
        ) : (
          <>
            <div className="relative flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--accent)]/40 bg-[var(--accent-surface)] text-[var(--accent)]">
              <Layers className="size-3.5" />
              <span className="absolute -top-1 -right-1 size-2 rounded-[var(--radius-full)] bg-cyan-400 animate-pulse" />
            </div>
            <div className="flex flex-col text-left">
              <span className="text-xs font-bold text-[var(--text-muted)]">
                <LocalizedText text="Basemap" />
              </span>
              <span className="text-xs font-bold text-[var(--text-primary)] truncate max-w-28 flex items-center gap-1">
                <span>{activeOption.emoji}</span>
                <span><LocalizedText text={activeOption.label} /></span>
              </span>
            </div>
          </>
        )}
      </button>

      {/* ---------------- 2. EXPANDABLE ZOOM EARTH DARK-GLASS MAPS MENU (PORTALED ABOVE MAP) ---------------- */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <motion.div
                ref={menuRef}
                role="dialog"
                aria-label="Basemap and weather layers"
                data-hud-overlay="map-layer-menu"
                initial={{ opacity: 0, y: 12, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.95 }}
                transition={{ type: "spring", bounce: 0.2, duration: 0.25 }}
                style={{
                  bottom: menuPos?.bottom ?? 72,
                  left: menuPos?.left ?? 16,
                  maxHeight: menuPos?.maxHeight ?? 440,
                }}
                className="fixed z-[1000] w-56 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-[var(--text-primary)] shadow-2xl backdrop-blur-2xl scrollbar-thin select-none"
              >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 mb-2 px-1">
              <div className="flex items-center gap-1.5">
                <Sparkles className="size-3 text-[var(--accent)]" />
                <span className="font-mono text-xs font-bold text-[var(--accent)]">
                  <LocalizedText text="Maps & weather" />
                </span>
              </div>
              <div className="flex items-center gap-1">
                <span className="rounded-[var(--radius-sm)] bg-[var(--accent-surface)] border border-[var(--accent)]/30 px-1.5 py-0.5 font-mono text-xs font-bold text-[var(--accent)]">
                  {viewMode === "terrain" ? "Field" : viewMode === "3d" ? "3D" : "2D"}
                </span>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="btn-icon"
                  aria-label={closeMenuLabel}
                >
                  <X className="size-3.5 text-[var(--text-muted)]" />
                </button>
              </div>
            </div>

            {/* SECTION 1: LIVE MAPS */}
            <div className="mb-2">
              <div className="px-1 text-xs font-mono text-[var(--text-muted)] mb-1 flex items-center justify-between">
                <span><LocalizedText text="Live maps" /></span>
                <span className="size-1.5 rounded-[var(--radius-full)] bg-cyan-400 animate-pulse" />
              </div>
              <div className="space-y-1">{liveMaps.map((opt) => renderOptionItem(opt))}</div>
            </div>

            {/* SECTION 2: ATMOSPHERIC & FORECAST BASEMAPS */}
            <div className="mb-2 pt-1 border-t border-[var(--border-subtle)]">
              <div className="px-1 text-xs font-mono text-[var(--text-muted)] mb-1">
                <LocalizedText text="Forecast & atmosphere" />
              </div>
              <ForecastAtmospherePanel
                coordinates={coordinates}
                activeLayer={currentStyle as import("@/types/zoomEarthLayers").ZoomEarthLayerId}
                onLayerChange={(layer) => onStyleChange(layer as BasemapStyle)}
              />
            </div>

            {/* SECTION 3: TERRAIN & VECTOR */}
            <div className="mb-2 pt-1 border-t border-[var(--border-subtle)]">
              <div className="px-1 text-xs font-mono text-[var(--text-muted)] mb-1">
                <LocalizedText text="Terrain & vector" />
              </div>
              <div className="space-y-1">{terrainMaps.map((opt) => renderOptionItem(opt))}</div>
            </div>

            {/* ---------------- 3. TOGGLE CHECKBOXES ---------------- */}
            <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col gap-1.5 font-mono text-xs px-1">
              {/* Show Labels Toggle */}
              <label className="flex items-center gap-2 cursor-pointer text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => onToggleLabels?.(e.target.checked)}
                  className="size-3.5 rounded-[var(--radius-sm)] border-white/20 bg-slate-900 accent-[var(--accent)] cursor-pointer"
                />
                <Eye className="size-3 text-[var(--accent)]" />
                <span><LocalizedText text="Place Labels & Borders" /></span>
              </label>

              {/* 3D Terrain Elevation Mesh Toggle */}
              <label className="flex items-center gap-2 cursor-pointer text-[var(--text-primary)] hover:text-[var(--status-ok)] transition-colors">
                <input
                  type="checkbox"
                  checked={enable3dTerrain}
                  onChange={(e) => onToggle3dTerrain?.(e.target.checked)}
                  className="size-3.5 rounded-[var(--radius-sm)] border-white/20 bg-slate-900 accent-[var(--status-ok)] cursor-pointer"
                />
                <Box className="size-3 text-[var(--status-ok)]" />
                <span><LocalizedText text="3D Field Terrain Mesh" /></span>
              </label>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body,
        )}
    </div>
  );

  function renderOptionItem(opt: MapLayerOption) {
    const isSelected = opt.id === currentStyle;
    const hasSub = !!(opt.subOptions && opt.subOptions.length > 0);
    const isExpanded = expandedOption === opt.id;

    return (
      <div key={opt.id} className="rounded-[var(--radius-md)] overflow-hidden">
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => handleSelectOption(opt)}
          className={
            isSelected
              ? "btn-primary w-full justify-between text-left"
              : "btn-secondary w-full justify-between text-left"
          }
        >
          <div className="flex items-center gap-2 truncate">
            <span className="text-sm shrink-0">{opt.emoji}</span>{" "}
            <span className="truncate">
              <LocalizedText text={opt.label} />
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenInfoModal && (
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenInfoModal(opt.id);
                }}
                className="p-0.5 rounded-[var(--radius-sm)] hover:bg-white/20 text-[var(--text-muted)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                title={layerInfoLabel}
              >
                <Info className="size-3" />
              </span>
            )}
            {hasSub ? (
              isExpanded ? (
                <ChevronUp className="size-3 text-[var(--text-muted)]" />
              ) : (
                <ChevronDown className="size-3 text-[var(--text-muted)]" />
              )
            ) : isSelected ? (
              <Check className="size-3 text-[var(--accent)] stroke-[3]" />
            ) : null}
          </div>
        </button>

        {/* Expandable Sub-Options */}
        {hasSub && isExpanded && (
          <div className="pl-6 pr-1 py-1 space-y-0.5 bg-black/25 rounded-[var(--radius-md)] my-0.5 border border-white/5">
            {opt.subOptions!.map((sub) => {
              const isSubSelected =
                isSelected &&
                (activeSubOption === sub.id ||
                  (!activeSubOption && opt.defaultSubOption === sub.id));

              return (
                <button
                  key={sub.id}
                  type="button"
                  aria-pressed={isSubSelected}
                  onClick={() => {
                    onStyleChange(opt.id);
                    onSubOptionChange?.(sub.id);
                  }}
                  className={
                    isSubSelected
                      ? "btn-primary w-full justify-start text-left"
                      : "btn-secondary w-full justify-start text-left"
                  }
                  title={sub.description}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {isSubSelected ? (
                      <Check className="size-2.5 text-[var(--accent)] stroke-[3]" />
                    ) : (
                      <span className="size-2.5 inline-block" />
                    )}
                    <span className="truncate">
                      <LocalizedText text={sub.label} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }
}
