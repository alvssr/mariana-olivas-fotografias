import { afterEach, describe, expect, it, vi } from "vitest";
import { PaymentMethod } from "@/domain/enums/payment-method";
import type { Env } from "@/infrastructure/config/env";
import { AsaasPaymentGateway } from "@/infrastructure/payments/asaas-payment-gateway";

const gateway = new AsaasPaymentGateway({
  ASAAS_BASE_URL: "https://asaas.test/v3",
  ASAAS_API_KEY: "test-api-key",
} as Env);
const charge = {
  orderId: "order-1", amountCents: 5000, method: PaymentMethod.PIX,
  description: "Sinal", idempotencyKey: "order-1",
};

afterEach(() => vi.unstubAllGlobals());

describe("gateway Asaas em retentativas", () => {
  it("usa prazo nas chamadas e preserva a referência estável do pedido", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ data: [{ id: "customer-1" }] }))
      .mockResolvedValueOnce(Response.json({ id: "pay-1" }));
    vi.stubGlobal("fetch", fetch);

    expect(await gateway.createCharge(charge)).toMatchObject({ externalId: "pay-1" });
    const [, request] = fetch.mock.calls[1]!;
    expect(request.signal).toBeInstanceOf(AbortSignal);
    expect(request.headers["Idempotency-Key"]).toBe(charge.orderId);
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
