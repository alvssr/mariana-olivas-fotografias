import { OrderStatus } from "../enums/order-status";

type DeliveryOrder = { status: OrderStatus; paidAt: Date | null };
export const ALBUM_DELIVERY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Preserva sete dias a partir do fechamento ou da liquidação, o que ocorrer por último. */
export function albumDeliveryDeadline(order: DeliveryOrder, closedAt: Date): number {
  return Math.max(closedAt.getTime(), order.paidAt?.getTime() ?? 0) + ALBUM_DELIVERY_WINDOW_MS;
}

/** Falhas de pagamento são retentáveis; ausência de data em compra legada não autoriza apagar. */
export function retainsPurchasedMedia(order: DeliveryOrder, closedAt: Date, now: Date): boolean {
  return order.status === OrderStatus.PENDING || order.status === OrderStatus.AWAITING_PAYMENT ||
    order.status === OrderStatus.FAILED ||
    ((order.status === OrderStatus.PAID || order.status === OrderStatus.DELIVERED) &&
      (!order.paidAt || now.getTime() < albumDeliveryDeadline(order, closedAt)));
}

/** Calcula quais mídias podem ser removidas sem alterar qualquer snapshot de pedido. */
export function planAlbumMediaRemoval<Media extends { id: string; orderId: string | null; paid: boolean }>(
  media: readonly Media[],
  orders: readonly (DeliveryOrder & { id: string; photoIds: readonly string[] })[],
  closedAt: Date,
  now: Date,
): Media[] {
  const byId = new Map(orders.map((order) => [order.id, order]));
  const protectedIds = new Set<string>();
  for (const order of orders) {
    if (retainsPurchasedMedia(order, closedAt, now)) {
      for (const id of order.photoIds) protectedIds.add(id);
    }
  }
  return media.filter((item) => {
    if (protectedIds.has(item.id)) return false;
    const linked = item.orderId ? byId.get(item.orderId) : null;
    if (linked) return !retainsPurchasedMedia(linked, closedAt, now);
    return !item.paid && !item.orderId;
  });
}
