import { PaymentMethod } from "@/domain/enums/payment-method";
import type {
  ChargeResult,
  CreateChargeInput,
  GatewayChargeStatus,
  PaymentGatewayPort,
  RefundInput,
} from "@/application/ports/payment-gateway.port";
import type { Env } from "@/infrastructure/config/env";

interface AsaasCustomer {
  id: string;
}

interface AsaasCustomerList {
  data?: AsaasCustomer[];
}

interface AsaasPayment {
  id: string;
  status?: string;
  invoiceUrl?: string;
}

interface AsaasRequestOptions {
  method?: "GET" | "POST";
  body?: unknown;
  idempotencyKey?: string;
}

const BILLING_TYPE: Record<PaymentMethod, string> = {
  [PaymentMethod.PIX]: "PIX",
  [PaymentMethod.CREDIT_CARD]: "CREDIT_CARD",
  [PaymentMethod.DEBIT_CARD]: "DEBIT_CARD",
  [PaymentMethod.BOLETO]: "BOLETO",
};

const STATUS_MAP: Record<string, GatewayChargeStatus> = {
  RECEIVED: "PAID",
  CONFIRMED: "PAID",
  RECEIVED_IN_CASH: "PAID",
  PENDING: "PENDING",
  AWAITING_RISK_ANALYSIS: "PENDING",
  OVERDUE: "FAILED",
  DECLINED: "FAILED",
  FAILED: "FAILED",
};

function toDecimal(cents: number): number {
  return Number((cents / 100).toFixed(2));
}

function dueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 3);
  return date.toISOString().slice(0, 10);
}

/**
 * Gateway Asaas via API REST. Toda escrita envia `Idempotency-Key` para que
 * retentativas não gerem cobrança/estorno duplicado (Kleppmann, DDIA —
 * idempotência). Erros nunca expõem payloads com dados pessoais nos logs.
 */
export class AsaasPaymentGateway implements PaymentGatewayPort {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(env: Env) {
    this.baseUrl = env.ASAAS_BASE_URL.replace(/\/$/, "");
    this.apiKey = env.ASAAS_API_KEY;
  }

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const customerId = await this.ensureCustomer(
      input.customerEmail,
      input.idempotencyKey,
    );

    const payment = await this.request<AsaasPayment>("/payments", {
      method: "POST",
      idempotencyKey: input.idempotencyKey,
      body: {
        customer: customerId,
        billingType: BILLING_TYPE[input.method],
        value: toDecimal(input.amountCents),
        dueDate: dueDate(),
        description: input.description,
        externalReference: input.orderId,
      },
    });

    return {
      externalId: payment.id,
      status: STATUS_MAP[payment.status ?? ""] ?? "PENDING",
      checkoutUrl: payment.invoiceUrl,
      rawStatus: payment.status,
    };
  }

  async refund(input: RefundInput): Promise<void> {
    await this.request<unknown>(
      `/payments/${encodeURIComponent(input.externalId)}/refund`,
      {
        method: "POST",
        idempotencyKey: `refund:${input.externalId}:${input.amountCents}`,
        body: { value: toDecimal(input.amountCents) },
      },
    );
  }

  private async ensureCustomer(
    email: string | undefined,
    idempotencyKey: string,
  ): Promise<string> {
    const target = email ?? "cliente@marianaolivas.local";
    const existing = await this.request<AsaasCustomerList>(
      `/customers?email=${encodeURIComponent(target)}`,
    );
    const found = existing.data?.[0];
    if (found) {
      return found.id;
    }

    const created = await this.request<AsaasCustomer>("/customers", {
      method: "POST",
      idempotencyKey: `${idempotencyKey}:customer`,
      body: {
        name: "Cliente Mariana Olivas Fotografias",
        email: target,
        notificationDisabled: true,
      },
    });
    return created.id;
  }

  private async request<T>(
    path: string,
    options: AsaasRequestOptions = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      access_token: this.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (options.idempotencyKey) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`Falha na comunicação com Asaas (HTTP ${response.status}).`);
    }

    return (await response.json()) as T;
  }
}
