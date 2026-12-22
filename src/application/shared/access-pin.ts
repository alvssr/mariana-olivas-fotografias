import { GalleryPin } from "@/domain/value-objects/gallery-pin";

const PIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Generates a six-character PIN using the unambiguous proposal alphabet. */
export function generateAccessPin(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => PIN_ALPHABET[byte % PIN_ALPHABET.length]).join("");
}

/** Generates an independent gallery PIN that passes the existing gallery policy. */
export function generateGalleryPin(previous?: string): string {
  let pin: string;
  do {
    pin = generateAccessPin();
  } while (pin === previous || !GalleryPin.isValid(pin));
  return pin;
}
