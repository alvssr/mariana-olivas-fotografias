import type { Order } from "@/domain/entities/order";

/** Confere se o pedido pertence à galeria e exatamente às fotos solicitadas. */
export function matchesCheckoutOrder(
  order: Order,
  galleryId: string,
  photoIds: readonly string[],
): boolean {
  return (
    order.galleryId === galleryId &&
    order.photoIds.length === photoIds.length &&
    photoIds.every((photoId) => order.photoIds.includes(photoId))
  );
}
