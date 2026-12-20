import {
  paymentWebhookOutputSchema,
  type PaymentWebhookInput,
  type PaymentWebhookOutput,
} from "@/application/dtos/billing";
import { NotFoundError } from "@/application/errors/application-error";
import type { UnitOfWorkContext } from "@/application/ports/unit-of-work.port";

/**
 * Resolve o retorno de um evento já processado: devolve o estado atual sem
 * reaplicar transições (resposta 200 idempotente para reentregas do Asaas).
 */
export async function resolveProcessedWebhookEvent(
  tx: UnitOfWorkContext,
  input: PaymentWebhookInput,
): Promise<PaymentWebhookOutput> {
  const previous = await tx.transactions.findByExternalId(input.gatewayPaymentId);
  if (!previous) {
    throw new NotFoundError("Transação do evento");
  }
  const previousOrder = await tx.orders.findById(previous.orderId);
  if (!previousOrder) {
    throw new NotFoundError("Pedido do evento");
  }
  return paymentWebhookOutputSchema.parse({
    processed: false,
    duplicate: true,
    orderId: previousOrder.id,
    transactionId: previous.id,
    orderStatus: previousOrder.status,
    transactionStatus: previous.status,
  });
}
