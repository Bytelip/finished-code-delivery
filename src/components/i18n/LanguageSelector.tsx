import React, { useState, useRef, useEffect } from "react";
import { Globe, ChevronDown, Check } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { cn } from "@/lib/utils";
import { LocalizedText } from "@/components/i18n/LocalizedText";

export function LanguageSelector({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { language, setLanguage, languages, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentLang = languages.find((l) => l.code === language) || languages[0]!;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <div ref={containerRef} className={cn("relative shrink-0 select-none", className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="btn-secondary shrink-0"
        title={t("language", "Select Language")}
        aria-label={t("language", "Select Language")}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        {!compact && <Globe className="size-3.5 text-[var(--accent)] shrink-0 animate-pulse" />}
        <span className="font-semibold text-[var(--accent)]">
          {compact ? currentLang.code.toUpperCase() : currentLang.nativeName}
        </span>
        {!compact && (
          <ChevronDown
            className={cn(
              "size-3 text-[var(--accent)] transition-transform duration-200",
              open && "rotate-180",
            )}
          />
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 z-[200] w-52 max-h-80 overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] backdrop-blur-2xl p-1 shadow-[var(--shadow-hud)] divide-y divide-[var(--border-subtle)]">
          <div className="px-2.5 py-1.5 text-xs font-mono text-[var(--accent)] font-semibold flex items-center justify-between">
            <span><LocalizedText text="🌐 Select language" /></span>
            <span className="text-xs text-[var(--text-muted)]">
              <LocalizedText text="13 scripts" />
            </span>
          </div>
          <div className="py-1">
            {languages.map((l) => {
              const isSelected = l.code === language;
              return (
                <button
                  key={l.code}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => {
                    setLanguage(l.code);
                    setOpen(false);
                  }}
              className={
                isSelected
                  ? "btn-primary w-full justify-between"
                  : "btn-secondary w-full justify-between"
              }
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="text-sm">{l.flag}</span>
                    <span className="font-semibold text-[var(--text-primary)]">{l.nativeName}</span>
                    <span className="text-xs font-normal text-[var(--text-muted)] truncate">({l.name})</span>
                  </div>
                  {isSelected && <Check className="size-3.5 text-[var(--accent)] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
