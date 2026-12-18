import type { GalleryType } from "@/domain/enums/gallery-type";

export type GalleryFormState = {
  title: string;
  type: GalleryType;
  includedPhotos: string;
  extraPrice: string;
  pin: string;
};

const NUMERIC_PIN_PATTERN = /^\d{4,6}$/;

/** Mantém apenas dígitos no campo de PIN, limitado a 6 caracteres. */
export function sanitizePinInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

/** Valida PIN de álbum privado: somente 4 a 6 dígitos numéricos. */
export function isValidGalleryPin(raw: string): boolean {
  return NUMERIC_PIN_PATTERN.test(raw);
}

export function formatCentsForInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export interface QueueEntryLike {
  id: string;
}

/** Remove entradas da fila de upload e separa as removidas para revogar URLs. */
export function removeQueueEntries<T extends QueueEntryLike>(
  queue: readonly T[],
  ids: Iterable<string>,
): { remaining: T[]; removed: T[] } {
  const idSet = new Set(ids);
  const remaining: T[] = [];
  const removed: T[] = [];
  for (const item of queue) {
    if (idSet.has(item.id)) {
      removed.push(item);
    } else {
      remaining.push(item);
    }
  }
  return { remaining, removed };
}

export function toggleQueueSelection(
  selectedIds: readonly string[],
  id: string,
  selected: boolean,
): string[] {
  const next = new Set(selectedIds);
  if (selected) {
    next.add(id);
  } else {
    next.delete(id);
  }
  return [...next];
}
