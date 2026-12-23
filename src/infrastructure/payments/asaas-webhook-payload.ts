import type { z } from "zod";
import {
  paymentWebhookInputSchema,
  type PaymentWebhookInput,
} from "@/application/dtos/billing";
import { InvalidWebhookPayloadError } from "@/application/errors/application-error";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { readAsaasNetCents } from "./asaas-payment-mappers";

type CanonicalWebhookInput = z.input<typeof paymentWebhookInputSchema>;

// PAYMENT_CREATED confirms issuance only; it must never release the order.
const EVENT_MAP: Readonly<Record<string, PaymentWebhookInput["eventType"]>> = {
  PAYMENT_RECEIVED: "PAYMENT_CONFIRMED",
  PAYMENT_CONFIRMED: "PAYMENT_CONFIRMED",
  PAYMENT_REFUNDED: "PAYMENT_REFUNDED",
  PAYMENT_OVERDUE: "PAYMENT_FAILED",
  PAYMENT_DECLINED: "PAYMENT_FAILED",
  PAYMENT_CREDIT_CARD_CAPTURE_REFUSED: "PAYMENT_FAILED",
  PAYMENT_REPROVED_BY_RISK_ANALYSIS: "PAYMENT_FAILED",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  PAYMENT_CHARGEBACK_REQUESTED: "PAYMENT_CHARGEBACK_REQUESTED",
  PAYMENT_AWAITING_CHARGEBACK_REVERSAL: "PAYMENT_AWAITING_CHARGEBACK_REVERSAL",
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

/** Reads the notification timestamp, distinct from the charge and original payment dates. */
function readEventTimestamp(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const date = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)
    ? `${value.replace(" ", "T")}-03:00`
    : value.replace(" ", "T");
  if (!/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(date)) return undefined;
  const timestamp = Date.parse(date);
  if (!Number.isFinite(timestamp)) return undefined;
  return new Date(timestamp).toISOString();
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
      installmentId: parsed.data.installmentId,
      amountCents: parsed.data.amountCents,
      netCents: parsed.data.netCents,
      fundsReceived: parsed.data.fundsReceived,
      occurredAt: parsed.data.occurredAt.toISOString(),
      providerEventAt: parsed.data.providerEventAt?.toISOString() ?? parsed.data.occurredAt.toISOString(),
      paymentConfirmedAt: parsed.data.paymentConfirmedAt?.toISOString(),
      chargebackReversed: parsed.data.chargebackReversed,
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
    payment.confirmedDate ?? payment.paymentDate;
  if (
    rawOccurredAt !== undefined &&
    rawOccurredAt !== null &&
    typeof rawOccurredAt !== "string"
  ) {
    throw new InvalidWebhookPayloadError();
  }

  const providerEventAt = readEventTimestamp(payload.dateCreated);
  const chargeback = payment.chargeback;
  const installmentId = payment.billingType === "CREDIT_CARD" && typeof payment.installment === "string"
    ? payment.installment : undefined;
  return {
    gatewayEventId: id,
    eventType,
    gatewayPaymentId: payment.id,
    installmentId,
    amountCents: Math.round(value * CENTS_FACTOR),
    netCents: readAsaasNetCents(value, payment.netValue),
    fundsReceived: event === "PAYMENT_RECEIVED",
    occurredAt: providerEventAt ?? (
      eventType === "PAYMENT_REFUNDED" ? new Date().toISOString()
        : rawOccurredAt ?? new Date().toISOString()
    ),
    providerEventAt,
    paymentConfirmedAt: eventType === "PAYMENT_REFUNDED" ? rawOccurredAt ?? undefined : undefined,
    chargebackReversed: isRecord(chargeback) && chargeback.status === "REVERSED",
    orderId: externalReferenceOrderId(payment.externalReference),
    paymentMethod: mapPaymentMethod(payment.billingType),
  };
}
