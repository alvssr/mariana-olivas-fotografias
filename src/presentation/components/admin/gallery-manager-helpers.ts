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
  watermarkText: string;
  expiresAt: string;
};

export const DEFAULT_GALLERY_WATERMARK = "Mariana Olivas Fotografias";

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
  watermarkText: DEFAULT_GALLERY_WATERMARK,
  expiresAt: "",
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

/** Exibe a expiração no horário local do navegador. */
export function formatAlbumExpiration(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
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

export function parsePriceToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

export function validateGalleryForm(
  values: GalleryFormState,
  options: { privatePinRequired: boolean },
) {
  const privateAlbum = values.type === GalleryType.PRIVATE;
  const photoPriceCents = parsePriceToCents(values.photoPrice);
  const videoPriceCents = parsePriceToCents(values.videoPrice);
  if (photoPriceCents === null || videoPriceCents === null) {
    return { error: "Informe um preço válido para cada tipo de mídia." } as const;
  }
  const pin = privateAlbum ? values.pin.trim() : "";
  if (privateAlbum && (options.privatePinRequired || pin) && !isValidGalleryPin(pin)) {
    return { error: "Use um PIN de pelo menos 6 caracteres alfanuméricos, sem sequências ou repetições." } as const;
  }
  const watermarkText = values.watermarkText.trim();
  const expiration = values.expiresAt ? new Date(values.expiresAt) : null;
  if (expiration && Number.isNaN(expiration.getTime())) {
    return { error: "Informe uma data de expiração válida." } as const;
  }
  if (watermarkText.length > 120) {
    return { error: "A marca d'água deve ter no máximo 120 caracteres." } as const;
  }
  return { payload: {
    title: values.title.trim(),
    type: values.type,
    includedPhotos: privateAlbum ? Number(values.includedPhotos) : 0,
    includedVideos: privateAlbum ? Number(values.includedVideos) : 0,
    discountMinQuantity: Number(values.discountMinQuantity),
    discountPercent: Number(values.discountPercent),
    photoPriceCents,
    videoPriceCents,
    pin: pin || undefined,
    expiresAt: expiration?.toISOString() ?? null,
  }, watermarkText: watermarkText || undefined } as const;
}

export const MAX_MEDIA_SELECTION = 500;

export interface SelectableMediaLike {
  photoId: string;
  paid: boolean;
  reserved: boolean;
  includedInPackage: boolean;
}

/** Mídia pode ser marcada para remoção em lote respeitando travas e o teto de 500. */
export function isMediaSelectable(
  item: SelectableMediaLike,
  selectedIds: readonly string[],
): boolean {
  if (item.paid || item.reserved || item.includedInPackage) return false;
  if (
    selectedIds.length >= MAX_MEDIA_SELECTION &&
    !selectedIds.includes(item.photoId)
  ) {
    return false;
  }
  return true;
}

/** Marca todas as mídias elegíveis preservando a seleção atual e o teto de 500. */
export function selectAllMedia(
  items: readonly SelectableMediaLike[],
  selectedIds: readonly string[],
): string[] {
  const next = new Set(selectedIds);
  for (const item of items) {
    if (next.size >= MAX_MEDIA_SELECTION) break;
    if (item.paid || item.reserved || item.includedInPackage) continue;
    next.add(item.photoId);
  }
  return [...next];
}

/** Caminho compartilhável do álbum, sem parâmetros de acesso privado. */
export function gallerySharePath(gallery: {
  id: string;
  type: GalleryType;
}): string {
  return gallery.type === GalleryType.PRIVATE
    ? `/galeria/${encodeURIComponent(gallery.id)}`
    : `/galeria?album=${encodeURIComponent(gallery.id)}`;
}

/** Mensagem de entrega; o PIN é compartilhado separadamente do link. */
export function buildGalleryShareMessage(clientName: string, link: string): string {
  return [
    `Olá, ${clientName.trim()}! Seu álbum da Mariana Olivas Fotografias está pronto.`,
    "",
    `Acesse: ${link}`,
    "Informe o PIN que vou enviar em uma mensagem separada.",
  ].join("\n");
}
