import { GalleryPin } from "@/domain/value-objects/gallery-pin";
import { GalleryType } from "@/domain/enums/gallery-type";

export type GalleryFormState = {
  title: string;
  type: GalleryType;
  includedPhotos: string;
  discountPercent: string;
  includedVideos: string;
  discountMinQuantity: string;
  photoPrice: string;
  videoPrice: string;
  pin: string;
};

export const emptyGalleryForm: GalleryFormState = {
  title: "",
  type: GalleryType.PRIVATE,
  includedPhotos: "20",
  includedVideos: "0",
  discountMinQuantity: "0",
  discountPercent: "0",
  photoPrice: "30,00",
  videoPrice: "0,00",
  pin: "",
};

export function sanitizePinInput(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, "");
}

export function isValidGalleryPin(raw: string): boolean {
  return GalleryPin.isValid(raw);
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
