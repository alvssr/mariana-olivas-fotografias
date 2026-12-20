import {
  paymentWebhookInputSchema,
  paymentWebhookOutputSchema,
  type PaymentWebhookOutput,
} from "@/application/dtos/billing";
import {
  NotFoundError,
  PaymentAmountMismatchError,
} from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";
import { resolveProcessedWebhookEvent } from "./payment-webhook-duplicate";
import { applyPaymentWebhookEvent } from "./payment-webhook-transitions";

const WEBHOOK_PROVIDER = "asaas";

export interface HandlePaymentWebhookDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

/**
 * Processa webhooks de pagamento de forma idempotente por `gatewayEventId`.
 * A confirmação libera direitos de download apenas após pagamento confirmado;
 * eventos duplicados retornam o estado persistido sem nova transação.
 */
export class HandlePaymentWebhookUseCase {
  constructor(private readonly deps: HandlePaymentWebhookDeps) {}

  async execute(rawInput: unknown): Promise<PaymentWebhookOutput> {
    const input = paymentWebhookInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const idFactory = this.deps.idFactory ?? generateId;

    const result = await this.deps.unitOfWork.run(async (tx) => {
      const existing = await tx.webhookEvents.findByGatewayEventId(
        input.gatewayEventId,
      );
      if (existing?.processedAt) {
        return resolveProcessedWebhookEvent(tx, input);
      }

      const matched = await tx.transactions.findByExternalId(
        input.gatewayPaymentId,
      );
      if (!matched || (input.orderId && matched.orderId !== input.orderId)) {
        throw new NotFoundError("Transação");
      }
      const order = await tx.orders.findByIdForUpdate(matched.orderId);
      if (!order) {
        throw new NotFoundError("Pedido");
      }
      const transaction = await tx.transactions.findById(matched.id);
      if (!transaction) throw new NotFoundError("Transação");

      if (transaction.amount.toCents() !== input.amountCents) {
        throw new PaymentAmountMismatchError();
      }

      await applyPaymentWebhookEvent(tx, transaction, order, input, now);

      await tx.transactions.save(transaction);
      await tx.orders.save(order);
      await tx.webhookEvents.save({
        id: existing?.id ?? idFactory("webhook"),
        gatewayEventId: input.gatewayEventId,
        provider: WEBHOOK_PROVIDER,
        eventType: input.eventType,
        receivedAt: existing?.receivedAt ?? now,
        processedAt: now,
      });

      return paymentWebhookOutputSchema.parse({
        processed: true,
        duplicate: false,
        orderId: order.id,
        transactionId: transaction.id,
        orderStatus: order.status,
        transactionStatus: transaction.status,
      });
    });

    this.deps.logger.info(
      "payment.webhook.handled",
      sanitizeLogContext({
        gatewayEventId: input.gatewayEventId,
        eventType: input.eventType,
        processed: result.processed,
        duplicate: result.duplicate,
      }),
    );

    return result;
  }
}
