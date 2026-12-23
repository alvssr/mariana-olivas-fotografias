import { z } from "zod";
import { OrderStatus } from "@/domain/enums/order-status";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { dateInputSchema, idSchema, positiveCentsSchema } from "./common";
import { paymentMethodSchema } from "./proposals";

export const paymentWebhookEventTypeSchema = z.enum([
  "PAYMENT_CONFIRMED",
  "PAYMENT_FAILED",
  "PAYMENT_REFUNDED",
  "PAYMENT_CHARGEBACK_REQUESTED",
  "PAYMENT_AWAITING_CHARGEBACK_REVERSAL",
]);

export type PaymentWebhookEventType = z.infer<
  typeof paymentWebhookEventTypeSchema
>;

export const paymentWebhookInputSchema = z.object({
  gatewayEventId: z.string().trim().min(1).max(200),
  eventType: paymentWebhookEventTypeSchema,
  gatewayPaymentId: z.string().trim().min(1).max(200),
  installmentId: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/).optional(),
  amountCents: positiveCentsSchema,
  netCents: z.number().int().nonnegative().optional(),
  fundsReceived: z.boolean().optional(),
  occurredAt: dateInputSchema,
  providerEventAt: dateInputSchema.optional(),
  paymentConfirmedAt: dateInputSchema.optional(),
  chargebackReversed: z.boolean().optional(),
  orderId: idSchema.optional(),
  paymentMethod: paymentMethodSchema.optional(),
});

export type PaymentWebhookInput = z.infer<typeof paymentWebhookInputSchema>;

export const orderStatusOverrideInputSchema = z.object({
  orderId: idSchema,
  transactionId: idSchema,
  status: z.enum([OrderStatus.PAID, OrderStatus.REFUNDED, OrderStatus.CANCELLED]),
  reason: z.string().trim().min(1, "Informe o motivo ou a referência do comprovante.").max(500),
});

export const paymentWebhookOutputSchema = z.object({
  processed: z.boolean(),
  duplicate: z.boolean(),
  orderId: z.string(),
  transactionId: z.string(),
  orderStatus: z.enum(OrderStatus),
  transactionStatus: z.enum(TransactionStatus),
});

export type PaymentWebhookOutput = z.infer<typeof paymentWebhookOutputSchema>;
