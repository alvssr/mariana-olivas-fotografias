import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  leadingIcon?: ReactNode;
  trailingSlot?: ReactNode;
}

export function Input({
  label,
  hint,
  error,
  leadingIcon,
  trailingSlot,
  id,
  className,
  ...props
}: InputProps) {
  const inputId = id ?? props.name;
  const hintId = inputId ? `${inputId}-hint` : undefined;
  const errorId = inputId ? `${inputId}-error` : undefined;
  const describedBy =
    [error ? errorId : null, hint && !error ? hintId : null]
      .filter(Boolean)
      .join(" ") || undefined;
  const control = (
    <input
      id={inputId}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      className={cn(
        "w-full rounded-sm border bg-surface py-2.5 font-sans text-body-md text-on-surface transition-colors duration-200 placeholder:text-secondary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:cursor-not-allowed disabled:bg-surface-subtle",
        leadingIcon ? "pl-10" : "pl-3.5",
        trailingSlot ? "pr-12" : "pr-3.5",
        error ? "border-error" : "border-border",
        className,
      )}
      {...props}
    />
  );

  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label
          htmlFor={inputId}
          className="font-sans text-label-md text-on-surface"
        >
          {label}
        </label>
      ) : null}
      {leadingIcon || trailingSlot ? (
        <div className="relative">
          {leadingIcon ? (
            <span className="pointer-events-none absolute left-3.5 top-1/2 flex -translate-y-1/2 text-on-surface-muted">
              {leadingIcon}
            </span>
          ) : null}
          {control}
          {trailingSlot ? (
            <span className="absolute right-1.5 top-1/2 -translate-y-1/2">
              {trailingSlot}
            </span>
          ) : null}
        </div>
      ) : (
        control
      )}
      {hint && !error ? (
        <p id={hintId} className="font-sans text-body-sm text-on-surface-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="font-sans text-body-sm text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
