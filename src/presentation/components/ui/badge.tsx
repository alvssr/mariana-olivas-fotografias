import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export type BadgeTone = "soft" | "primary" | "muted" | "error";

const tones: Record<BadgeTone, string> = {
  soft: "border-primary/20 bg-soft-highlight text-on-soft-highlight",
  primary: "border-primary bg-primary text-on-primary",
  muted: "border-border bg-surface-subtle text-on-surface-muted",
  error: "border-error/30 bg-error/10 text-error",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = "soft", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 font-sans text-label-sm uppercase tracking-widest",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
