import type { PaymentMethod } from "@/domain/enums/payment-method";

export type GatewayChargeStatus = "PENDING" | "PAID" | "FAILED";

export interface CreateChargeInput {
  orderId: string;
  amountCents: number;
  method: PaymentMethod;
  description: string;
  customerEmail?: string;
  idempotencyKey: string;
}

export interface ChargeResult {
  externalId: string;
  status: GatewayChargeStatus;
  checkoutUrl?: string;
  rawStatus?: string;
}

export interface RefundInput {
  externalId: string;
  amountCents: number;
}

/**
 * Gateway de pagamentos (Asaas). Chamadas são idempotentes por
 * `idempotencyKey` para evitar cobrança duplicada em retentativas.
 */
export interface PaymentGatewayPort {
  createCharge(input: CreateChargeInput): Promise<ChargeResult>;
  refund(input: RefundInput): Promise<void>;
}
