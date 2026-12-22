import type { PaymentWebhookInput } from "@/application/dtos/billing";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";
import type { Order } from "@/domain/entities/order";
import { OrderStatus } from "@/domain/enums/order-status";

const SCOPE = "payment-dispute";

interface DisputeTimeline {
  openedAt?: number;
  awaitingAt?: number;
  confirmationAt?: number;
  reversedAt?: number;
}

/** Uses provider event time to correlate a settlement with the active dispute cycle. */
export async function applyDisputeEvent(
  tx: UnitOfWorkContext,
  order: Order,
  transactionId: string,
  input: Pick<PaymentWebhookInput, "eventType" | "providerEventAt" | "chargebackReversed">,
  processedAt: Date,
): Promise<boolean> {
  if (order.status === OrderStatus.REFUNDED) return false;
  const { eventType, chargebackReversed } = input;
  const eventAt = input.providerEventAt?.getTime();
  const disputedAt = order.disputedAt?.getTime();
  if (eventType === "PAYMENT_CONFIRMED" && eventAt === undefined) return false;
  const timeline = await tx.idempotency.get<DisputeTimeline>(SCOPE, transactionId) ?? {};

  if (eventType === "PAYMENT_CHARGEBACK_REQUESTED") {
    const openedAt = eventAt ?? processedAt.getTime();
    if (openedAt <= Math.max(disputedAt ?? 0, timeline.reversedAt ?? 0)) return false;
    timeline.openedAt = openedAt;
    await tx.idempotency.set(SCOPE, transactionId, timeline);
    order.markDisputed(new Date(openedAt));
    return true;
  }
  if (eventAt === undefined || eventAt <= (timeline.reversedAt ?? 0)) return false;
  if (disputedAt !== undefined && timeline.openedAt !== disputedAt) {
    // Legacy disputes did not identify their transaction; only a sole charge can resolve them.
    const charges = await tx.transactions.findByOrderId(order.id);
    if (timeline.openedAt !== undefined || charges.length !== 1) return false;
  }

  if (eventType === "PAYMENT_AWAITING_CHARGEBACK_REVERSAL") {
    timeline.awaitingAt = Math.max(eventAt, timeline.awaitingAt ?? 0);
  } else if (disputedAt !== undefined || timeline.awaitingAt !== undefined || chargebackReversed) {
    timeline.confirmationAt = Math.max(eventAt, timeline.confirmationAt ?? 0);
    if (chargebackReversed) timeline.reversedAt = eventAt;
  } else {
    return false;
  }

  const { awaitingAt, confirmationAt } = timeline;
  if (awaitingAt !== undefined && confirmationAt !== undefined &&
      awaitingAt > (disputedAt ?? 0) && confirmationAt > awaitingAt) {
    timeline.reversedAt = Math.max(timeline.reversedAt ?? 0, confirmationAt);
  }
  await tx.idempotency.set(SCOPE, transactionId, timeline);
  if (disputedAt === undefined || (timeline.reversedAt ?? 0) <= disputedAt) return false;
  order.clearDispute();
  return true;
}
