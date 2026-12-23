import type { Env } from "@/infrastructure/config/env";
import {
  PaymentAmountMismatchError,
  PaymentCancellationUnconfirmedError,
  PaymentChargeNotCreatedError,
  PaymentReconciliationRequiredError,
} from "@/application/errors/application-error";
import type {
  ChargeReference,
  ChargeResult,
  CreateChargeInput,
  PaymentGatewayPort,
  RefundInput,
} from "@/application/ports/payment-gateway.port";
import type {
  AsaasCustomer,
  AsaasCustomerList,
  AsaasPayment,
  AsaasPaymentPage,
} from "./asaas-contracts";
import { AsaasHttpClient, AsaasHttpError } from "./asaas-http-client";
import {
  calculateDueDate,
  createIdempotencyKey,
  normalizePhone,
  onlyDigits,
  toDecimal,
} from "./asaas-normalizers";
import { BILLING_TYPE, toChargeResult } from "./asaas-payment-mappers";

const REJECTED_CHARGE_STATUSES = new Set([400, 401, 403, 422]);
const CANCELLABLE_STATUSES = new Set(["PENDING", "OVERDUE", "AWAITING_RISK_ANALYSIS"]);
const SETTLEMENT_STATUSES = new Set([
  "RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "REFUNDED", "REFUND_REQUESTED",
  "REFUND_IN_PROGRESS", "CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE",
  "AWAITING_CHARGEBACK_REVERSAL",
]);
const DEFAULT_CUSTOMER_EMAIL = "cliente@marianaolivas.local";
const DEFAULT_CUSTOMER_NAME = "Cliente Mariana Olivas Fotografias";
const LOOKUP_PAGE_LIMIT = "2";
const SHORT_PHONE_LENGTH = 10;
const MOBILE_PHONE_LENGTH = 11;

/**
 * Gateway Asaas via API REST. A aplicação reserva cada checkout e concilia
 * resultados ambíguos pela referência local do pedido.
 */
export class AsaasPaymentGateway implements PaymentGatewayPort {
  private readonly client: AsaasHttpClient;

  constructor(env: Env) {
    this.client = new AsaasHttpClient(
      env.ASAAS_BASE_URL.replace(/\/$/, ""),
      env.ASAAS_API_KEY,
    );
  }

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const customerId = await this.resolveCustomerId(input);
    const billingType = BILLING_TYPE[input.method];

    let payment: AsaasPayment | null;
    try {
      payment = await this.client.request<AsaasPayment | null>("/payments", {
        method: "POST",
        idempotencyKey: createIdempotencyKey(
          "pay",
          JSON.stringify([input.orderId, billingType, input.amountCents]),
        ),
        body: {
          customer: customerId,
          billingType,
          value: toDecimal(input.amountCents),
          dueDate: calculateDueDate(),
          description: input.description,
          externalReference: input.orderId,
        },
      });
    } catch (error) {
      if (
        error instanceof AsaasHttpError &&
        REJECTED_CHARGE_STATUSES.has(error.status)
      ) {
        throw new PaymentChargeNotCreatedError();
      }
      throw error;
    }
    return toChargeResult(payment);
  }

  async findCharge(reference: ChargeReference): Promise<ChargeResult | null> {
    const query = new URLSearchParams({
      externalReference: reference.orderId,
      limit: LOOKUP_PAGE_LIMIT,
    });
    const page = await this.client.request<AsaasPaymentPage | null>(
      `/payments?${query}`,
    );
    if (
      !page ||
      !Array.isArray(page.data) ||
      (page.hasMore !== undefined && typeof page.hasMore !== "boolean")
    ) {
      throw new Error("Resposta de consulta incompleta no Asaas.");
    }
    const { data, hasMore } = page;
    if (data.length === 0 && !hasMore) return null;

    const [payment] = data;
    if (
      data.length !== 1 ||
      hasMore ||
      payment?.externalReference !== reference.orderId
    ) {
      throw new Error("Referência de cobrança ambígua no Asaas.");
    }
    if (payment.value !== toDecimal(reference.amountCents)) {
      throw new PaymentAmountMismatchError();
    }
    return toChargeResult(payment);
  }

  /** Confirms deletion by ID, including when a prior DELETE lost its response. */
  async cancelCharge(externalId: string): Promise<void> {
    const path = `/payments/${encodeURIComponent(externalId)}`;
    const readPayment = async () => {
      const payment = await this.client.request<AsaasPayment | null>(path).catch(() => null);
      if (payment?.id !== externalId) throw new PaymentCancellationUnconfirmedError();
      if (payment.status && SETTLEMENT_STATUSES.has(payment.status)) {
        throw new PaymentReconciliationRequiredError();
      }
      return payment;
    };

    const payment = await readPayment();
    if (payment.deleted === true) return;
    if (!payment.status || !CANCELLABLE_STATUSES.has(payment.status)) {
      throw new PaymentCancellationUnconfirmedError();
    }
    const deleted = await this.client.request<AsaasPayment | null>(path, { method: "DELETE" })
      .catch(() => null);
    if (deleted?.id === externalId && deleted.deleted === true) return;
    if ((await readPayment()).deleted !== true) throw new PaymentCancellationUnconfirmedError();
  }

  async refund(input: RefundInput): Promise<void> {
    await this.client.request<unknown>(
      `/payments/${encodeURIComponent(input.externalId)}/refund`,
      {
        method: "POST",
        idempotencyKey: `refund:${input.externalId}:${input.amountCents}`,
        body: { value: toDecimal(input.amountCents) },
      },
    );
  }

  private async resolveCustomerId(input: CreateChargeInput): Promise<string> {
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
    return customerId;
  }

  private async ensureCustomer(input: CreateChargeInput): Promise<string> {
    const target = input.customerEmail ?? DEFAULT_CUSTOMER_EMAIL;
    const cpfCnpj = onlyDigits(input.cpfCnpj);
    const phone = normalizePhone(input.phone);
    const lookupPath = cpfCnpj
      ? `/customers?cpfCnpj=${encodeURIComponent(cpfCnpj)}`
      : `/customers?email=${encodeURIComponent(target)}`;
    const existing = await this.client.request<AsaasCustomerList>(lookupPath);
    const found = existing.data?.[0];
    if (found) return found.id;

    const customerIdentity = JSON.stringify([
      cpfCnpj ?? target.trim().toLowerCase(),
      phone ?? null,
    ]);
    const created = await this.client.request<AsaasCustomer>("/customers", {
      method: "POST",
      idempotencyKey: createIdempotencyKey("cust", customerIdentity),
      body: {
        name: input.customerName ?? DEFAULT_CUSTOMER_NAME,
        email: input.customerEmail,
        cpfCnpj,
        phone: phone?.length === SHORT_PHONE_LENGTH ? phone : undefined,
        mobilePhone: phone?.length === MOBILE_PHONE_LENGTH ? phone : undefined,
        notificationDisabled: true,
      },
    });
    return created.id;
  }
}
