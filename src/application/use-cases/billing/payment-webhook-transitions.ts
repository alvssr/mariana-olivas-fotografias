import type { Order } from "@/domain/entities/order";
import type { Transaction } from "@/domain/entities/transaction";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import type { PaymentWebhookInput } from "@/application/dtos/billing";
import { PhotoReservationConflictError, UnsupportedWebhookEventError } from "@/application/errors/application-error";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";

/** Confirma o pagamento na transação e no pedido, respeitando a máquina de estados. */
export function applyConfirmedPayment(
  transaction: Transaction,
  order: Order,
  paymentMethod: PaymentWebhookInput["paymentMethod"],
  occurredAt: Date,
): void {
  if (transaction.status === TransactionStatus.FAILED) {
    transaction.retry();
  }
  if (transaction.status !== TransactionStatus.PAID) {
    transaction.markPaid(occurredAt);
  }

  if (order.isPaid) return;
  if (
    order.status === OrderStatus.PENDING ||
    order.status === OrderStatus.FAILED
  ) {
    order.requestPayment(paymentMethod ?? transaction.method);
  }
  if (order.status === OrderStatus.AWAITING_PAYMENT) {
    order.confirmPayment(occurredAt);
    return;
  }
  throw new BusinessRuleError("Pedido não está apto a confirmar pagamento.");
}

function applyFailedPayment(transaction: Transaction, order: Order): void {
  if (
    transaction.status === TransactionStatus.PENDING ||
    transaction.status === TransactionStatus.AUTHORIZED
  ) {
    transaction.fail();
  }
  if (order.status === OrderStatus.AWAITING_PAYMENT) {
    order.fail();
  }
}

async function applyRefundedPayment(
  tx: UnitOfWorkContext,
  transaction: Transaction,
  order: Order,
  input: PaymentWebhookInput,
): Promise<void> {
  // A confirmação pode chegar depois do estorno pelo envio não sequencial.
  if (order.status !== OrderStatus.REFUNDED && !order.isPaid) {
    applyConfirmedPayment(
      transaction,
      order,
      input.paymentMethod,
      input.occurredAt,
    );
  }
  if (transaction.status === TransactionStatus.PAID) {
    transaction.refund();
  }
  if (
    order.status === OrderStatus.PAID ||
    order.status === OrderStatus.DELIVERED
  ) {
    order.refund();
  }
  if (order.type !== OrderType.ALBUM) {
    await tx.galleries.releaseOrderPhotos(order.id);
  }
}

/**
 * Aplica a transição financeira do evento ao pedido/transação. Confirmação de
 * pedido já estornado é ignorada para impedir reativação por evento atrasado.
 * A confirmação direta usa o instante de processamento (`processedAt`); o
 * estorno usa `occurredAt` apenas ao confirmar implicitamente um pedido pendente.
 */
export async function applyPaymentWebhookEvent(
  tx: UnitOfWorkContext,
  transaction: Transaction,
  order: Order,
  input: PaymentWebhookInput,
  processedAt: Date,
): Promise<void> {
  if (input.eventType === "PAYMENT_CONFIRMED") {
    if (order.status !== OrderStatus.REFUNDED) {
      applyConfirmedPayment(
        transaction,
        order,
        input.paymentMethod,
        processedAt,
      );
      if (
        order.type !== OrderType.ALBUM &&
        !(await tx.galleries.confirmPhotoPurchase(
          order.galleryId,
          order.photoIds,
          order.id,
        ))
      ) {
        throw new PhotoReservationConflictError();
      }
    }
    return;
  }
  if (input.eventType === "PAYMENT_FAILED") {
    applyFailedPayment(transaction, order);
    return;
  }
  if (input.eventType === "PAYMENT_REFUNDED") {
    await applyRefundedPayment(tx, transaction, order, input);
    return;
  }
  if (input.eventType === "PAYMENT_CHARGEBACK_REQUESTED") {
    order.markDisputed(processedAt);
    return;
  }
  throw new UnsupportedWebhookEventError(input.eventType);
}
