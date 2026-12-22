import { NotFoundError, PaymentAmountMismatchError } from "@/application/errors/application-error";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";
import type { Order } from "@/domain/entities/order";
import { Transaction } from "@/domain/entities/transaction";

/** Reuses the charge's transaction without resetting its status. The order must be locked. */
export async function saveCheckoutTransaction(
  tx: UnitOfWorkContext,
  order: Order,
  externalId: string,
  newId: () => string,
): Promise<Transaction> {
  const existing = await tx.transactions.findByExternalId(externalId);
  if (existing) {
    if (existing.orderId !== order.id) throw new NotFoundError("Cobrança do pedido");
    if (!existing.amount.equals(order.total)) throw new PaymentAmountMismatchError();
    return existing;
  }
  if (!order.paymentMethod || (await tx.transactions.findByOrderId(order.id)).length > 0) {
    throw new NotFoundError("Cobrança do pedido");
  }
  const transaction = Transaction.create({
    id: newId(),
    orderId: order.id,
    amount: order.total,
    method: order.paymentMethod,
    externalId,
    createdAt: order.createdAt,
  });
  await tx.transactions.save(transaction);
  return transaction;
}
