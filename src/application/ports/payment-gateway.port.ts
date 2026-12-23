import type { PaymentMethod } from "@/domain/enums/payment-method";

export type GatewayChargeStatus = "PENDING" | "PAID" | "FAILED";

export interface CreateChargeInput {
  orderId: string;
  amountCents: number;
  method: PaymentMethod;
  description: string;
  phone?: string;
  cpfCnpj?: string;
  customerName?: string;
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

export type ChargeReference = Pick<CreateChargeInput, "orderId" | "amountCents">;

/**
 * Gateway de pagamentos. Uma criação de resultado incerto é conciliada
 * pela referência do pedido antes de qualquer nova tentativa de escrita.
 */
export interface PaymentGatewayPort {
  createCharge(input: CreateChargeInput): Promise<ChargeResult>;
  findCharge(reference: ChargeReference): Promise<ChargeResult | null>;
  /** Resolves only after the provider confirms removal of an unpaid charge. */
  cancelCharge(externalId: string): Promise<void>;
  refund(input: RefundInput): Promise<void>;
}
