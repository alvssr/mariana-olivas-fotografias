import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentMethod } from "@/domain/enums/payment-method";
import type { Env } from "@/infrastructure/config/env";
import { AsaasPaymentGateway } from "@/infrastructure/payments/asaas-payment-gateway";
import { testCard, testClientIp, testPayer } from "../../support/checkout-payment";
import { createHarness } from "../../support/in-memory";

const gateway = new AsaasPaymentGateway({
  ASAAS_BASE_URL: "https://api-sandbox.asaas.com/v3",
  ASAAS_API_KEY: "test-api-key",
} as Env);
const charge = {
  orderId: "order-1", amountCents: 5000, method: PaymentMethod.PIX,
  description: "Sinal", idempotencyKey: "order-1",
};
const savedCustomer = { id: "cus_saved", email: testPayer.customerEmail, cpfCnpj: testPayer.cpfCnpj };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("gateway Asaas em retentativas", () => {
  it("usa prazo nas chamadas e preserva a referência estável do pedido", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: "customer-1" }] }))
      .mockResolvedValueOnce(Response.json({ id: "pay-1" }));
    vi.stubGlobal("fetch", fetch);

    expect(await gateway.createCharge(charge)).toMatchObject({ externalId: "pay-1" });
    const [, request] = fetch.mock.calls[1]!;
    expect(request.signal).toBeInstanceOf(AbortSignal);
    expect(request.headers["Idempotency-Key"]).toMatch(/^pay_[a-f0-9]{32}$/);
    expect(request.headers["Idempotency-Key"].length).toBeLessThanOrEqual(48);
    expect(JSON.parse(request.body)).toMatchObject({ externalReference: charge.orderId, value: 50 });
  });

  it("recupera uma cobrança pelo externalReference sem reenviar o POST", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({
      data: [{ id: "pay-1", externalReference: charge.orderId, value: 50, invoiceUrl: "https://asaas.test/pay-1" }],
    }));
    vi.stubGlobal("fetch", fetch);

    expect(await gateway.findCharge(charge)).toMatchObject({ externalId: "pay-1" });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("externalReference=order-1"),
      expect.objectContaining({ method: "GET", signal: expect.any(AbortSignal) }),
    );
  });

  it("recusa conciliação com valor divergente", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      data: [{ id: "pay-1", externalReference: charge.orderId, value: 10 }],
    })));
    await expect(gateway.findCharge(charge)).rejects.toMatchObject({ code: "PAYMENT_AMOUNT_MISMATCH" });
  });

  it.each([
    [400, "PAYMENT_CHARGE_NOT_CREATED"],
    [504, undefined],
  ] as const)("distingue a rejeição HTTP %d de uma resposta ambígua", async (status, code) => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: "customer-1" }] }))
      .mockResolvedValueOnce(new Response(null, { status })));

    await expect(gateway.createCharge(charge)).rejects.toMatchObject(
      code ? { code } : { status },
    );
  });
});

describe("contratos e falhas do gateway Asaas", () => {
  it("confirma cancelamento somente com a exclusão do ID solicitado", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: "pay-1", status: "PENDING", deleted: false }))
      .mockResolvedValueOnce(Response.json({ id: "wrong-id", deleted: true }))
      .mockResolvedValueOnce(Response.json({ id: "pay-1", status: "PENDING", deleted: false }));
    vi.stubGlobal("fetch", fetch);
    await expect(gateway.cancelCharge("pay-1")).rejects.toMatchObject({ code: "PAYMENT_CANCELLATION_UNCONFIRMED" });
    expect(fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(/\/payments\/pay-1$/), expect.objectContaining({ method: "DELETE" }));
  });

  it.each([
    [{ id: "pay-1", deleted: true }, undefined],
    [{ id: "pay-1", status: "CONFIRMED" }, "PAYMENT_RECONCILIATION_REQUIRED"],
  ] as const)("reconcilia o estado após perder a resposta de cancelamento (%o)", async (current, code) => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ id: "pay-1", status: "PENDING" }))
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(Response.json(current));
    vi.stubGlobal("fetch", fetch);
    if (code) {
      await expect(gateway.cancelCharge("pay-1")).rejects.toMatchObject({ code });
    } else {
      await expect(gateway.cancelCharge("pay-1")).resolves.toBeUndefined();
    }
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("assina a criação do cliente e a cobrança com chaves de idempotência distintas", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ id: "customer-1" }))
      .mockResolvedValueOnce(Response.json({ id: "pay-1", status: "CONFIRMED" }));
    vi.stubGlobal("fetch", fetch);
    const input = {
      ...charge, cpfCnpj: "000.000.000-00", phone: "+55 (11) 98765-4321",
      customerName: "Ana Olivas", customerEmail: "buyer+studio@example.test", idempotencyKey: "operation-1",
    };

    await expect(gateway.createCharge(input)).resolves.toMatchObject({ externalId: "pay-1", status: "PAID" });
    expect(fetch).toHaveBeenNthCalledWith(1,
      "https://api-sandbox.asaas.com/v3/customers?cpfCnpj=00000000000&email=buyer%2Bstudio%40example.test",
      expect.objectContaining({ method: "GET" }));
    expect(fetch).toHaveBeenNthCalledWith(2, "https://api-sandbox.asaas.com/v3/customers", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({
        "Idempotency-Key": expect.stringMatching(/^cust_[a-f0-9]{32}$/),
        "User-Agent": "MarianaOlivasFotografias/1.0",
      }),
    }));
    expect(fetch).toHaveBeenNthCalledWith(3, "https://api-sandbox.asaas.com/v3/payments", expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({
        "Idempotency-Key": expect.stringMatching(/^pay_[a-f0-9]{32}$/),
        "User-Agent": "MarianaOlivasFotografias/1.0",
      }),
    }));
    expect(fetch.mock.calls[1]![1].headers["Idempotency-Key"].length).toBeLessThanOrEqual(48);
    expect(fetch.mock.calls[2]![1].headers["Idempotency-Key"].length).toBeLessThanOrEqual(48);
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toMatchObject({
      cpfCnpj: "00000000000", mobilePhone: "11987654321",
      name: input.customerName, email: input.customerEmail,
    });
    expect(JSON.parse(fetch.mock.calls[2]![1].body)).toMatchObject({ customer: "customer-1" });
  });

  it("usa uma chave determinística diferente ao alternar Pix e cartão no mesmo pedido", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: "customer-1" }] }))
      .mockResolvedValueOnce(Response.json({ id: "pix-1" }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: "customer-1" }] }))
      .mockResolvedValueOnce(Response.json({ id: "pix-1" }))
      .mockResolvedValueOnce(Response.json({ data: [savedCustomer] }))
      .mockResolvedValueOnce(Response.json({ id: "card-1" }));
    vi.stubGlobal("fetch", fetch);

    await gateway.createCharge({ ...charge, idempotencyKey: "checkout-attempt-1" });
    await gateway.createCharge({ ...charge, idempotencyKey: "checkout-attempt-1" });
    await gateway.createCharge({
      ...charge,
      ...testPayer,
      card: { ...testCard, remoteIp: testClientIp },
      method: PaymentMethod.CREDIT_CARD,
      idempotencyKey: "checkout-attempt-1",
    });

    const pixRequest = fetch.mock.calls[1]![1];
    const repeatedPixRequest = fetch.mock.calls[3]![1];
    const cardRequest = fetch.mock.calls[5]![1];
    const pixKey = pixRequest.headers["Idempotency-Key"];
    const repeatedPixKey = repeatedPixRequest.headers["Idempotency-Key"];
    const cardKey = cardRequest.headers["Idempotency-Key"];
    expect(pixKey).toMatch(/^pay_[a-f0-9]{32}$/);
    expect(cardKey).toMatch(/^pay_[a-f0-9]{32}$/);
    expect(repeatedPixKey).toBe(pixKey);
    expect(pixKey).not.toBe(cardKey);
    expect(pixKey.length).toBeLessThanOrEqual(48);
    expect(cardKey.length).toBeLessThanOrEqual(48);
    expect(JSON.parse(pixRequest.body)).toMatchObject({ billingType: "PIX", value: 50 });
    expect(JSON.parse(cardRequest.body)).toMatchObject({ billingType: "CREDIT_CARD", value: 50 });
  });

  it("retorna null ao consultar uma página vazia sem próximas cobranças", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ data: [], hasMore: false }));
    vi.stubGlobal("fetch", fetch);
    await expect(gateway.findCharge(charge)).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      "https://api-sandbox.asaas.com/v3/payments?externalReference=order-1&limit=25",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("propaga o status HTTP da consulta sem expor o corpo enviado pelo gateway", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("detalhes internos do gateway", { status: 503 })));

    await expect(gateway.findCharge(charge)).rejects.toMatchObject({
      status: 503,
      message: "Falha na comunicação com Asaas (HTTP 503).",
    });
  });

  it("propaga o timeout da consulta em vez de responder que a cobrança está ausente", async () => {
    const controller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(controller.signal);
    const fetch = vi.fn((_url: string, request: RequestInit) => new Promise<Response>((_, reject) => {
      request.signal!.addEventListener("abort", () => reject(request.signal!.reason), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);

    const result = gateway.findCharge(charge);
    const failure = new DOMException("Tempo limite excedido", "TimeoutError");
    controller.abort(failure);

    await expect(result).rejects.toBe(failure);
    expect(timeout).toHaveBeenCalledExactlyOnceWith(8_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("rejeita página malformada em vez de interpretá-la como uma lista vazia", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: { length: 0 } })));
    await expect(gateway.findCharge(charge)).rejects.toThrow("Resposta de consulta incompleta no Asaas.");
  });

  it("rejeita uma página vazia com indicador de paginação inválido", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: [], hasMore: null })));
    await expect(gateway.findCharge(charge)).rejects.toThrow("Resposta de consulta incompleta no Asaas.");
  });

  it("recusa conciliação quando há mais cobranças para a mesma referência", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      data: [{ id: "pay-1", externalReference: charge.orderId, value: 50 }], hasMore: true,
    })));
    await expect(gateway.findCharge(charge)).rejects.toThrow("Referência de cobrança ambígua");
  });

  it("classifica falha de rede antes do POST de cobrança como nenhuma cobrança criada", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed"));
    vi.stubGlobal("fetch", fetch);
    await expect(gateway.createCharge(charge)).rejects.toMatchObject({ code: "PAYMENT_CHARGE_NOT_CREATED" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("preserva a falha de rede após iniciar o POST para permitir conciliação", async () => {
    const failure = new TypeError("fetch failed");
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: "customer-1" }] }))
      .mockRejectedValueOnce(failure);
    vi.stubGlobal("fetch", fetch);
    await expect(gateway.createCharge(charge)).rejects.toBe(failure);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenNthCalledWith(2, "https://api-sandbox.asaas.com/v3/payments", expect.objectContaining({ method: "POST" }));
  });

  it("interrompe o fluxo se o cadastro retornar sem um identificador de cliente válido", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json({ id: "" }))
      .mockResolvedValueOnce(Response.json({ id: "pay-unexpected" }));
    vi.stubGlobal("fetch", fetch);

    await expect(gateway.createCharge(charge)).rejects.toMatchObject({ code: "PAYMENT_CHARGE_NOT_CREATED" });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("rejeita uma resposta de cobrança com identificador de tipo inesperado como ambígua", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: "customer-1" }] }))
      .mockResolvedValueOnce(Response.json({ id: 1234 }));
    vi.stubGlobal("fetch", fetch);

    const result = gateway.createCharge(charge);
    await expect(result).rejects.toThrow("Resposta de cobrança incompleta no Asaas.");
    await expect(result).rejects.not.toMatchObject({ code: "PAYMENT_CHARGE_NOT_CREATED" });
  });
});

describe("checkout interno Asaas", () => {
  it.each(["buyer@example.com", "other@example.com"])(
    "só recupera o telefone legado se o e-mail do Asaas corresponder ao comprador (%s)",
    async (email) => {
      const fetch = vi.fn()
        .mockResolvedValueOnce(Response.json({ id: "pay_old", externalReference: "order-old", customer: "cus_old" }))
        .mockResolvedValueOnce(Response.json({ id: "cus_old", email, mobilePhone: "+55 (11) 98765-4321" }));
      vi.stubGlobal("fetch", fetch);
      await expect(gateway.findOrderBuyerPhone("order-old", "pay_old", "buyer@example.com"))
        .resolves.toBe(email === "buyer@example.com" ? "11987654321" : undefined);
    },
  );

  it("simula o repasse em centavos e verifica o líquido da cobrança com acréscimo", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ creditCard: { netValue: 96.51, feePercentage: 3 } }))
      .mockResolvedValueOnce(Response.json({ creditCard: { netValue: 100, feePercentage: 3 } }));
    vi.stubGlobal("fetch", fetch);
    await expect(gateway.quoteInstallmentTotal(10_000, 3)).resolves.toBe(10_360);
    expect(fetch.mock.calls.map(([url, init]) => [url.split("/v3")[1], JSON.parse(init.body)])).toEqual([
      ["/payments/simulate", { billingTypes: ["CREDIT_CARD"], value: 100, installmentCount: 3 }],
      ["/payments/simulate", { billingTypes: ["CREDIT_CARD"], value: 103.60, installmentCount: 3 }],
    ]);
  });

  it("reutiliza o identificador do cliente gravado no banco sem persistir o CPF", async () => {
    const harness = createHarness();
    const store = vi.spyOn(harness.idempotency, "set");
    const adapter = new AsaasPaymentGateway({
      ASAAS_BASE_URL: "https://api-sandbox.asaas.com/v3", ASAAS_API_KEY: "test-api-key",
    } as Env, harness.unitOfWork);
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [] }))
      .mockResolvedValueOnce(Response.json(savedCustomer))
      .mockResolvedValueOnce(Response.json({ id: "pay_1" }))
      .mockResolvedValueOnce(Response.json(savedCustomer))
      .mockResolvedValueOnce(Response.json({ id: "pay_2" }));
    vi.stubGlobal("fetch", fetch);
    await adapter.createCharge({ ...charge, ...testPayer });
    await adapter.createCharge({ ...charge, ...testPayer, orderId: "other-order" });
    expect(fetch.mock.calls[3]?.[0]).toMatch(/\/customers\/cus_saved$/);
    expect(store).toHaveBeenCalledExactlyOnceWith("asaas-customer", expect.stringMatching(/^[a-f0-9]{64}$/), { asaasCustomerId: "cus_saved" });
    expect(JSON.stringify(store.mock.calls)).not.toContain(testPayer.cpfCnpj);
    expect(JSON.stringify(store.mock.calls)).not.toContain(testPayer.customerEmail);
  });

  it("cobra no cartão após troca de e-mail sem reutilizar o cadastro de outro contato", async () => {
    const harness = createHarness();
    const adapter = new AsaasPaymentGateway({
      ASAAS_BASE_URL: "https://api-sandbox.asaas.com/v3", ASAAS_API_KEY: "test-api-key",
    } as Env, harness.unitOfWork);
    const newCustomer = { ...savedCustomer, id: "cus_new", email: "novo@example.com" };
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [savedCustomer] }))
      .mockResolvedValueOnce(Response.json({ id: "pay_old", status: "CONFIRMED" }))
      .mockResolvedValueOnce(Response.json({ data: [savedCustomer, { ...newCustomer, cpfCnpj: "00000000000" }] }))
      .mockResolvedValueOnce(Response.json(newCustomer))
      .mockResolvedValueOnce(Response.json({ id: "pay_new", status: "CONFIRMED" }))
      .mockResolvedValueOnce(Response.json(newCustomer))
      .mockResolvedValueOnce(Response.json({ id: "pay_repeat", status: "CONFIRMED" }));
    vi.stubGlobal("fetch", fetch);

    const input = {
      ...charge, ...testPayer, method: PaymentMethod.CREDIT_CARD,
      card: { ...testCard, remoteIp: testClientIp },
    };
    await adapter.createCharge(input);
    await adapter.createCharge({ ...input, orderId: "order-new", customerEmail: newCustomer.email });
    await adapter.createCharge({ ...input, orderId: "order-repeat", customerEmail: newCustomer.email });

    const filters = new URL(fetch.mock.calls[2]?.[0]).searchParams;
    expect(filters.get("cpfCnpj")).toBe(savedCustomer.cpfCnpj);
    expect(filters.get("email")).toBe(newCustomer.email);
    expect(JSON.parse(fetch.mock.calls[3]?.[1].body)).toMatchObject({
      cpfCnpj: savedCustomer.cpfCnpj, email: newCustomer.email, notificationDisabled: true,
    });
    expect(JSON.parse(fetch.mock.calls[4]?.[1].body)).toMatchObject({ customer: "cus_new" });
    expect(fetch.mock.calls[5]?.[0]).toMatch(/\/customers\/cus_new$/);
    expect(JSON.parse(fetch.mock.calls[6]?.[1].body)).toMatchObject({ customer: "cus_new" });
  });

  it("retorna dados validados de Pix e boleto sem expor o link da fatura", async () => {
    const identificationField = "1".repeat(47);
    const barCode = "2".repeat(44);
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ encodedImage: "aW1hZ2U=", payload: "pix-payload", expirationDate: "2099-06-24 23:59:59" }))
      .mockResolvedValueOnce(Response.json({ id: "pay_boleto", dueDate: "2099-06-24", bankSlipUrl: "https://sandbox.asaas.com/b/pdf/123", invoiceUrl: "https://example.test/invoice" }))
      .mockResolvedValueOnce(Response.json({ identificationField, barCode }));
    vi.stubGlobal("fetch", fetch);
    await expect(gateway.readPaymentDetails("pay_pix", PaymentMethod.PIX)).resolves.toEqual({
      method: "PIX", encodedImage: "aW1hZ2U=", payload: "pix-payload", expirationDate: "2099-06-24T23:59:59-03:00",
    });
    await expect(gateway.readPaymentDetails("pay_boleto", PaymentMethod.BOLETO)).resolves.toEqual({
      method: "BOLETO", identificationField, barCode, dueDate: "2099-06-24", bankSlipUrl: "https://sandbox.asaas.com/b/pdf/123",
    });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      expect.stringMatching(/\/pay_pix\/pixQrCode$/),
      expect.stringMatching(/\/payments\/pay_boleto$/),
      expect.stringMatching(/\/pay_boleto\/identificationField$/),
    ]);
  });

  it.each([[5000, { installmentValue: 25 }], [5001, { totalValue: 50.01 }]] as const)(
    "preserva os centavos do total %d ao enviar as parcelas",
    async (amountCents, value) => {
      const first = {
        id: "pay_first", installment: "plan-1", externalReference: charge.orderId,
        billingType: "CREDIT_CARD", value: 25, status: "CONFIRMED",
      };
      const fetch = vi.fn()
        .mockResolvedValueOnce(Response.json({ data: [savedCustomer] }))
        .mockResolvedValueOnce(Response.json(first))
        .mockResolvedValueOnce(Response.json({ hasMore: false, data: [first, {
          ...first, id: "pay_second", value: (amountCents - 2500) / 100, status: "PENDING",
        }] }));
      const timeout = vi.spyOn(AbortSignal, "timeout");
      vi.stubGlobal("fetch", fetch);
      await expect(gateway.createCharge({
        ...charge, ...testPayer, amountCents, method: PaymentMethod.CREDIT_CARD,
        card: { ...testCard, installments: 2, remoteIp: testClientIp },
      })).resolves.toMatchObject({ externalId: "installment:plan-1", status: "PENDING" });
      const body = JSON.parse(fetch.mock.calls[1]![1].body);
      expect(body).toMatchObject({
        ...value, installmentCount: 2, externalReference: charge.orderId, customer: "cus_saved",
        remoteIp: testClientIp, billingType: "CREDIT_CARD",
        creditCard: { number: testCard.number, ccv: testCard.ccv },
        creditCardHolderInfo: { cpfCnpj: testPayer.cpfCnpj, postalCode: testCard.postalCode, phone: testPayer.phone },
      });
      expect(body).not.toHaveProperty("value");
      expect(timeout).toHaveBeenCalledWith(60_000);
    },
  );

  it("mapeia a recusa no array de erros sem vazar os dados ecoados pelo Asaas", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [savedCustomer] }))
      .mockResolvedValueOnce(Response.json({ errors: [
        { code: "invalid_object", description: testCard.number },
        { code: "invalid_creditCard", description: testCard.ccv },
      ] }, { status: 400 }));
    vi.stubGlobal("fetch", fetch);
    await expect(gateway.createCharge({
      ...charge, ...testPayer, method: PaymentMethod.CREDIT_CARD,
      card: { ...testCard, remoteIp: testClientIp },
    })).rejects.toMatchObject({ code: "CARD_DECLINED", message: expect.stringContaining("Cartão não autorizado") });
    expect(JSON.stringify(log.mock.calls)).not.toContain(testCard.number);
    expect(JSON.stringify(log.mock.calls)).not.toContain(testCard.ccv);
  });
});
