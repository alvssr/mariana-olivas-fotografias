import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import type { Order } from "@/domain/entities/order";
import type { Transaction } from "@/domain/entities/transaction";
import {
  paymentWebhookInputSchema,
  paymentWebhookOutputSchema,
  type PaymentWebhookOutput,
} from "@/application/dtos/billing";
import {
  NotFoundError,
  PaymentAmountMismatchError,
  PhotoReservationConflictError,
  UnsupportedWebhookEventError,
} from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";

export interface HandlePaymentWebhookDeps {
  unitOfWork: UnitOfWorkPort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

type WebhookInput = ReturnType<typeof paymentWebhookInputSchema.parse>;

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
        const previous = await tx.transactions.findByExternalId(
          input.gatewayPaymentId,
        );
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

      const matched = await tx.transactions.findByExternalId(input.gatewayPaymentId);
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

      if (input.eventType === "PAYMENT_CONFIRMED") {
        if (order.status !== OrderStatus.REFUNDED) {
          this.applyConfirmed(transaction, order, input, now);
          if (order.type !== OrderType.ALBUM &&
            !await tx.galleries.confirmPhotoPurchase(order.galleryId, order.photoIds, order.id)) {
            throw new PhotoReservationConflictError();
          }
        }
      } else if (input.eventType === "PAYMENT_FAILED") {
        if (
          transaction.status === TransactionStatus.PENDING ||
          transaction.status === TransactionStatus.AUTHORIZED
        ) {
          transaction.fail();
        }
        if (order.status === OrderStatus.AWAITING_PAYMENT) {
          order.fail();
        }
      } else if (input.eventType === "PAYMENT_REFUNDED") {
        // A confirmação pode chegar depois do estorno pelo envio não sequencial.
        if (order.status !== OrderStatus.REFUNDED && !order.isPaid) {
          this.applyConfirmed(transaction, order, input, input.occurredAt);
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
      } else {
        throw new UnsupportedWebhookEventError(input.eventType);
      }

      await tx.transactions.save(transaction);
      await tx.orders.save(order);
      await tx.webhookEvents.save({
        id: existing?.id ?? idFactory("webhook"),
        gatewayEventId: input.gatewayEventId,
        provider: "asaas",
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


  private applyConfirmed(
    transaction: Transaction,
    order: Order,
    input: WebhookInput,
    occurredAt: Date,
  ): void {
    if (transaction.status === TransactionStatus.FAILED) {
      transaction.retry();
    }
    if (transaction.status !== TransactionStatus.PAID) {
      transaction.markPaid(occurredAt);
    }

    if (!order.isPaid) {
      if (
        order.status === OrderStatus.PENDING ||
        order.status === OrderStatus.FAILED
      ) {
        order.requestPayment(input.paymentMethod ?? transaction.method);
      }
      if (order.status === OrderStatus.AWAITING_PAYMENT) {
        order.confirmPayment(occurredAt);
      } else {
        throw new BusinessRuleError(
          "Pedido não está apto a confirmar pagamento.",
        );
      }
    }
  }

}
