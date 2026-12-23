import type { Env } from "@/infrastructure/config/env";
import { createHmac } from "node:crypto";
import {
  CardDeclinedError,
  PaymentAmountMismatchError,
  PaymentCancellationUnconfirmedError,
  PaymentChargeNotCreatedError,
  PaymentReconciliationRequiredError,
} from "@/application/errors/application-error";
import { z } from "zod";
import { checkoutPaymentSchema, type CheckoutPayment } from "@/application/dtos/checkout-payment";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { Phone } from "@/domain/value-objects/phone";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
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
import { BILLING_TYPE, readAsaasNetCents, toChargeResult } from "./asaas-payment-mappers";

const REJECTED_CHARGE_STATUSES = new Set([400, 401, 403, 422]);
const CANCELLABLE_STATUSES = new Set(["PENDING", "OVERDUE", "AWAITING_RISK_ANALYSIS"]);
const SETTLEMENT_STATUSES = new Set([
  "RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH", "REFUNDED", "REFUND_REQUESTED",
  "REFUND_IN_PROGRESS", "CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE",
  "AWAITING_CHARGEBACK_REVERSAL",
]);
const DEFAULT_CUSTOMER_EMAIL = "cliente@marianaolivas.local";
const DEFAULT_CUSTOMER_NAME = "Cliente Mariana Olivas Fotografias";
const LOOKUP_PAGE_LIMIT = "25";
const CARD_TIMEOUT_MS = 60_000;
const INSTALLMENT_PREFIX = "installment:";
const SHORT_PHONE_LENGTH = 10;
const MOBILE_PHONE_LENGTH = 11;
const PERCENTAGE_SCALE = 1_000_000;
const creditCardSimulation = z.object({
  creditCard: z.object({ netValue: z.number(), feePercentage: z.number().min(0).lt(100) }),
});

/**
 * Gateway Asaas via API REST. A aplicação reserva cada checkout e concilia
 * resultados ambíguos pela referência local do pedido.
 */
export class AsaasPaymentGateway implements PaymentGatewayPort {
  private readonly client: AsaasHttpClient;

  constructor(private readonly env: Env, private readonly unitOfWork?: UnitOfWorkPort) {
    this.client = new AsaasHttpClient(
      env.ASAAS_BASE_URL.replace(/\/$/, ""),
      env.ASAAS_API_KEY,
    );
  }

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    const card = input.card;
    if (input.method === PaymentMethod.CREDIT_CARD && !card) {
      throw new PaymentChargeNotCreatedError("Informe os dados do cartão para pagar.");
    }
    if (input.method === PaymentMethod.DEBIT_CARD) {
      throw new PaymentChargeNotCreatedError("Escolha Pix, boleto ou cartão de crédito.");
    }
    const installments = card?.installments ?? 1;
    const customerId = await this.resolveCustomerId(input);
    const billingType = BILLING_TYPE[input.method];
    const evenlyDivisible = input.amountCents % installments === 0;

    let payment: AsaasPayment | null;
    try {
      payment = await this.client.request<AsaasPayment | null>("/payments", {
        method: "POST",
        idempotencyKey: createIdempotencyKey(
          "pay",
          JSON.stringify([input.orderId, billingType, input.amountCents, input.idempotencyKey]),
        ),
        timeoutMs: card ? CARD_TIMEOUT_MS : undefined,
        body: {
          customer: customerId,
          billingType,
          ...(installments === 1 ? { value: toDecimal(input.amountCents) } : {
            installmentCount: installments,
            ...(evenlyDivisible ? { installmentValue: toDecimal(input.amountCents / installments) } :
              { totalValue: toDecimal(input.amountCents) }),
          }),
          dueDate: calculateDueDate(),
          description: input.description,
          externalReference: input.orderId,
          ...(card ? {
            creditCard: {
              holderName: card.holderName, number: card.number,
              expiryMonth: card.expiryMonth, expiryYear: card.expiryYear, ccv: card.ccv,
            },
            creditCardHolderInfo: {
              name: card.holderName, email: input.customerEmail, cpfCnpj: input.cpfCnpj,
              postalCode: card.postalCode, addressNumber: card.addressNumber,
              phone: normalizePhone(input.phone),
            },
            remoteIp: card.remoteIp,
          } : {}),
        },
      });
    } catch (error) {
      if (
        error instanceof AsaasHttpError &&
        REJECTED_CHARGE_STATUSES.has(error.status)
      ) {
        if (card && error.codes.some((code) => ["invalid_creditCard", "invalid_creditCardHolderInfo"].includes(code))) {
          throw new CardDeclinedError();
        }
        throw new PaymentChargeNotCreatedError();
      }
      throw error;
    }
    if (installments > 1) {
      if (!payment?.installment) throw new Error("Parcelamento não identificado no Asaas.");
      return this.readInstallment(payment.installment, { ...input, eventPaymentId: payment.id }, installments);
    }
    return toChargeResult(payment);
  }

  async findCharge(reference: ChargeReference): Promise<ChargeResult | null> {
    if (reference.installmentId) return this.readInstallment(reference.installmentId, reference);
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
    if (payment?.externalReference === reference.orderId && payment.installment && !hasMore &&
        data.every((entry) => entry?.installment === payment.installment)) {
      return this.readInstallment(payment.installment, reference);
    }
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

  /** A parcela individual não representa o total autorizado do pedido. */
  private async readInstallment(id: string, reference: ChargeReference, expectedCount?: number): Promise<ChargeResult> {
    const page = await this.client.request<AsaasPaymentPage>(`/installments/${encodeURIComponent(id)}/payments?limit=25`);
    const payments = page?.data;
    if (!Array.isArray(payments) || payments.length < 2 || page.hasMore !== false ||
        (expectedCount !== undefined && payments.length !== expectedCount) ||
        new Set(payments.map((payment) => payment?.id)).size !== payments.length ||
        payments.some((payment) => !payment?.id || payment.installment !== id ||
          payment.externalReference !== reference.orderId || payment.billingType !== "CREDIT_CARD" ||
          typeof payment.value !== "number" || !Number.isFinite(payment.value) || payment.value <= 0) ||
        (reference.eventPaymentId && !payments.some(({ id }) => id === reference.eventPaymentId))) {
      throw new PaymentReconciliationRequiredError();
    }
    const amount = payments.reduce((sum, payment) => sum + Math.round(payment.value! * 100), 0);
    if (amount !== reference.amountCents) throw new PaymentAmountMismatchError();
    const refunds = payments.filter(({ status }) => status === "REFUNDED").length;
    const netAmounts = payments.map(({ value, netValue }) => readAsaasNetCents(value, netValue));
    return {
      externalId: `${INSTALLMENT_PREFIX}${id}`,
      status: payments.every((payment) => toChargeResult(payment).status === "PAID") ? "PAID" : "PENDING",
      installmentRefund: refunds === 0 ? undefined : refunds === payments.length ? "FULL" : "PARTIAL",
      netCents: netAmounts.every((net) => net !== undefined) ? netAmounts.reduce((sum, net) => sum + net, 0) : undefined,
    };
  }

  async readPaymentDetails(externalId: string, method: PaymentMethod): Promise<CheckoutPayment | undefined> {
    const path = `/payments/${encodeURIComponent(externalId)}`;
    if (method === PaymentMethod.PIX) {
      const pix = z.object({
        encodedImage: z.string(),
        payload: z.string(),
        expirationDate: z.string(),
      }).parse(await this.client.request<unknown>(`${path}/pixQrCode`));
      // Timestamps without an offset use Brasília time in the Asaas API.
      const rawExpiration = pix.expirationDate.replace(" ", "T");
      const expirationDate = /(?:Z|[+-]\d{2}:\d{2})$/.test(rawExpiration) ? rawExpiration : `${rawExpiration}-03:00`;
      return checkoutPaymentSchema.parse({ ...pix, method, expirationDate });
    }
    if (method !== PaymentMethod.BOLETO) return;

    const payment = await this.client.request<AsaasPayment>(path);
    if (payment.id !== externalId) throw new PaymentReconciliationRequiredError();
    const identification = z.object({
      identificationField: z.string(),
      barCode: z.string(),
    }).parse(await this.client.request<unknown>(`${path}/identificationField`));
    return checkoutPaymentSchema.parse({
      method, ...identification, dueDate: payment.dueDate, bankSlipUrl: payment.bankSlipUrl ?? undefined,
    });
  }

  /** Gross up the price, then confirm the net with Asaas (including rounding/flat fees). */
  async quoteInstallmentTotal(baseCents: number, installments: number): Promise<number> {
    const simulate = async (amount: number) => {
      const response = await this.client.request<unknown>("/payments/simulate", {
        method: "POST", body: { value: toDecimal(amount), installmentCount: installments, billingTypes: ["CREDIT_CARD"] },
      });
      const { netValue, feePercentage } = creditCardSimulation.parse(response).creditCard;
      return {
        netCents: Math.round(netValue * 100),
        netRate: PERCENTAGE_SCALE - Math.round(feePercentage * (PERCENTAGE_SCALE / 100)),
      };
    };

    let amount = baseCents;
    for (let attempt = 0; attempt < 3; attempt++) {
      const { netCents, netRate } = await simulate(amount);
      if (netCents > amount || netRate <= 0) break;
      if (netCents >= baseCents) return amount;
      amount += Math.ceil((baseCents - netCents) * PERCENTAGE_SCALE / netRate);
      if (!Number.isSafeInteger(amount) || amount > 1_000_000_000) break;
    }
    throw new Error("Simulação do parcelamento indisponível.");
  }

  /** Legacy purchases have no phone snapshot: only use a verified order/customer match. */
  async findOrderBuyerPhone(orderId: string, externalId: string, email: string): Promise<string | undefined> {
    if (externalId.startsWith(INSTALLMENT_PREFIX)) return;
    const payment = await this.client.request<AsaasPayment>(`/payments/${encodeURIComponent(externalId)}`);
    if (payment.id !== externalId || payment.externalReference !== orderId || !payment.customer) return;

    const customer = await this.client.request<AsaasCustomer>(`/customers/${encodeURIComponent(payment.customer)}`);
    const phone = customer.mobilePhone || customer.phone;
    if (phone && customer.id === payment.customer && !customer.deleted &&
        customer.email?.trim().toLowerCase() === email.trim().toLowerCase()) {
      return Phone.create(phone).value;
    }
  }

  /** Confirms deletion by ID, including when a prior DELETE lost its response. */
  async cancelCharge(externalId: string): Promise<void> {
    if (externalId.startsWith(INSTALLMENT_PREFIX)) {
      const id = externalId.slice(INSTALLMENT_PREFIX.length);
      const deleted = await this.client.request<AsaasPayment>(`/installments/${encodeURIComponent(id)}`, { method: "DELETE" })
        .catch(() => null);
      if (deleted?.id !== id || deleted.deleted !== true) throw new PaymentCancellationUnconfirmedError();
      return;
    }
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
    if (input.externalId.startsWith(INSTALLMENT_PREFIX)) throw new PaymentReconciliationRequiredError();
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
      const scope = "asaas-customer";
      const identity = onlyDigits(input.cpfCnpj) ?? (input.customerEmail ?? DEFAULT_CUSTOMER_EMAIL).trim().toLowerCase();
      // Key the lookup without persisting enumerable tax IDs or mixing accounts.
      const key = createHmac("sha256", this.env.ASAAS_API_KEY).update(this.env.ASAAS_BASE_URL).update("\0").update(identity).digest("hex");
      customerId = this.unitOfWork ? await this.unitOfWork.run(async ({ idempotency }) => {
        if (!await idempotency.tryLock(scope, key)) throw new PaymentChargeNotCreatedError();
        const stored = await idempotency.get<{ asaasCustomerId: string }>(scope, key);
        if (stored) {
          const existing = await this.client.request<AsaasCustomer>(`/customers/${encodeURIComponent(stored.asaasCustomerId)}`)
            .catch((error: unknown) => {
              if (error instanceof AsaasHttpError && error.status === 404) return null;
              throw error;
            });
          if (existing?.id === stored.asaasCustomerId && !existing.deleted) {
            this.checkCustomerEmail(existing, input.customerEmail);
            return existing.id;
          }
        }
        const asaasCustomerId = await this.ensureCustomer(input);
        if (asaasCustomerId?.trim()) await idempotency.set(scope, key, { asaasCustomerId });
        return asaasCustomerId;
      }) : await this.ensureCustomer(input);
    } catch (error) {
      // Nenhum POST de cobrança foi iniciado.
      if (error instanceof PaymentChargeNotCreatedError) throw error;
      throw new PaymentChargeNotCreatedError();
    }
    if (typeof customerId !== "string" || !customerId.trim()) {
      throw new PaymentChargeNotCreatedError();
    }
    return customerId;
  }

  private async ensureCustomer(input: CreateChargeInput): Promise<string> {
    const target = (input.customerEmail ?? DEFAULT_CUSTOMER_EMAIL).trim().toLowerCase();
    const cpfCnpj = onlyDigits(input.cpfCnpj);
    const phone = normalizePhone(input.phone);
    const lookupPath = cpfCnpj
      ? `/customers?cpfCnpj=${encodeURIComponent(cpfCnpj)}`
      : `/customers?email=${encodeURIComponent(target)}`;
    const existing = await this.client.request<AsaasCustomerList>(lookupPath);
    if (!Array.isArray(existing?.data)) throw new Error("Resposta de clientes incompleta no Asaas.");
    const active = existing.data.filter((customer) => !customer.deleted);
    const found = active.find((customer) => customer.email?.trim().toLowerCase() === target) ?? active[0];
    if (found) {
      this.checkCustomerEmail(found, input.customerEmail);
      return found.id;
    }
    if (!cpfCnpj && this.unitOfWork) throw new PaymentChargeNotCreatedError("Informe o CPF ou CNPJ do pagador.");

    const customerIdentity = JSON.stringify([
      cpfCnpj ?? target.trim().toLowerCase(),
    ]);
    const created = await this.client.request<AsaasCustomer>("/customers", {
      method: "POST",
      idempotencyKey: createIdempotencyKey("cust", customerIdentity),
      body: {
        name: input.customerName ?? DEFAULT_CUSTOMER_NAME,
        email: input.customerEmail ? target : undefined,
        cpfCnpj,
        phone: phone?.length === SHORT_PHONE_LENGTH ? phone : undefined,
        mobilePhone: phone?.length === MOBILE_PHONE_LENGTH ? phone : undefined,
        externalReference: input.orderId,
        notificationDisabled: true,
      },
    });
    return created.id;
  }

  private checkCustomerEmail(customer: AsaasCustomer, email?: string): void {
    // Avoid delivering a new bill through a stored customer profile for another contact.
    if (email && customer.email && email.trim().toLowerCase() !== customer.email.trim().toLowerCase()) {
      throw new PaymentChargeNotCreatedError("Confira o CPF/CNPJ e o e-mail do pagador ou fale com o estúdio.");
    }
  }
}
