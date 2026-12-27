import React from "react";
import { Check, ChevronDown, Palette, RotateCcw, SlidersHorizontal, Sparkles } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { PRESET_MODE_PALETTES } from "@/lib/themeUtils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LocalizedText } from "@/components/i18n/LocalizedText";

interface ThemeSwitcherProps {
  className?: string;
  variant?: "navbar" | "compact" | "full";
}

/**
 * Dual-tone circular swatch indicator showing canvas & accent colors
 */
export function ThemeSwatch({
  primary,
  secondary,
  size = 14,
  className,
}: {
  primary: string;
  secondary: string;
  size?: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden rounded-full border border-black/15 dark:border-white/25 shadow-sm",
        className,
      )}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, ${secondary} 50%, ${primary} 50%)`,
      }}
      aria-hidden="true"
    />
  );
}

export function ThemeSwitcher({ className, variant = "navbar" }: ThemeSwitcherProps) {
  const {
    theme,
    setTheme,
    currentConfig,
    availableThemes,
    mode,
    savedCustomThemes,
    activeCustomThemeId,
    applySavedCustomTheme,
    setIsStudioOpen,
    hasCustomOverrides,
  } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          size="pill"
          className={cn(
            variant === "compact" ? "px-2.5 gap-1.5" : "px-3 gap-1.5 font-mono",
            "select-none",
            className,
          )}
          title={`Active Theme: ${currentConfig.name} (${mode === "dark" ? "Dark" : "Light"})`}
          aria-label={`Select theme palette (Active: ${currentConfig.name})`}
        >
          <ThemeSwatch
            primary={currentConfig.swatch.primary}
            secondary={currentConfig.swatch.secondary}
            size={13}
          />
          {variant !== "compact" && (
            <span className="hidden md:inline font-sans font-medium text-xs">
              {currentConfig.name}
            </span>
          )}
          <ChevronDown className="size-3 opacity-70" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-72 p-2 bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-2xl rounded-[var(--radius-lg)] z-[250] text-[var(--text-primary)]"
      >
        <DropdownMenuLabel className="px-2 py-1.5 text-xs font-mono text-[var(--text-muted)] flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Palette className="size-3.5 text-[var(--accent)]" />
            <LocalizedText text="Theme presets" />
          </span>
          <span className="rounded-[var(--radius-sm)] px-1.5 py-0.5 text-xs font-semibold bg-[var(--accent-surface)] text-[var(--accent)]">
            {mode === "dark" ? "Dark" : "Light"}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="bg-[var(--border-subtle)] my-1" />

        <div className="space-y-1">
          {availableThemes.map((item) => {
            const isSelected = item.id === theme;
            return (
              <DropdownMenuItem
                key={item.id}
                onClick={() => setTheme(item.id)}
                className={cn(
                  "flex items-center justify-between px-2.5 py-2 rounded-[var(--radius-md)] cursor-pointer transition-colors text-xs",
                  isSelected
                    ? "bg-[var(--accent-surface)] text-[var(--text-primary)] font-semibold border border-[var(--accent)]/45"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 border border-transparent",
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ThemeSwatch
                    primary={item.swatch.primary}
                    secondary={item.swatch.secondary}
                    size={18}
                  />
                  <div className="flex flex-col min-w-0">
                    <span className="truncate text-xs text-[var(--text-primary)] font-semibold">
                      {item.name}
                    </span>
                    <span className="text-xs text-[var(--text-muted)] truncate">
                      {item.badge}
                    </span>
                  </div>
                </div>

                {isSelected && <Check className="size-4 text-[var(--accent)] shrink-0" />}
              </DropdownMenuItem>
            );
          })}
        </div>

        {savedCustomThemes.length > 0 && (
          <>
            <DropdownMenuSeparator className="bg-[var(--border-subtle)] my-1.5" />
            <div className="px-2 py-1 text-xs font-mono text-[var(--text-muted)]">
              Saved custom themes
            </div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {savedCustomThemes.map((saved) => {
                const active = saved.id === activeCustomThemeId;
                const p = saved.config.accent ?? PRESET_MODE_PALETTES[saved.baseTheme][mode].accent;
                const s = saved.config.canvas ?? PRESET_MODE_PALETTES[saved.baseTheme][mode].canvas;
                return (
                  <DropdownMenuItem
                    key={saved.id}
                    onClick={() => applySavedCustomTheme(saved.id)}
                    className={cn(
                      "flex items-center justify-between px-2.5 py-1.5 rounded-[var(--radius-md)] cursor-pointer text-xs",
                      active
                        ? "bg-[var(--accent-surface)] text-[var(--text-primary)] font-semibold border border-[var(--accent)]/45"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 border border-transparent",
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ThemeSwatch primary={p} secondary={s} size={15} />
                      <span className="truncate">{saved.name}</span>
                    </div>
                    {active && <Check className="size-3.5 text-[var(--accent)] shrink-0" />}
                  </DropdownMenuItem>
                );
              })}
            </div>
          </>
        )}

        <DropdownMenuSeparator className="bg-[var(--border-subtle)] my-1.5" />
        <DropdownMenuItem
          onClick={() => setIsStudioOpen(true)}
          className="flex items-center justify-between px-2.5 py-2 rounded-[var(--radius-md)] cursor-pointer text-xs font-semibold bg-[var(--accent-surface)] text-[var(--accent)] hover:brightness-110"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="size-3.5" />
            <LocalizedText text="Customize Theme…" />
          </span>
          {hasCustomOverrides && <Sparkles className="size-3.5" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Full 4-theme card selector for Settings -> Appearance
 */
export function ThemeSettingsCard() {
  const {
    theme,
    setTheme,
    availableThemes,
    mode,
    setIsStudioOpen,
    hasCustomOverrides,
    resetCustomConfig,
    savedCustomThemes,
    activeCustomThemeId,
    applySavedCustomTheme,
  } = useTheme();

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2">
          <Palette className="size-3.5 text-[var(--accent)]" />
          <LocalizedText text="Interface Appearance & Theme" />
        </span>
        <span className="text-xs font-mono text-[var(--text-muted)]">
          4 Themes · {mode === "dark" ? "Dark" : "Light"} Mode
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {availableThemes.map((item) => {
          const isSelected = item.id === theme;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTheme(item.id)}
              aria-pressed={isSelected}
              className="btn-secondary flex-col items-start gap-2 p-3 text-left font-normal"
            >
              <div className="flex items-center justify-between w-full gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ThemeSwatch
                    primary={item.swatch.primary}
                    secondary={item.swatch.secondary}
                    size={18}
                  />
                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {item.name}
                  </span>
                </div>
                {isSelected && (
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-[var(--radius-full)] bg-[var(--accent)] text-[var(--text-inverse)]">
                    <Check className="size-2.5 stroke-[3]" />
                  </span>
                )}
              </div>

              <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                {item.description}
              </p>

              <div className="mt-auto pt-1 flex items-center justify-between w-full text-xs font-mono text-[var(--text-muted)]">
                <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-black/5 dark:bg-white/5 border border-[var(--border-subtle)] text-[var(--text-primary)]">
                  {item.badge}
                </span>
                <span>{mode === "dark" ? "Dark" : "Light"}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Theme Studio & Saved Themes Actions */}
      <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-black/5 dark:bg-white/[0.03] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <SlidersHorizontal className="size-3.5 text-[var(--accent)]" />
              <LocalizedText text="Custom Theme Studio" />
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              <LocalizedText text="Customize colors, glass blur, corner roundness & WCAG contrast." />
            </div>
          </div>
          <div className="flex items-center gap-2">
            {hasCustomOverrides && (
              <button
                type="button"
                onClick={resetCustomConfig}
                className="btn-secondary font-mono"
              >
                <RotateCcw className="size-3" /> Reset
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsStudioOpen(true)}
              className="btn-primary font-mono"
            >
              <Palette className="size-3.5" />
              <LocalizedText text="Customize Theme…" />
            </button>
          </div>
        </div>

        {savedCustomThemes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
            {savedCustomThemes.map((saved) => {
              const active = saved.id === activeCustomThemeId;
              const p = saved.config.accent ?? PRESET_MODE_PALETTES[saved.baseTheme][mode].accent;
              const s = saved.config.canvas ?? PRESET_MODE_PALETTES[saved.baseTheme][mode].canvas;
              return (
                <button
                  key={saved.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applySavedCustomTheme(saved.id)}
                  className="btn-secondary rounded-[var(--radius-full)]"
                >
                  <ThemeSwatch primary={p} secondary={s} size={12} />
                  <span>{saved.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
