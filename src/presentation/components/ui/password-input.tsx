"use client";

import { useState } from "react";
import { cn } from "./cn";
import { Input, type InputProps } from "./input";

type PasswordInputProps = Omit<InputProps, "type" | "trailingSlot"> & {
  label: string;
  name: string;
};

/** Campo de senha ou PIN com visibilidade individual, oculto por padrão. */
export function PasswordInput({ label, name, id = name, className, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <Input
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      {...props}
      id={id}
      label={label}
      name={name}
      type={visible ? "text" : "password"}
      className={cn("pr-14 [&::-ms-reveal]:hidden", className)}
      trailingSlot={
        <button
          type="button"
          disabled={props.disabled}
          aria-controls={id}
          aria-label={`${visible ? "Ocultar" : "Mostrar"}: ${label}`}
          onClick={() => setVisible((value) => !value)}
          className="inline-flex size-11 items-center justify-center rounded-xs text-on-surface-muted hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
            <circle cx="12" cy="12" r="2.5" />
            {visible ? <path d="M4 4l16 16" /> : null}
          </svg>
        </button>
      }
    />
  );
}
