import { z } from "zod";
import { idSchema } from "@/application/dtos/common";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";
import type { Order } from "@/domain/entities/order";
import { fingerprint } from "./checkout-fingerprint";

const SCOPE = "order-delivery-link";
const linkSchema = z.object({ orderId: idSchema, expiresAt: z.number().int() });

/** Emite um comprovante de entrega independente do comprovante original do checkout. */
export async function issueOrderDeliveryLink(tx: UnitOfWorkContext, orderId: string, now: Date): Promise<string> {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  await tx.idempotency.set(SCOPE, await fingerprint([token]), {
    orderId,
    expiresAt: now.getTime() + 7 * 24 * 60 * 60 * 1000,
  });
  return token;
}

/** Resolve o comprovante e verifica novamente o pagamento, a disputa e a anonimização. */
export async function findOrderByDeliveryLink(
  tx: UnitOfWorkContext,
  token: string,
  now: Date,
  lock = false,
): Promise<Order | null> {
  const link = linkSchema.safeParse(await tx.idempotency.get(SCOPE, await fingerprint([token])));
  if (!link.success || link.data.expiresAt <= now.getTime()) return null;
  const order = lock ? await tx.orders.findByIdForUpdate(link.data.orderId) : await tx.orders.findById(link.data.orderId);
  return order?.isPaid && !order.isDisputed && order.clientEmail ? order : null;
}
