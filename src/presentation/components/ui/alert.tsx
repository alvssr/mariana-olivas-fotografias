import type { HTMLAttributes } from "react";
import { cn } from "./cn";

export type AlertTone = "error" | "info";

const tones: Record<AlertTone, string> = {
  error: "border-error/30 bg-error/5 text-error",
  info: "border-border bg-soft-highlight text-on-soft-highlight",
};

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  tone?: AlertTone;
  title?: string;
}

export function Alert({
  tone = "error",
  title,
  className,
  children,
  ...props
}: AlertProps) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-2 rounded-sm border p-4 font-sans text-body-md",
        tones[tone],
        className,
      )}
      {...props}
    >
      {title ? <p className="font-title text-title-md">{title}</p> : null}
      {children}
    </div>
  );
}
