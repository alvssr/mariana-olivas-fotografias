import { timingSafeEqual } from "node:crypto";
import type { z } from "zod";
import {
  paymentWebhookInputSchema,
  type PaymentWebhookInput,
} from "@/application/dtos/billing";
import { PaymentMethod } from "@/domain/enums/payment-method";
import type { PaymentWebhookMapperPort } from "@/application/ports/payment-webhook-mapper.port";
import type { WebhookVerifierPort } from "@/application/ports/webhook-verifier.port";

const HEADER = "asaas-access-token";

interface AsaasWebhookPayment {
  id?: string;
  value?: number;
  externalReference?: string | null;
  billingType?: string;
  paymentDate?: string;
  confirmedDate?: string;
  dateCreated?: string;
}

interface AsaasWebhookPayload {
  id?: string;
  event?: string;
  payment?: AsaasWebhookPayment;
}

type CanonicalWebhookInput = z.input<typeof paymentWebhookInputSchema>;

const EVENT_MAP: Record<
  string,
  PaymentWebhookInput["eventType"] | undefined
> = {
  PAYMENT_RECEIVED: "PAYMENT_CONFIRMED",
  PAYMENT_CONFIRMED: "PAYMENT_CONFIRMED",
  PAYMENT_REFUNDED: "PAYMENT_REFUNDED",
  PAYMENT_OVERDUE: "PAYMENT_FAILED",
  PAYMENT_DECLINED: "PAYMENT_FAILED",
  PAYMENT_FAILED: "PAYMENT_FAILED",
  PAYMENT_CHARGEBACK_REQUESTED: "PAYMENT_FAILED",
};

const METHOD_MAP: Record<string, PaymentMethod | undefined> = {
  PIX: PaymentMethod.PIX,
  CREDIT_CARD: PaymentMethod.CREDIT_CARD,
  DEBIT_CARD: PaymentMethod.DEBIT_CARD,
  BOLETO: PaymentMethod.BOLETO,
};

/**
 * Asaas autentica webhooks pelo header `asaas-access-token`. A comparação é
 * feita em tempo constante para evitar timing attacks (OWASP ASVS).
 */
export class AsaasWebhookVerifier implements WebhookVerifierPort {
  private readonly secret: Buffer;

  constructor(secret: string) {
    this.secret = Buffer.from(secret, "utf8");
  }

  async verify(input: {
    rawBody: string;
    headers: Record<string, string>;
  }): Promise<boolean> {
    void input.rawBody;
    const received = input.headers[HEADER];
    if (!received) {
      return false;
    }
    const receivedBuffer = Buffer.from(received, "utf8");
    return (
      receivedBuffer.length === this.secret.length &&
      timingSafeEqual(receivedBuffer, this.secret)
    );
  }
}

/**
 * Normaliza o payload do Asaas para o DTO canônico da aplicação. Eventos não
 * suportados retornam `null` (a rota responde 200 para evitar retentativas
 * infinitas do provedor).
 */
export class AsaasWebhookPayloadMapper implements PaymentWebhookMapperPort {
  normalize(payload: unknown): unknown | null {
    return normalizeWebhookPayload(payload);
  }
}

export function normalizeWebhookPayload(
  payload: unknown,
): CanonicalWebhookInput | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  if (
    typeof record.gatewayEventId === "string" &&
    typeof record.gatewayPaymentId === "string" &&
    typeof record.eventType === "string"
  ) {
    return record as CanonicalWebhookInput;
  }

  const asaas = payload as AsaasWebhookPayload;
  const payment = asaas.payment;
  if (!asaas.id || !asaas.event || !payment?.id) {
    return null;
  }

  const eventType = EVENT_MAP[asaas.event];
  if (!eventType) {
    return null;
  }

  const value = Number(payment.value);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }

  const orderId =
    payment.externalReference &&
    payment.externalReference.length <= 128
      ? payment.externalReference
      : undefined;

  return {
    gatewayEventId: asaas.id,
    eventType,
    gatewayPaymentId: payment.id,
    amountCents: Math.round(value * 100),
    occurredAt:
      payment.confirmedDate ??
      payment.paymentDate ??
      payment.dateCreated ??
      new Date().toISOString(),
    orderId,
    paymentMethod: payment.billingType
      ? METHOD_MAP[payment.billingType]
      : undefined,
  };
}
