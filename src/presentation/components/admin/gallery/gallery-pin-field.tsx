"use client";

import { generateGalleryPin } from "@/application/shared/access-pin";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { sanitizePinInput } from "./gallery-manager-helpers";

const DEFAULT_PIN_HINT =
  "Salvar um novo PIN substitui o PIN anterior. Envie o PIN em uma mensagem separada.";

export interface GalleryPinFieldProps {
  name: string;
  value: string;
  disabled?: boolean;
  hint?: string;
  onChange: (pin: string) => void;
}

/** Campo editável de PIN do álbum, compartilhado entre o formulário e o diálogo do CRM. */
export function GalleryPinField({
  name,
  value,
  disabled,
  hint,
  onChange,
}: GalleryPinFieldProps) {
  return (
    <>
      <Input
        label="PIN de acesso"
        name={name}
        value={value}
        disabled={disabled}
        inputMode="text"
        autoComplete="off"
        placeholder="pelo menos 6 caracteres"
        hint={hint ?? DEFAULT_PIN_HINT}
        onChange={(event) => onChange(sanitizePinInput(event.target.value))}
      />
      <Button
        type="button"
        variant="secondary"
        disabled={disabled}
        onClick={() => onChange(generateGalleryPin(value))}
      >
        Regenerar PIN
      </Button>
    </>
  );
}
