import React, { useRef } from "react";
import { flushSync } from "react-dom";
import { motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { cn } from "@/lib/utils";

export interface AnimatedThemeSwitchProps {
  className?: string;
}

interface ViewTransitionLike {
  ready: Promise<void>;
  finished?: Promise<void>;
  skipTransition?: () => void;
}

export const AnimatedThemeSwitch: React.FC<AnimatedThemeSwitchProps> = ({ className }) => {
  const { mode, toggleMode } = useTheme();
  const isDark = mode === "dark";
  const buttonRef = useRef<HTMLButtonElement>(null);
  const activeTransitionRef = useRef<ViewTransitionLike | null>(null);

  const handleToggle = () => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const docWithTransition =
      typeof document !== "undefined"
        ? (document as Document & {
            startViewTransition?: (cb: () => void) => ViewTransitionLike;
          })
        : null;

    if (!docWithTransition?.startViewTransition || prefersReducedMotion || !buttonRef.current) {
      toggleMode();
      return;
    }

    // Cancel any overlapping ripple cleanly so rapid double-clicks never throw or flicker
    if (activeTransitionRef.current) {
      try {
        activeTransitionRef.current.skipTransition?.();
      } catch {
        // ignore if already finished
      }
      activeTransitionRef.current = null;
    }

    const rect = buttonRef.current.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const root = document.documentElement;
    // Pause CSS transitions during snapshot capture so ::view-transition-new(root) captures final theme colors immediately
    root.classList.add("theme-transitioning");
    let fallbackTimer: number | undefined;

    try {
      const transition = docWithTransition.startViewTransition(() => {
        flushSync(() => {
          toggleMode();
        });
      });
      activeTransitionRef.current = transition;

      if (typeof window !== "undefined") {
        fallbackTimer = window.setTimeout(() => {
          root.classList.remove("theme-transitioning");
          if (activeTransitionRef.current === transition) {
            activeTransitionRef.current = null;
          }
        }, 650);
      }

      const cleanup = () => {
        if (fallbackTimer !== undefined && typeof window !== "undefined") {
          window.clearTimeout(fallbackTimer);
        }
        root.classList.remove("theme-transitioning");
        if (activeTransitionRef.current === transition) {
          activeTransitionRef.current = null;
        }
      };

      void transition.ready
        .then(() => {
          if (typeof document.documentElement.animate === "function") {
            const anim = document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${maxRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 500,
                easing: "ease-in-out",
                pseudoElement: "::view-transition-new(root)",
              },
            );
            if (
              !transition.finished &&
              anim &&
              typeof (anim as Animation).finished?.then === "function"
            ) {
              void (anim as Animation).finished.then(cleanup, cleanup);
            } else if (!transition.finished) {
              cleanup();
            }
          } else if (!transition.finished) {
            cleanup();
          }
        })
        .catch(cleanup);

      if (transition.finished && typeof transition.finished.then === "function") {
        void transition.finished.then(cleanup, cleanup);
      }
    } catch {
      root.classList.remove("theme-transitioning");
      if (fallbackTimer !== undefined && typeof window !== "undefined") {
        window.clearTimeout(fallbackTimer);
      }
      toggleMode();
    }
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to Light mode" : "Switch to Dark mode"}
      onClick={handleToggle}
      className={cn("btn-icon relative shrink-0 overflow-hidden", className)}
    >
      {/* Keep the compact shared icon-button shell and animate its Sun/Moon glyph. */}
      <motion.span
        layout
        initial={false}
        animate={{ rotate: isDark ? 0 : 180, scale: isDark ? 1 : 0.92 }}
        transition={{ type: "spring", stiffness: 520, damping: 32 }}
        className={cn("relative z-10 inline-flex items-center justify-center", isDark ? "text-[var(--accent)]" : "text-[var(--status-warn)]")}
      >
        {isDark ? (
          <Moon className="size-3.5 fill-indigo-200/20" />
        ) : (
          <Sun className="size-3.5 fill-amber-400/25" />
        )}
      </motion.span>
    </button>
  );
};
