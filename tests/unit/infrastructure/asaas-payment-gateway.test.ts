import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentMethod } from "@/domain/enums/payment-method";
import type { Env } from "@/infrastructure/config/env";
import { AsaasPaymentGateway } from "@/infrastructure/payments/asaas-payment-gateway";

const gateway = new AsaasPaymentGateway({
  ASAAS_BASE_URL: "https://api-sandbox.asaas.com/v3",
  ASAAS_API_KEY: "test-api-key",
} as Env);
const charge = {
  orderId: "order-1", amountCents: 5000, method: PaymentMethod.PIX,
  description: "Sinal", idempotencyKey: "order-1",
};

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
      "https://api-sandbox.asaas.com/v3/customers?cpfCnpj=00000000000",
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
      .mockResolvedValueOnce(Response.json({ data: [{ id: "customer-1" }] }))
      .mockResolvedValueOnce(Response.json({ id: "card-1" }));
    vi.stubGlobal("fetch", fetch);

    await gateway.createCharge({ ...charge, idempotencyKey: "checkout-attempt-1" });
    await gateway.createCharge({ ...charge, idempotencyKey: "checkout-attempt-1" });
    await gateway.createCharge({
      ...charge,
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
      "https://api-sandbox.asaas.com/v3/payments?externalReference=order-1&limit=2",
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
