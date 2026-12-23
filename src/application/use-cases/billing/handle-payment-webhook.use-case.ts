import {
  orderStatusOverrideInputSchema,
  paymentWebhookInputSchema,
  paymentWebhookOutputSchema,
  type PaymentWebhookOutput,
} from "@/application/dtos/billing";
import {
  NotFoundError,
  PaymentAmountMismatchError,
  PaymentReconciliationRequiredError,
  UnrelatedWebhookPaymentError,
} from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkContext, UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { generateId } from "@/application/shared/id";
import type { Order } from "@/domain/entities/order";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Money } from "@/domain/value-objects/money";
import { InvalidStateTransitionError } from "@/domain/errors/domain-error";
import { canDeliverOrder, issueOrderDeliveryLink } from "./order-delivery-link";
import { resolveProcessedWebhookEvent } from "./payment-webhook-duplicate";
import { applyPaymentWebhookEvent, canOverrideOrderStatus } from "./payment-webhook-transitions";
import { saveCheckoutTransaction } from "./save-checkout-transaction";

const WEBHOOK_PROVIDER = "asaas";

export interface HandlePaymentWebhookDeps {
  unitOfWork: UnitOfWorkPort;
  payments: PaymentGatewayPort;
  logger: LoggerPort;
  sendOrderRecoveryMail?: SendOrderRecoveryMail;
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

  async execute(rawInput: unknown, deferDelivery?: (work: () => Promise<void>) => void | Promise<void>): Promise<PaymentWebhookOutput> {
    const event = paymentWebhookInputSchema.parse(rawInput);
    const input = event.installmentId
      ? { ...event, gatewayPaymentId: `installment:${event.installmentId}` } : event;
    const now = this.deps.now?.() ?? new Date();
    const idFactory = this.deps.idFactory ?? generateId;
    let reconciliationOrderId = input.orderId;

    const { result, delivery } = await this.deps.unitOfWork.run(async (tx) => {
      const claimed = await tx.webhookEvents.claim({
        id: idFactory("webhook"),
        gatewayEventId: input.gatewayEventId,
        provider: WEBHOOK_PROVIDER,
        eventType: input.eventType,
        receivedAt: now,
        processedAt: now,
      });
      if (!claimed) {
        return { result: await resolveProcessedWebhookEvent(tx, input) };
      }

      const matched = await tx.transactions.findByExternalId(
        input.gatewayPaymentId,
      );
      const orderId = matched?.orderId ?? input.orderId;
      reconciliationOrderId = orderId;
      if (!orderId) throw new UnrelatedWebhookPaymentError();
      if (input.orderId && input.orderId !== orderId) throw new PaymentReconciliationRequiredError();
      const order = await tx.orders.findByIdForUpdate(orderId);
      if (!order) {
        // generateId("order") uses this prefix: likely our own order awaiting manual reconciliation.
        if (matched || orderId.startsWith("order_")) throw new PaymentReconciliationRequiredError();
        throw new UnrelatedWebhookPaymentError();
      }
      const amountCents = order.total.toCents();
      if (input.installmentId && order.paymentMethod !== PaymentMethod.CREDIT_CARD) {
        throw new PaymentReconciliationRequiredError();
      }
      if (!input.installmentId && amountCents !== input.amountCents) {
        throw new PaymentAmountMismatchError();
      }
      const installment = input.installmentId ? await this.deps.payments.findCharge({
        orderId, amountCents, installmentId: input.installmentId, eventPaymentId: event.gatewayPaymentId,
      }) : undefined;
      if (input.installmentId && installment?.externalId !== input.gatewayPaymentId) {
        throw new PaymentReconciliationRequiredError();
      }
      let transaction = await tx.transactions.findByExternalId(input.gatewayPaymentId);
      if (!transaction) {
        const charge = installment ?? await this.deps.payments.findCharge({ orderId, amountCents });
        if (charge?.externalId !== input.gatewayPaymentId) throw new PaymentReconciliationRequiredError();
        transaction = await saveCheckoutTransaction(tx, order, charge.externalId, () => idFactory("transaction"));
      }
      if (transaction.orderId !== orderId) throw new PaymentReconciliationRequiredError();
      if (!transaction.amount.equals(order.total)) throw new PaymentAmountMismatchError();

      const couldDeliver = canDeliverOrder(order);
      let transition: typeof input.eventType | undefined = input.eventType;
      if (installment) {
        if (installment.installmentRefund === "FULL") transition = "PAYMENT_REFUNDED";
        else if (installment.installmentRefund === "PARTIAL") transition = "PAYMENT_CHARGEBACK_REQUESTED";
        else if (input.eventType === "PAYMENT_REFUNDED") throw new PaymentReconciliationRequiredError();
        else if (input.eventType === "PAYMENT_CONFIRMED" && installment.status !== "PAID") transition = undefined;
      }
      const changed = transition && await applyPaymentWebhookEvent(tx, transaction, order, { ...input, eventType: transition }, now);
      const netCents = installment ? installment.netCents : input.netCents;
      const updateNet = transition === "PAYMENT_CONFIRMED" && transaction.status === TransactionStatus.PAID &&
        netCents !== undefined && netCents <= amountCents && netCents !== transaction.gatewayNet?.toCents() &&
        (input.fundsReceived || !transaction.gatewayNet);
      if (updateNet) transaction.recordGatewayNet(Money.fromCents(netCents));
      if (changed || updateNet) await tx.transactions.save(transaction);
      if (changed) await tx.orders.save(order);

      return {
        result: paymentWebhookOutputSchema.parse({
          processed: true,
          duplicate: false,
          orderId: order.id,
          transactionId: transaction.id,
          orderStatus: order.status,
          transactionStatus: transaction.status,
        }),
        delivery: couldDeliver ? undefined : await this.prepareDelivery(tx, order, now),
      };
    }).catch((error: unknown) => {
      if (error instanceof PaymentReconciliationRequiredError) {
        this.deps.logger.warn("payment.reconciliation_required", { orderId: reconciliationOrderId });
      }
      throw error;
    });

    if (delivery) {
      if (deferDelivery) await deferDelivery(() => this.sendDelivery(delivery));
      else await this.sendDelivery(delivery);
    }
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

    const delivery = await this.deps.unitOfWork.run(async (tx) => {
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

      if (input.status === OrderStatus.CANCELLED) {
        if (!transaction.externalId) throw new NotFoundError("Cobrança do pedido");
        await this.deps.payments.cancelCharge(transaction.externalId);
      }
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
      return this.prepareDelivery(tx, order, now);
    });
    await this.sendDelivery(delivery);
  }

  /** Registra o comprovante junto com a liquidação, antes de contatar o provedor de e-mail. */
  private async prepareDelivery(tx: UnitOfWorkContext, order: Order, now: Date) {
    if (!this.deps.sendOrderRecoveryMail || !order.clientEmail || !canDeliverOrder(order)) return;
    const downloadToken = await issueOrderDeliveryLink(tx, order, now);
    return { email: order.clientEmail.value, downloadToken, orderId: order.id, resend: false, delivery: true };
  }

  private async sendDelivery(delivery: Parameters<SendOrderRecoveryMail>[0] | undefined): Promise<void> {
    if (!delivery) return;
    try {
      await this.deps.sendOrderRecoveryMail?.(delivery);
    } catch {
      // shortcut: reenvio pelo carrinho ou Admin; adotar outbox se for necessário retry automático.
      this.deps.logger.warn("order.delivery_mail.failed", { orderId: delivery.orderId });
    }
  }
}
