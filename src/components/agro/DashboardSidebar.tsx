import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronsLeft,
  ChevronsRight,
  Droplets,
  CloudSun,
  LayoutDashboard,
  Leaf,
  MapPin,
  Satellite,
  TriangleAlert,
  Sprout,
  Pin,
  PinOff,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { FARM_PRESETS, type DashboardTab, type FarmPreset } from "@/types/agroSpace";
import { useLanguage } from "@/context/LanguageContext";
import { LocalizedText } from "@/components/i18n/LocalizedText";

export const TABS: { id: DashboardTab; label: string; icon: typeof Leaf }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "crop-atlas", label: "Crops", icon: Sprout },
  { id: "groundwater", label: "Soil", icon: Droplets },
  { id: "atmosphere", label: "Atmosphere", icon: CloudSun },
  { id: "hazards", label: "Hazards", icon: TriangleAlert },
];

export function DashboardSidebar({
  isMobile = false,
  collapsed,
  onToggle,
  isPinned = false,
  onTogglePin,
  tab,
  onTab,
  lat,
  lon,
  onPreset,
  activeHazards,
  operator,
  onOpenAuth,
}: {
  isMobile?: boolean;
  collapsed: boolean;
  onToggle: () => void;
  isPinned?: boolean;
  onTogglePin?: () => void;
  tab: DashboardTab;
  onTab: (t: DashboardTab) => void;
  lat: number;
  lon: number;
  onPreset: (p: FarmPreset) => void;
  activeHazards: number;
  operator?: { email: string; fullName?: string | undefined } | null;
  onOpenAuth?: () => void;
  onOpenSettings?: () => void;
}) {
  const { t } = useLanguage();

  const getTabLabel = (id: DashboardTab, fallback: string) => {
    switch (id) {
      case "overview":
        return t("tab_overview", fallback);
      case "crop-atlas":
        return t("tab_crop_atlas", fallback);
      case "plant-health":
        return t("tab_plant_health", fallback);
      case "groundwater":
        return t("tab_groundwater", fallback);
      case "atmosphere":
        return t("tab_atmosphere", fallback);
      case "hazards":
        return t("tab_hazards", fallback);
      case "granules":
        return t("tab_granules", fallback);
      default:
        return fallback;
    }
  };
  return (
    <motion.aside
      initial={false}
      animate={{
        width: isMobile ? "100%" : collapsed ? 56 : 240,
      }}
      transition={{
        type: "spring",
        stiffness: 340,
        damping: 30,
      }}
      className={cn(
        isMobile
          ? "fixed inset-x-0 bottom-0 top-auto z-50 flex h-16 w-full flex-row items-center rounded-t-[var(--radius-lg)] border-x-0 border-b-0"
          : "fixed left-3 top-16 bottom-4 z-30 flex shrink-0 flex-col rounded-[var(--radius-lg)]",
        "bg-[var(--bg-glass)] backdrop-blur-2xl border border-[var(--border-subtle)]",
        "shadow-[var(--shadow-hud)]",
        "overflow-hidden select-none",
      )}
    >
      {/* Station Brand Header & Pin Control */}
      <div
        className={cn(
          "relative flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-2.5 overflow-hidden shrink-0",
          isMobile && "hidden",
        )}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--accent-surface)] via-transparent to-transparent pointer-events-none" />

        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onToggle}
            className="btn-icon relative border-[var(--accent)]/50 bg-[var(--accent-surface)] text-[var(--accent)]"
            title={collapsed ? "Expand Orbital Dock (Tab / H)" : "Collapse Orbital Dock (Tab / H)"}
            aria-expanded={!collapsed}
            aria-controls="dashboard-sections-nav"
            aria-label={
              collapsed ? "Expand dashboard section labels" : "Collapse dashboard section labels"
            }
          >
            <Satellite className="size-4.5 animate-pulse" />
            <span className="absolute -top-0.5 -right-0.5 size-2 rounded-[var(--radius-full)] bg-emerald-400 shadow-[0_0_8px_#10b981]" />
          </button>

          <AnimatePresence>
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.15 }}
                className="min-w-0"
              >
                <div className="flex items-center gap-1.5">
                  <span className="truncate font-sans text-xs font-bold tracking-tight text-[var(--text-primary)]">
                    <LocalizedText text="AgroSpace" />
                  </span>
                  <span className="rounded-[var(--radius-sm)] bg-[var(--accent-surface)] px-1 py-0.5 font-mono text-xs font-semibold text-[var(--accent)] border border-[var(--accent)]/30">
                    <LocalizedText text="v2.4" />
                  </span>
                </div>
                <div className="mt-0.5 truncate font-mono text-xs text-[var(--accent)]">
                  <LocalizedText text="Spatial Observatory" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Pin Actuator (When expanded) */}
        {!collapsed && onTogglePin && (
          <button
            type="button"
            onClick={onTogglePin}
            aria-pressed={isPinned}
            aria-label={
              isPinned
                ? "Unpin sidebar (auto-collapse on map drag)"
                : "Pin sidebar open"
            }
            className="btn-icon"
            title={
              isPinned
                ? "Pinned: Will not auto-collapse on map drag"
                : "Unpinned: Auto-collapses on map rotation"
            }
          >
            {isPinned ? <Pin className="size-3.5 fill-current" /> : <PinOff className="size-3.5" />}
          </button>
        )}
      </div>

      {/* Navigation Modules */}
      <nav
        id="dashboard-sections-nav"
        className={cn(
          "flex gap-2.5 p-2.5 overflow-y-auto no-scrollbar shrink-0",
          isMobile
            ? "h-full w-full flex-row items-stretch justify-around gap-1 overflow-hidden px-2 py-1.5"
            : "flex-col",
        )}
        aria-label="Dashboard sections"
      >
        {!collapsed && !isMobile && (
          <div className="flex items-center justify-between px-2 pb-1 pt-1">
            <span className="font-mono text-xs font-semibold text-[var(--text-muted)]">
              {t("orbital_modules", "Orbital modules")}
            </span>
            <span className="font-mono text-xs text-[var(--accent)]">
              <LocalizedText text="[Online]" />
            </span>
          </div>
        )}

        {TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          const displayLabel = getTabLabel(id, label);
          return (
            <div key={id} className={cn("relative group", isMobile && "flex min-w-0 flex-1")}>
              <button
                type="button"
                onClick={() => onTab(id)}
                title={collapsed || isMobile ? displayLabel : undefined}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "btn-ghost relative w-full justify-start text-left",
                  isMobile && "h-full flex-col justify-center gap-1 px-1 py-1 text-center",
                  !isMobile && collapsed && "justify-center px-0",
                )}
              >
                {active && (
                  <span className="absolute inset-y-1.5 left-0 w-1 rounded-r-[var(--radius-full)] bg-[var(--accent)]" />
                )}
                <Icon
                  className={cn(
                    isMobile
                      ? "size-4 shrink-0"
                      : "size-4 shrink-0 transition-transform duration-200 group-hover:scale-110",
                    active ? "text-[var(--accent)]" : "text-[var(--text-muted)]",
                  )}
                />

                {isMobile ? (
                  <span className="max-w-full truncate text-xs leading-none">
                    <LocalizedText text={label} />
                  </span>
                ) : (
                  !collapsed && <span className="truncate">{displayLabel}</span>
                )}

                {id === "hazards" && activeHazards > 0 && isMobile && (
                  <span
                    className="absolute right-[calc(50%-1.1rem)] top-1 size-2 rounded-[var(--radius-full)] bg-crimson shadow-[0_0_8px_#ff2e56]"
                    aria-label={`${activeHazards} active hazards`}
                  />
                )}
                {id === "hazards" && activeHazards > 0 && !isMobile && (
                  <span
                    className={cn(
                      "grid min-w-4.5 place-items-center rounded-[var(--radius-full)] bg-crimson/25 border border-crimson/60 px-1 py-0.5 font-mono text-xs font-bold text-[var(--status-danger)] animate-pulse",
                      collapsed ? "absolute right-1 top-1" : "ml-auto",
                    )}
                  >
                    {activeHazards}
                  </span>
                )}
              </button>

              {/* Collapsed Instant Tooltip */}
              {collapsed && !isMobile && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3.5 z-50 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-mono text-[var(--accent)] shadow-[var(--shadow-hud)] backdrop-blur-xl whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  {displayLabel}
                  {id === "hazards" && activeHazards > 0 && ` (${activeHazards} active)`}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Preset Target Waypoints */}
      <div
        className={cn(
          "flex flex-col gap-1 border-t border-[var(--border-subtle)] p-2 flex-1 overflow-y-auto no-scrollbar",
          isMobile && "hidden",
        )}
      >
        {!collapsed && (
          <div className="flex items-center justify-between px-2 pb-1 pt-1 shrink-0">
            <span className="font-mono text-xs font-semibold text-[var(--text-muted)]">
              {t("target_waypoints", "Target waypoints")}
            </span>
            <span className="font-mono text-xs text-[var(--status-ok)]">
              <LocalizedText text="Radar lock" />
            </span>
          </div>
        )}

        {FARM_PRESETS.map((p) => {
          const active = Math.abs(p.lat - lat) < 0.005 && Math.abs(p.lon - lon) < 0.005;
          return (
            <div key={p.id} className="relative group">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onPreset(p)}
                title={
                  collapsed ? `${p.name} [${p.lat.toFixed(2)}, ${p.lon.toFixed(2)}]` : undefined
                }
                className={cn(
                  "btn-ghost w-full justify-start px-2 py-1.5 text-left",
                  collapsed && "justify-center px-0",
                )}
              >
                <div
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] border transition-colors",
                    active
                      ? "border-[var(--status-ok)]/60 bg-[var(--status-ok)]/20 text-[var(--status-ok)]"
                      : "border-border/40 bg-background/40 text-[var(--text-muted)] group-hover:text-[var(--accent)] group-hover:border-[var(--accent)]/50",
                  )}
                >
                  <MapPin className="size-3" />
                </div>

                {!collapsed && (
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">
                      {p.name}
                    </span>
                    <span className="block font-mono text-xs font-normal text-[var(--text-muted)]">
                      [{p.lat.toFixed(2)}°, {p.lon.toFixed(2)}°]
                    </span>
                  </span>
                )}

                {active && !collapsed && (
                  <span className="ml-auto size-1.5 rounded-[var(--radius-full)] bg-emerald-400 animate-ping-slow shrink-0" />
                )}
              </button>

              {/* Collapsed Instant Tooltip */}
              {collapsed && (
                <div className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-3.5 z-50 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--status-ok)]/40 px-2.5 py-1 text-xs font-mono text-[var(--status-ok)] shadow-[var(--shadow-hud)] backdrop-blur-xl whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                  {p.name} [{p.lat.toFixed(2)}°, {p.lon.toFixed(2)}°]
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Collapse Actuator Button */}
      <button
        type="button"
        onClick={onToggle}
        className={cn(
          "btn-ghost mt-auto w-full justify-between rounded-none border-t border-[var(--border-subtle)] px-3 font-mono shrink-0",
          isMobile && "hidden",
        )}
        aria-label={
          collapsed ? t("expand_dock", "Expand sidebar") : t("collapse_dock", "Collapse sidebar")
        }
        aria-expanded={!collapsed}
        aria-controls="dashboard-sections-nav"
      >
        <div className="flex items-center gap-2">
          {collapsed ? (
            <ChevronsRight className="size-4 text-[var(--accent)]" />
          ) : (
            <ChevronsLeft className="size-4 text-[var(--accent)]" />
          )}
          {!collapsed && (
            <span className="text-xs">{t("collapse_dock", "Collapse Dock")}</span>
          )}
        </div>
        {!collapsed && (
          <span className="text-xs text-[var(--text-muted)]">
            <LocalizedText text="[Tab / H]" />
          </span>
        )}
      </button>
    </motion.aside>
  );
}
