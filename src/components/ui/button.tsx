import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "btn-primary",
        secondary: "btn-secondary",
        ghost: "btn-ghost",
        toggle: "btn-secondary rounded-[var(--radius-full)]",
        icon: "btn-icon",
        link: "btn-ghost underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-[36px] px-3.5 py-2",
        sm: "min-h-[36px] px-3 py-1.5 text-xs",
        lg: "min-h-[44px] px-6",
        icon: "size-9 min-h-[36px] min-w-[36px] p-0 rounded-[var(--radius-full)]",
        pill: "min-h-[36px] px-3 rounded-[var(--radius-full)]",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, asChild = false, title, "aria-label": ariaLabel, ...props },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        title={title}
        aria-label={ariaLabel}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
