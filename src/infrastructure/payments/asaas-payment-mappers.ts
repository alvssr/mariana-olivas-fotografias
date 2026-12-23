import { PaymentMethod } from "@/domain/enums/payment-method";
import type {
  ChargeResult,
  GatewayChargeStatus,
} from "@/application/ports/payment-gateway.port";
import type { AsaasPayment } from "./asaas-contracts";

const DEFAULT_CHARGE_STATUS: GatewayChargeStatus = "PENDING";

export function readAsaasNetCents(value: unknown, netValue: unknown): number | undefined {
  if (typeof value !== "number" || typeof netValue !== "number" ||
      !Number.isFinite(netValue) || netValue < 0 || netValue > value) return undefined;
  return Math.round(netValue * 100);
}

/** Código de cobrança Asaas correspondente a cada método de pagamento. */
export const BILLING_TYPE: Record<PaymentMethod, string> = {
  [PaymentMethod.PIX]: "PIX",
  [PaymentMethod.CREDIT_CARD]: "CREDIT_CARD",
  [PaymentMethod.DEBIT_CARD]: "DEBIT_CARD",
  [PaymentMethod.BOLETO]: "BOLETO",
};

const STATUS_MAP: Readonly<Record<string, GatewayChargeStatus>> = {
  RECEIVED: "PAID",
  CONFIRMED: "PAID",
  RECEIVED_IN_CASH: "PAID",
  PENDING: "PENDING",
  AWAITING_RISK_ANALYSIS: "PENDING",
  OVERDUE: "FAILED",
  DECLINED: "FAILED",
  FAILED: "FAILED",
};

/** Mapeia o status bruto do Asaas para o status canônico do gateway. */
export function mapGatewayStatus(
  rawStatus: string | undefined,
): GatewayChargeStatus {
  if (!rawStatus || !Object.hasOwn(STATUS_MAP, rawStatus)) {
    return DEFAULT_CHARGE_STATUS;
  }
  return STATUS_MAP[rawStatus];
}

/** Valida a resposta de cobrança e a converte no contrato do gateway. */
export function toChargeResult(payment: AsaasPayment | null): ChargeResult {
  if (typeof payment?.id !== "string" || !payment.id.trim()) {
    throw new Error("Resposta de cobrança incompleta no Asaas.");
  }
  return {
    externalId: payment.id,
    status: mapGatewayStatus(payment.status),
    rawStatus: payment.status,
  };
}
