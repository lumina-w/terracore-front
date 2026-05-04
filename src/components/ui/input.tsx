import React from "react";
import { cn } from "@/lib/utils";

export type InputProps = {
  size?: "sm" | "md";
  invalid?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  prefix?: string;
  suffix?: string;
} & React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  function Input(
    {
      size = "md",
      invalid,
      iconLeft,
      iconRight,
      prefix,
      suffix,
      className,
      ...props
    },
    ref,
  ) {
    const hasLeft = Boolean(iconLeft ?? prefix);
    const hasRight = Boolean(iconRight ?? suffix);

    return (
      <div
        className={cn(
          "group relative flex items-center",
          "transition-transform duration-[120ms] ease-[cubic-bezier(0.2,0,0.1,1)]",
          "hover:scale-[1.012]",
        )}
      >
        {hasLeft && (
          <span className="absolute left-3 flex items-center text-muted-foreground pointer-events-none">
            {prefix ? <span className="text-sm">{prefix}</span> : iconLeft}
          </span>
        )}
        <input
          ref={ref}
          className={cn(
            "w-full rounded-lg border border-border bg-white text-sm text-foreground",
            "placeholder:text-muted-foreground",
            "transition-[border-color,box-shadow] duration-[120ms]",
            "group-hover:border-primary",
            "focus:outline-none focus:border-primary focus:ring-[3px] focus:ring-ring",
            "disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed",
            "read-only:bg-muted",
            size === "sm" ? "h-7 py-1" : "h-9 py-2",
            hasLeft ? "pl-9" : "pl-3",
            hasRight ? "pr-9" : "pr-3",
            invalid &&
              "border-destructive group-hover:border-destructive focus:ring-[rgba(244,67,54,0.2)]",
            className,
          )}
          aria-invalid={invalid || undefined}
          {...props}
        />
        {hasRight && (
          <span
            className={cn(
              "absolute right-3 flex items-center text-muted-foreground",
              suffix && "pointer-events-none",
            )}
          >
            {suffix ? <span className="text-sm">{suffix}</span> : iconRight}
          </span>
        )}
      </div>
    );
  },
);
