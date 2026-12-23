import { z } from "zod";
import { idSchema } from "@/application/dtos/common";
import { NotFoundError, RateLimitExceededError } from "@/application/errors/application-error";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";
import type { PaymentGatewayPort } from "@/application/ports/payment-gateway.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type { Order } from "@/domain/entities/order";
import { OrderStatus } from "@/domain/enums/order-status";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { canDeliverOrder, issueOrderDeliveryLink } from "../billing/order-delivery-link";
import { canOverrideOrderStatus } from "../billing/payment-webhook-transitions";

const inputSchema = z.object({ orderId: idSchema, transactionId: idSchema });
const deliveryInputSchema = inputSchema.extend({ action: z.enum(["email", "share"]).default("email") });

interface AdminOrderDetailsDeps {
  unitOfWork: UnitOfWorkPort;
  rateLimiter: RateLimiterPort;
  sendOrderRecoveryMail?: SendOrderRecoveryMail;
  payments?: PaymentGatewayPort;
  now?: () => Date;
}

function canShareDelivery(order: Order, transactionStatus: TransactionStatus, hasMedia: boolean): boolean {
  return canDeliverOrder(order) && transactionStatus === TransactionStatus.PAID && hasMedia;
}

/** Consulta detalhes da transação selecionada e reemite o acesso ao comprador registrado. */
export class AdminOrderDetailsUseCase {
  constructor(private readonly deps: AdminOrderDetailsDeps) {}

  async execute(rawInput: unknown) {
    const { orderId, transactionId } = inputSchema.parse(rawInput);
    const details = await this.deps.unitOfWork.run(async (tx) => {
      const order = await tx.orders.findByIdForUpdate(orderId);
      const transaction = await tx.transactions.findById(transactionId);
      if (!order || transaction?.orderId !== order.id) throw new NotFoundError("Pedido");

      const media = await tx.galleries.findPhotosByIds(order.photoIds);
      const filenames = new Map(media.map(({ id, fileName }) => [id, fileName]));
      const discount = order.discount;
      const audit = order.statusOverride;
      return {
        orderId,
        transactionId,
        createdAt: order.createdAt.toISOString(),
        origin: order.type,
        method: transaction.method,
        orderStatus: order.status,
        transactionStatus: transaction.status,
        grossCents: discount ? order.total.add(discount).toCents() : null,
        discountCents: discount?.toCents() ?? null,
        netCents: order.total.toCents(),
        buyerEmail: order.clientEmail?.value ?? null,
        buyerPhone: order.clientPhone?.value ?? null,
        items: order.items.map(({ id, description, quantity, subtotal }) => ({
          id, description, quantity, subtotalCents: subtotal.toCents(),
        })),
        media: order.photoIds.map((id) => ({ id, fileName: filenames.get(id) ?? null })),
        gatewayReference: transaction.externalId,
        paidAt: order.paidAt?.toISOString() ?? null,
        cancelledAt: order.cancelledAt?.toISOString() ?? null,
        refunded: order.status === OrderStatus.REFUNDED || transaction.status === TransactionStatus.REFUNDED,
        refundedAt: order.refundedAt?.toISOString() ??
          (audit?.status === OrderStatus.REFUNDED ? audit.updatedAt : null),
        disputedAt: order.disputedAt?.toISOString() ?? null,
        statusOverride: audit,
        canOverrideStatus: canOverrideOrderStatus(order.status, transaction.status),
        canShareDelivery: canShareDelivery(order, transaction.status, media.length > 0),
        canResendDelivery: Boolean(this.deps.sendOrderRecoveryMail && order.clientEmail) &&
          canShareDelivery(order, transaction.status, media.length > 0),
      };
    });
    if (!details.buyerPhone && details.media.length > 0 && details.buyerEmail && details.gatewayReference) {
      const phone = await this.deps.payments?.findOrderBuyerPhone?.(orderId, details.gatewayReference, details.buyerEmail)
        .catch(() => undefined);
      if (phone) return { ...details, buyerPhone: phone };
    }
    return details;
  }

  /** Emite um link sob demanda para compartilhar ou reenviar ao e-mail do pedido. */
  async deliver(rawInput: unknown): Promise<string | undefined> {
    const { orderId, transactionId, action } = deliveryInputSchema.parse(rawInput);
    const send = this.deps.sendOrderRecoveryMail;
    const delivery = await this.deps.unitOfWork.run(async (tx) => {
      const order = await tx.orders.findByIdForUpdate(orderId);
      const transaction = await tx.transactions.findById(transactionId);
      if (!order || transaction?.orderId !== order.id) throw new NotFoundError("Pedido");
      const email = order.clientEmail?.value;
      const media = await tx.galleries.findPhotosByIds(order.photoIds);
      if (!canShareDelivery(order, transaction.status, media.length > 0) || (action === "email" && (!email || !send))) {
        throw new BusinessRuleError("Entrega indisponível para este pedido.");
      }
      const limit = await this.deps.rateLimiter.consume({
        key: action === "email" ? `cart-email:${order.id}` : `order-share:${order.id}`, limit: 3, windowSeconds: 3600,
      });
      if (!limit.allowed) throw new RateLimitExceededError(limit.retryAfterSeconds);
      const downloadToken = await issueOrderDeliveryLink(tx, order, this.deps.now?.() ?? new Date());
      return { email, downloadToken, orderId, resend: true, delivery: true } as const;
    });
    if (action === "share") return delivery.downloadToken;
    if (send && delivery.email) await send({ ...delivery, email: delivery.email });
  }
}

export type AdminOrderDetails = Awaited<ReturnType<AdminOrderDetailsUseCase["execute"]>>;
