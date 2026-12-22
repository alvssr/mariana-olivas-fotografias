import {
  orderStatusOverrideInputSchema,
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
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { InvalidStateTransitionError } from "@/domain/errors/domain-error";
import { resolveProcessedWebhookEvent } from "./payment-webhook-duplicate";
import { applyPaymentWebhookEvent, canOverrideOrderStatus } from "./payment-webhook-transitions";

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
      const claimed = await tx.webhookEvents.claim({
        id: idFactory("webhook"),
        gatewayEventId: input.gatewayEventId,
        provider: WEBHOOK_PROVIDER,
        eventType: input.eventType,
        receivedAt: now,
        processedAt: now,
      });
      if (!claimed) {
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

      if (await applyPaymentWebhookEvent(tx, transaction, order, input, now)) {
        await tx.transactions.save(transaction);
        await tx.orders.save(order);
      }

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

  /** Concilia uma cobrança existente; `updatedBy` vem da sessão autenticada. */
  async executeManual(rawInput: unknown, updatedBy: string): Promise<void> {
    const input = orderStatusOverrideInputSchema.parse(rawInput);

    await this.deps.unitOfWork.run(async (tx) => {
      const order = await tx.orders.findByIdForUpdate(input.orderId);
      if (!order) throw new NotFoundError("Pedido");
      const transaction = await tx.transactions.findById(input.transactionId);
      if (!transaction || transaction.orderId !== order.id) {
        throw new NotFoundError("Transação");
      }

      const audit = order.statusOverride;
      if (audit?.transactionId === transaction.id && audit.status === input.status) return;
      if (!canOverrideOrderStatus(order.status, transaction.status)) {
        throw new InvalidStateTransitionError("Order", order.status, input.status);
      }
      if (!order.total.equals(transaction.amount)) throw new PaymentAmountMismatchError();

      const now = this.deps.now?.() ?? new Date();
      if (input.status === OrderStatus.CANCELLED) {
        order.cancel(now);
        transaction.cancel();
        if (order.type !== OrderType.ALBUM || order.isAlbumCart) await tx.galleries.releaseOrderPhotos(order.id);
      } else {
        await applyPaymentWebhookEvent(tx, transaction, order, {
          eventType: input.status === OrderStatus.PAID ? "PAYMENT_CONFIRMED" : "PAYMENT_REFUNDED",
          occurredAt: now,
        }, now);
      }

      order.recordStatusOverride({
        manualOverride: true,
        reason: input.reason,
        updatedBy,
        updatedAt: now.toISOString(),
        transactionId: transaction.id,
        status: input.status,
      });
      await tx.transactions.save(transaction);
      await tx.orders.save(order);
    });
  }
}
