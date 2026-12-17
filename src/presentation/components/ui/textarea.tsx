import type { TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export function Textarea({
  label,
  hint,
  error,
  id,
  className,
  ...props
}: TextareaProps) {
  const textareaId = id ?? props.name;
  const hintId = textareaId ? `${textareaId}-hint` : undefined;
  const errorId = textareaId ? `${textareaId}-error` : undefined;
  const describedBy =
    [error ? errorId : null, hint && !error ? hintId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label
          htmlFor={textareaId}
          className="font-sans text-label-md text-on-surface"
        >
          {label}
        </label>
      ) : null}
      <textarea
        id={textareaId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "min-h-[120px] w-full resize-y rounded-sm border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface transition-colors duration-200 placeholder:text-secondary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:cursor-not-allowed disabled:bg-surface-subtle",
          error ? "border-error" : "border-border",
          className,
        )}
        {...props}
      />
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
