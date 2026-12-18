import { createHash } from "node:crypto";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { PaymentAmountMismatchError, PaymentChargeNotCreatedError } from "@/application/errors/application-error";
import type {
  ChargeReference,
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
  value?: number;
  externalReference?: string | null;
  status?: string;
  invoiceUrl?: string;
}

const REQUEST_TIMEOUT_MS = 8_000;

class AsaasHttpError extends Error {
  constructor(readonly status: number) {
    super(`Falha na comunicação com Asaas (HTTP ${status}).`);
  }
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

function idempotencyKey(prefix: "cust" | "pay", value: string): string {
  const digest = createHash("sha256").update(value).digest("hex").slice(0, 32);
  return `${prefix}_${digest}`;
}

function onlyDigits(value: string | undefined): string | undefined {
  const normalized = value?.replace(/\D/g, "");
  return normalized || undefined;
}

function normalizePhone(value: string | undefined): string | undefined {
  const digits = onlyDigits(value);
  if (digits?.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return digits.slice(2);
  }
  return digits;
}

function dueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + 3);
  return date.toISOString().slice(0, 10);
}

/**
 * Gateway Asaas via API REST. A aplicação reserva cada checkout e concilia
 * resultados ambíguos pela referência local do pedido.
 */
export class AsaasPaymentGateway implements PaymentGatewayPort {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(env: Env) {
    this.baseUrl = env.ASAAS_BASE_URL.replace(/\/$/, "");
    this.apiKey = env.ASAAS_API_KEY;
  }

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    let customerId: string;
    try {
      customerId = await this.ensureCustomer(input);
    } catch {
      // Nenhum POST de cobrança foi iniciado.
      throw new PaymentChargeNotCreatedError();
    }

    if (typeof customerId !== "string" || !customerId.trim()) {
      throw new PaymentChargeNotCreatedError();
    }

    let payment: AsaasPayment | null;
    try {
      const billingType = BILLING_TYPE[input.method];
      payment = await this.request<AsaasPayment | null>("/payments", {
        method: "POST",
        idempotencyKey: idempotencyKey(
          "pay",
          JSON.stringify([input.orderId, billingType, input.amountCents]),
        ),
        body: {
          customer: customerId,
          billingType,
          value: toDecimal(input.amountCents),
          dueDate: dueDate(),
          description: input.description,
          externalReference: input.orderId,
        },
      });
    } catch (error) {
      if (error instanceof AsaasHttpError && [400, 401, 403, 422].includes(error.status)) {
        throw new PaymentChargeNotCreatedError();
      }
      throw error;
    }
    return this.toChargeResult(payment);
  }

  async findCharge(reference: ChargeReference): Promise<ChargeResult | null> {
    const query = new URLSearchParams({ externalReference: reference.orderId, limit: "2" });
    const page = await this.request<{
      data?: AsaasPayment[];
      hasMore?: boolean;
    } | null>(`/payments?${query}`);
    if (!page || !Array.isArray(page.data) ||
      (page.hasMore !== undefined && typeof page.hasMore !== "boolean")) {
      throw new Error("Resposta de consulta incompleta no Asaas.");
    }
    const { data, hasMore } = page;
    if (data.length === 0 && !hasMore) return null;
    const [payment] = data;
    if (data.length !== 1 || hasMore || payment?.externalReference !== reference.orderId) {
      throw new Error("Referência de cobrança ambígua no Asaas.");
    }
    if (payment.value !== toDecimal(reference.amountCents)) {
      throw new PaymentAmountMismatchError();
    }
    return this.toChargeResult(payment);
  }

  private toChargeResult(payment: AsaasPayment | null): ChargeResult {
    if (typeof payment?.id !== "string" || !payment.id.trim()) {
      throw new Error("Resposta de cobrança incompleta no Asaas.");
    }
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
    input: CreateChargeInput,
  ): Promise<string> {
    const target = input.customerEmail ?? "cliente@marianaolivas.local";
    const cpfCnpj = onlyDigits(input.cpfCnpj);
    const phone = normalizePhone(input.phone);
    const existing = await this.request<AsaasCustomerList>(
      cpfCnpj ? `/customers?cpfCnpj=${encodeURIComponent(cpfCnpj)}` : `/customers?email=${encodeURIComponent(target)}`,
    );
    const found = existing.data?.[0];
    if (found) {
      return found.id;
    }

    const customerIdentity = JSON.stringify([
      cpfCnpj ?? target.trim().toLowerCase(),
      phone ?? null,
    ]);
    const created = await this.request<AsaasCustomer>("/customers", {
      method: "POST",
      idempotencyKey: idempotencyKey("cust", customerIdentity),
      body: {
        name: "Cliente Mariana Olivas Fotografias",
        email: input.customerEmail,
        cpfCnpj,
        phone: phone?.length === 10 ? phone : undefined,
        mobilePhone: phone?.length === 11 ? phone : undefined,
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
      "User-Agent": "MarianaOlivasFotografias/1.0",
      access_token: this.apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (options.idempotencyKey) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }

    const resource = path.startsWith("/customers") ? "customers" : "payments";
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).catch((error: unknown) => {
      console.error("asaas.request_failed", { resource, method: options.method ?? "GET", code: "transport_error" });
      throw error;
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const code = payload?.errors?.[0]?.code;
      const knownCodes = ["invalid_object", "invalid_customer", "invalid_environment", "invalid_access_token", "invalid_action"];
      console.error("asaas.request_failed", {
        resource,
        method: options.method ?? "GET",
        status: response.status,
        code: knownCodes.includes(code) ? code : "provider_error",
      });
      throw new AsaasHttpError(response.status);
    }

    return (await response.json()) as T;
  }
}
