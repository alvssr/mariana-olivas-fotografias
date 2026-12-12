import { OrderStatus } from "@/domain/enums/order-status";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import type { GalleryPhoto } from "@/domain/entities/gallery-photo";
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
  UnsupportedWebhookEventError,
} from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type {
  UnitOfWorkContext,
  UnitOfWorkPort,
} from "@/application/ports/unit-of-work.port";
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
      if (existing) {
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

      const transaction = await this.findTransaction(tx, input);
      const order = await tx.orders.findById(transaction.orderId);
      if (!order) {
        throw new NotFoundError("Pedido");
      }

      if (transaction.amount.toCents() !== input.amountCents) {
        throw new PaymentAmountMismatchError();
      }

      if (input.eventType === "PAYMENT_CONFIRMED") {
        this.applyConfirmed(transaction, order, input, now);
        await this.markOrderPhotosPaid(tx, order.id, order.photoIds);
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
        if (transaction.status === TransactionStatus.PAID) {
          transaction.refund();
        }
        if (
          order.status === OrderStatus.PAID ||
          order.status === OrderStatus.DELIVERED
        ) {
          order.refund();
        }
      } else {
        throw new UnsupportedWebhookEventError(input.eventType);
      }

      await tx.transactions.save(transaction);
      await tx.orders.save(order);
      await tx.webhookEvents.save({
        id: idFactory("webhook"),
        gatewayEventId: input.gatewayEventId,
        provider: "asaas",
        eventType: input.eventType,
        receivedAt: now,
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

  private async findTransaction(
    tx: UnitOfWorkContext,
    input: WebhookInput,
  ): Promise<Transaction> {
    const byExternal = await tx.transactions.findByExternalId(
      input.gatewayPaymentId,
    );
    if (byExternal) {
      return byExternal;
    }
    if (input.orderId) {
      const byOrder = await tx.transactions.findByOrderId(input.orderId);
      if (byOrder[0]) {
        return byOrder[0];
      }
    }
    throw new NotFoundError("Transação");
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

  private async markOrderPhotosPaid(
    tx: UnitOfWorkContext,
    orderId: string,
    photoIds: readonly string[],
  ): Promise<void> {
    if (photoIds.length === 0) {
      return;
    }
    const updated: GalleryPhoto[] = [];
    for (const photoId of photoIds) {
      const photo = await tx.galleries.findPhotoById(photoId);
      if (!photo) {
        continue;
      }
      photo.markPaid(orderId);
      updated.push(photo);
    }
    if (updated.length > 0) {
      await tx.galleries.savePhotos(updated);
    }
  }
}
