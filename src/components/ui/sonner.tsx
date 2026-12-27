import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      position="top-right"
      offset={16}
      visibleToasts={1}
      closeButton
      duration={3000}
      toastOptions={{
        classNames: {
          toast:
            "group toast max-w-sm group-[.toaster]:bg-[var(--bg-surface)] group-[.toaster]:backdrop-blur-2xl group-[.toaster]:text-[var(--text-primary)] group-[.toaster]:border group-[.toaster]:border-[var(--border-subtle)] group-[.toaster]:rounded-[var(--radius-lg)] group-[.toaster]:shadow-[var(--shadow-hud)] font-mono text-xs",
          description: "group-[.toast]:text-[var(--text-secondary)] text-xs font-sans",
          actionButton:
            "group-[.toast]:bg-[var(--accent)] group-[.toast]:text-[var(--text-inverse)] font-semibold",
          cancelButton:
            "group-[.toast]:bg-[var(--secondary)] group-[.toast]:text-[var(--text-primary)]",
          closeButton:
            "group-[.toast]:bg-[var(--bg-glass)] group-[.toast]:text-[var(--text-primary)] group-[.toast]:border group-[.toast]:border-[var(--border-subtle)]",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
