import { z } from "zod";
import { idSchema } from "@/application/dtos/common";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";
import type { Order } from "@/domain/entities/order";
import { fingerprint } from "./checkout-fingerprint";

const SCOPE = "order-delivery-link";
const linkSchema = z.object({ orderId: idSchema, expiresAt: z.number().int(), requiresEmail: z.boolean().default(true) });

/** Blocks delivery while a dispute is active and restores it once the same cycle settles. */
export function canDeliverOrder(order: Order): boolean {
  return order.isPaid && !order.isDisputed && order.photoIds.length > 0;
}

/** Emite um comprovante de entrega independente do comprovante original do checkout. */
export async function issueOrderDeliveryLink(tx: UnitOfWorkContext, order: Order, now: Date): Promise<string> {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  await tx.idempotency.set(SCOPE, await fingerprint([token]), {
    orderId: order.id,
    expiresAt: now.getTime() + 7 * 24 * 60 * 60 * 1000,
    requiresEmail: Boolean(order.clientEmail),
  });
  return token;
}

/** Resolve o comprovante e verifica novamente o pagamento, a disputa e a anonimização. */
export async function findOrderByDeliveryLink(
  tx: UnitOfWorkContext,
  token: string,
  now: Date,
  lock = false,
) {
  const link = linkSchema.safeParse(await tx.idempotency.get(SCOPE, await fingerprint([token])));
  if (!link.success || link.data.expiresAt <= now.getTime()) return null;
  const order = lock ? await tx.orders.findByIdForUpdate(link.data.orderId) : await tx.orders.findById(link.data.orderId);
  if (!order || !canDeliverOrder(order) || (link.data.requiresEmail && !order.clientEmail)) return null;
  return { order, expiresAt: link.data.expiresAt };
}
