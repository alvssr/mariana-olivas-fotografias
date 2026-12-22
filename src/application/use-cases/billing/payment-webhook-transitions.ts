import type { Order } from "@/domain/entities/order";
import type { Transaction } from "@/domain/entities/transaction";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import type { PaymentWebhookInput } from "@/application/dtos/billing";
import { PaymentReconciliationRequiredError, PhotoReservationConflictError, UnsupportedWebhookEventError } from "@/application/errors/application-error";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";
import { applyDisputeEvent } from "./payment-dispute";

/** Pedidos com cobrança pendente podem ser conciliados manualmente. */
export function canOverrideOrderStatus(
  orderStatus: OrderStatus | null,
  transactionStatus: TransactionStatus,
): boolean {
  return (
    (orderStatus === OrderStatus.PENDING || orderStatus === OrderStatus.AWAITING_PAYMENT) &&
    (transactionStatus === TransactionStatus.PENDING || transactionStatus === TransactionStatus.AUTHORIZED)
  );
}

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
  input: Pick<PaymentWebhookInput, "paymentMethod" | "occurredAt" | "paymentConfirmedAt">,
): Promise<void> {
  // A confirmação pode chegar depois do estorno pelo envio não sequencial.
  if (order.status !== OrderStatus.REFUNDED && !order.isPaid) {
    applyConfirmedPayment(
      transaction,
      order,
      input.paymentMethod,
      input.paymentConfirmedAt ?? input.occurredAt,
    );
  }
  if (transaction.status === TransactionStatus.PAID) {
    transaction.refund();
  }
  if (
    order.status === OrderStatus.PAID ||
    order.status === OrderStatus.DELIVERED
  ) {
    order.refund(input.occurredAt);
  }
  if (order.type !== OrderType.ALBUM || order.isAlbumCart) {
    await tx.galleries.releaseOrderPhotos(order.id);
  }
}

/**
 * Aplica a transição financeira compartilhada pela conciliação e pelo webhook.
 * Retorna `false` quando o evento não deve reaplicar efeitos financeiros.
 * A confirmação direta usa o instante de processamento (`processedAt`); o
 * estorno usa `occurredAt` apenas ao confirmar implicitamente um pedido pendente.
 */
export async function applyPaymentWebhookEvent(
  tx: UnitOfWorkContext,
  transaction: Transaction,
  order: Order,
  input: Omit<PaymentWebhookInput, "gatewayEventId" | "gatewayPaymentId" | "amountCents" | "orderId">,
  processedAt: Date,
): Promise<boolean> {
  const audit = order.statusOverride;
  if (order.status === OrderStatus.CANCELLED || transaction.status === TransactionStatus.CANCELLED) {
    if (input.eventType !== "PAYMENT_FAILED") throw new PaymentReconciliationRequiredError();
    return false;
  }
  if (audit && audit.transactionId !== transaction.id) return false;
  if (input.eventType === "PAYMENT_CONFIRMED") {
    const disputeChanged = await applyDisputeEvent(tx, order, transaction.id, input, processedAt);
    if (
      order.status === OrderStatus.REFUNDED ||
      (order.isPaid && transaction.status === TransactionStatus.PAID)
    ) {
      return disputeChanged;
    }
    applyConfirmedPayment(transaction, order, input.paymentMethod, processedAt);
    if (
      (order.type !== OrderType.ALBUM || order.isAlbumCart) &&
      !(await tx.galleries.confirmPhotoPurchase(order.galleryId, order.photoIds, order.id))
    ) {
      throw new PhotoReservationConflictError();
    }
    return true;
  }
  if (input.eventType === "PAYMENT_FAILED") {
    applyFailedPayment(transaction, order);
    return true;
  }
  if (input.eventType === "PAYMENT_REFUNDED") {
    if (order.status === OrderStatus.REFUNDED && transaction.status === TransactionStatus.REFUNDED) {
      return false;
    }
    await applyRefundedPayment(tx, transaction, order, input);
    return true;
  }
  if (input.eventType === "PAYMENT_CHARGEBACK_REQUESTED" ||
      input.eventType === "PAYMENT_AWAITING_CHARGEBACK_REVERSAL") {
    return applyDisputeEvent(tx, order, transaction.id, input, processedAt);
  }
  throw new UnsupportedWebhookEventError(input.eventType);
}
