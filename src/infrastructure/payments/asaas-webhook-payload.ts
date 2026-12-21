import type { z } from "zod";
import {
  paymentWebhookInputSchema,
  type PaymentWebhookInput,
} from "@/application/dtos/billing";
import { InvalidWebhookPayloadError } from "@/application/errors/application-error";
import { PaymentMethod } from "@/domain/enums/payment-method";

type CanonicalWebhookInput = z.input<typeof paymentWebhookInputSchema>;

const EVENT_MAP: Readonly<Record<string, PaymentWebhookInput["eventType"]>> = {
  PAYMENT_RECEIVED: "PAYMENT_CONFIRMED",
  PAYMENT_CONFIRMED: "PAYMENT_CONFIRMED",
  PAYMENT_REFUNDED: "PAYMENT_REFUNDED",
  PAYMENT_OVERDUE: "PAYMENT_FAILED",
  PAYMENT_DECLINED: "PAYMENT_FAILED",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  PAYMENT_CHARGEBACK_REQUESTED: "PAYMENT_CHARGEBACK_REQUESTED",
};

const METHOD_MAP: Readonly<Record<string, PaymentMethod>> = {
  PIX: PaymentMethod.PIX,
  CREDIT_CARD: PaymentMethod.CREDIT_CARD,
  DEBIT_CARD: PaymentMethod.DEBIT_CARD,
  BOLETO: PaymentMethod.BOLETO,
};

const MAX_EXTERNAL_REFERENCE_LENGTH = 128;
const CENTS_FACTOR = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function mapEventType(event: unknown): PaymentWebhookInput["eventType"] | undefined {
  if (typeof event !== "string" || !Object.hasOwn(EVENT_MAP, event)) {
    return undefined;
  }
  return EVENT_MAP[event];
}

function mapPaymentMethod(billingType: unknown): PaymentMethod | undefined {
  if (typeof billingType !== "string" || !Object.hasOwn(METHOD_MAP, billingType)) {
    return undefined;
  }
  return METHOD_MAP[billingType];
}

function externalReferenceOrderId(value: unknown): string | undefined {
  return typeof value === "string" &&
    value.length > 0 &&
    value.length <= MAX_EXTERNAL_REFERENCE_LENGTH
    ? value
    : undefined;
}

/**
 * Normaliza o payload do Asaas para o DTO canônico da aplicação. Eventos fora
 * do escopo retornam `null` (a rota responde 200 para evitar retentativas
 * infinitas); payloads de eventos suportados inválidos lançam erro 400.
 */
export function normalizeWebhookPayload(
  payload: unknown,
): CanonicalWebhookInput | null {
  if (!isRecord(payload)) {
    throw new InvalidWebhookPayloadError();
  }

  if (
    typeof payload.gatewayEventId === "string" &&
    typeof payload.gatewayPaymentId === "string" &&
    typeof payload.eventType === "string"
  ) {
    const parsed = paymentWebhookInputSchema.safeParse(payload);
    if (!parsed.success) throw new InvalidWebhookPayloadError();
    return {
      gatewayEventId: parsed.data.gatewayEventId,
      eventType: parsed.data.eventType,
      gatewayPaymentId: parsed.data.gatewayPaymentId,
      amountCents: parsed.data.amountCents,
      occurredAt: parsed.data.occurredAt.toISOString(),
      orderId: parsed.data.orderId,
      paymentMethod: parsed.data.paymentMethod,
    };
  }

  const { id, event, payment } = payload;
  if (typeof event !== "string") {
    throw new InvalidWebhookPayloadError();
  }
  const eventType = mapEventType(event);
  if (!eventType) {
    return null;
  }

  if (!isNonEmptyString(id) || !isRecord(payment) || !isNonEmptyString(payment.id)) {
    throw new InvalidWebhookPayloadError();
  }

  const rawValue = payment.value;
  const value = typeof rawValue === "number" || typeof rawValue === "string"
    ? Number(rawValue)
    : Number.NaN;
  if (!Number.isFinite(value) || value <= 0) {
    throw new InvalidWebhookPayloadError();
  }

  const rawOccurredAt =
    payment.confirmedDate ?? payment.paymentDate ?? payment.dateCreated;
  if (
    rawOccurredAt !== undefined &&
    rawOccurredAt !== null &&
    typeof rawOccurredAt !== "string"
  ) {
    throw new InvalidWebhookPayloadError();
  }

  return {
    gatewayEventId: id,
    eventType,
    gatewayPaymentId: payment.id,
    amountCents: Math.round(value * CENTS_FACTOR),
    occurredAt:
      rawOccurredAt === undefined || rawOccurredAt === null
        ? new Date().toISOString()
        : rawOccurredAt,
    orderId: externalReferenceOrderId(payment.externalReference),
    paymentMethod: mapPaymentMethod(payment.billingType),
  };
}
