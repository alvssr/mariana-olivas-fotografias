import { describe, expect, it, vi } from "vitest";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { OrderStatus } from "@/domain/enums/order-status";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { PaymentAmountMismatchError, PaymentCancellationUnconfirmedError, PaymentReconciliationRequiredError } from "@/application/errors/application-error";
import { HandlePaymentWebhookUseCase } from "@/application/use-cases/billing/handle-payment-webhook.use-case";
import {
  FIXED_NOW,
  anOrder,
  aPhoto,
  aTransaction,
  createHarness,
} from "../../../support/in-memory";

function setup() {
  const harness = createHarness();
  const order = anOrder({ photoIds: ["photo-1"] });
  order.requestPayment(PaymentMethod.PIX);
  const transaction = aTransaction({
    id: "transaction-1",
    orderId: order.id,
    externalId: "pay_ext_1",
    amount: order.total,
  });
  harness.repositories.orders.seed(order);
  harness.repositories.transactions.seed(transaction);
  harness.repositories.galleries.seedPhotos(aPhoto({ id: "photo-1" }));

  const useCase = new HandlePaymentWebhookUseCase(harness);

  const confirmedInput = {
    gatewayEventId: "evt_1",
    eventType: "PAYMENT_CONFIRMED" as const,
    gatewayPaymentId: "pay_ext_1",
    amountCents: order.total.toCents(),
    occurredAt: "2026-05-02T12:00:00.000Z",
    paymentMethod: "PIX" as const,
  };

  return { harness, order, transaction, useCase, confirmedInput };
}

describe("HandlePaymentWebhookUseCase", () => {
  it.each([OrderStatus.PAID, OrderStatus.REFUNDED, OrderStatus.CANCELLED])(
    "concilia pedido PENDING como %s e não reaplica a transição",
    async (status) => {
      const { harness, useCase, confirmedInput } = setup();
      const order = anOrder({ photoIds: ["photo-1"] });
      harness.repositories.orders.seed(order);
      harness.repositories.galleries.seedPhotos(aPhoto({ orderId: order.id, selected: true }));
      const confirm = vi.spyOn(harness.repositories.galleries, "confirmPhotoPurchase");
      const saveOrder = vi.spyOn(harness.repositories.orders, "save");
      const saveTransaction = vi.spyOn(harness.repositories.transactions, "save");
      const input = { orderId: order.id, transactionId: "transaction-1", status, reason: "  recibo 123  " };

      await useCase.executeManual(input, "studio");
      await useCase.executeManual({ ...input, reason: "nova tentativa" }, "outro-admin");
      const late = useCase.execute(confirmedInput);

      if (status === OrderStatus.CANCELLED) {
        await expect(late).rejects.toBeInstanceOf(PaymentReconciliationRequiredError);
        expect(harness.payments.cancellations).toEqual(["pay_ext_1"]);
        expect(harness.logger.has("warn", "payment.reconciliation_required")).toBe(true);
      } else {
        await expect(late).resolves.toMatchObject({ orderStatus: status, transactionStatus: status });
      }
      expect(order.statusOverride).toEqual({
        manualOverride: true,
        reason: "recibo 123",
        updatedBy: "studio",
        updatedAt: FIXED_NOW.toISOString(),
        transactionId: input.transactionId,
        status,
      });
      expect(confirm).toHaveBeenCalledTimes(status === OrderStatus.PAID ? 1 : 0);
      expect(saveOrder).toHaveBeenCalledTimes(1);
      expect(saveTransaction).toHaveBeenCalledTimes(1);
      if (status !== OrderStatus.PAID) {
        expect(harness.repositories.galleries.allPhotos()[0]).toMatchObject({ orderId: null, paid: false });
      }
    },
  );

  it.each([PaymentReconciliationRequiredError, PaymentCancellationUnconfirmedError])(
    "mantém o pedido e a reserva se o Asaas rejeitar ou não confirmar o cancelamento (%s)",
    async (PaymentError) => {
      const { harness, order, useCase, confirmedInput } = setup();
      const galleries = harness.repositories.galleries;
      galleries.seedPhotos(aPhoto({ orderId: order.id, selected: true }));
      vi.spyOn(harness.payments, "cancelCharge").mockRejectedValueOnce(new PaymentError());
      await expect(useCase.executeManual({
        orderId: order.id,
        transactionId: "transaction-1",
        status: OrderStatus.CANCELLED,
        reason: "Cancelamento solicitado",
      }, "studio")).rejects.toBeInstanceOf(PaymentError);

      expect(order.status).toBe(OrderStatus.AWAITING_PAYMENT);
      expect(order.statusOverride).toBeNull();
      expect(await galleries.findPhotoById("photo-1")).toMatchObject({ orderId: order.id, paid: false });
      await expect(useCase.execute(confirmedInput)).resolves.toMatchObject({ orderStatus: OrderStatus.PAID });
      expect(await galleries.findPhotoById("photo-1")).toMatchObject({ orderId: order.id, paid: true });
    },
  );

  it("rejeita uma conciliação conflitante quando o webhook confirma primeiro", async () => {
    const { order, useCase, confirmedInput } = setup();
    await useCase.execute(confirmedInput);
    await expect(useCase.executeManual({
      orderId: order.id,
      transactionId: "transaction-1",
      status: OrderStatus.CANCELLED,
      reason: "Cancelamento solicitado",
    }, "studio")).rejects.toMatchObject({ code: "INVALID_STATE_TRANSITION" });
    expect(order.status).toBe(OrderStatus.PAID);
    expect(order.statusOverride).toBeNull();
  });

  it("confirma pagamento e marca fotos como pagas", async () => {
    const { harness, useCase, confirmedInput } = setup();

    const output = await useCase.execute(confirmedInput);

    expect(output.processed).toBe(true);
    expect(output.duplicate).toBe(false);
    expect(output.orderStatus).toBe(OrderStatus.PAID);
    expect(output.transactionStatus).toBe(TransactionStatus.PAID);
    expect(harness.repositories.galleries.allPhotos()[0]!.paid).toBe(true);
    expect(harness.repositories.webhookEvents.all()).toHaveLength(1);
  });

  it("marca a confirmação no instante do processamento, não no occurredAt", async () => {
    const { harness, useCase, confirmedInput } = setup();

    await useCase.execute(confirmedInput);

    const paidOrder = harness.repositories.orders.all()[0]!;
    const paidTransaction = harness.repositories.transactions.all()[0]!;
    expect(paidOrder.paidAt?.toISOString()).toBe(FIXED_NOW.toISOString());
    expect(paidTransaction.processedAt?.toISOString()).toBe(FIXED_NOW.toISOString());
  });

  it("confirma implicitamente no estorno usando o occurredAt do evento", async () => {
    const { harness, useCase, confirmedInput } = setup();

    await useCase.execute({
      ...confirmedInput,
      gatewayEventId: "evt_refunded",
      eventType: "PAYMENT_REFUNDED",
    });

    const refundedOrder = harness.repositories.orders.all()[0]!;
    expect(refundedOrder.status).toBe(OrderStatus.REFUNDED);
    expect(refundedOrder.paidAt?.toISOString()).toBe(confirmedInput.occurredAt);
  });

  it("conclui evento pendente uma vez ao reprocessar", async () => {
    const { harness, useCase, confirmedInput } = setup();
    await harness.repositories.webhookEvents.save({
      id: "pending", provider: "asaas", eventType: confirmedInput.eventType,
      gatewayEventId: confirmedInput.gatewayEventId, receivedAt: harness.now(), processedAt: null,
    });
    expect(await useCase.execute(confirmedInput)).toMatchObject({ processed: true });
    expect(await useCase.execute(confirmedInput)).toMatchObject({ duplicate: true });
    expect(harness.repositories.webhookEvents.all()).toHaveLength(1);
    expect(harness.repositories.webhookEvents.all()[0]?.id).toBe("pending");
  });

  it("ignora reenvio do mesmo gatewayEventId", async () => {
    const { harness, useCase, confirmedInput } = setup();

    const first = await useCase.execute(confirmedInput);
    const second = await useCase.execute(confirmedInput);

    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(harness.repositories.transactions.all()).toHaveLength(1);
    expect(harness.repositories.webhookEvents.all()).toHaveLength(1);
  });

  it("marca falha no pedido e na transação", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      gatewayEventId: "evt_failed",
      eventType: "PAYMENT_FAILED",
      gatewayPaymentId: "pay_ext_1",
      amountCents: harness.repositories.orders.all()[0]!.total.toCents(),
      occurredAt: "2026-05-02T12:00:00.000Z",
    });

    expect(output.orderStatus).toBe(OrderStatus.FAILED);
    expect(output.transactionStatus).toBe(TransactionStatus.FAILED);
  });

  it("processa reembolso de pedido pago", async () => {
    const { harness, useCase } = setup();
    await useCase.execute({
      gatewayEventId: "evt_confirmed",
      eventType: "PAYMENT_CONFIRMED",
      gatewayPaymentId: "pay_ext_1",
      amountCents: harness.repositories.orders.all()[0]!.total.toCents(),
      occurredAt: "2026-05-02T12:00:00.000Z",
    });

    const output = await useCase.execute({
      gatewayEventId: "evt_refunded",
      eventType: "PAYMENT_REFUNDED",
      gatewayPaymentId: "pay_ext_1",
      amountCents: harness.repositories.orders.all()[0]!.total.toCents(),
      occurredAt: "2026-05-03T12:00:00.000Z",
    });

    expect(output.orderStatus).toBe(OrderStatus.REFUNDED);
    expect(output.transactionStatus).toBe(TransactionStatus.REFUNDED);
    expect(harness.repositories.orders.all()[0]).toMatchObject({
      paidAt: FIXED_NOW,
      refundedAt: new Date("2026-05-03T12:00:00.000Z"),
    });
  });

  it("marca disputa no pedido ao receber chargeback sem alterar o status pago", async () => {
    const { harness, useCase, confirmedInput } = setup();
    await useCase.execute(confirmedInput);

    const output = await useCase.execute({
      ...confirmedInput,
      gatewayEventId: "evt_chargeback",
      eventType: "PAYMENT_CHARGEBACK_REQUESTED",
      occurredAt: "2026-05-03T12:00:00.000Z",
    });

    expect(output).toMatchObject({
      processed: true,
      duplicate: false,
      orderStatus: OrderStatus.PAID,
    });
    const order = harness.repositories.orders.all()[0]!;
    expect(order.isDisputed).toBe(true);
    expect(order.disputedAt?.toISOString()).toBe(FIXED_NOW.toISOString());
  });

  it("rejeita divergência de valor", async () => {
    const { useCase, confirmedInput } = setup();

    await expect(
      useCase.execute({ ...confirmedInput, amountCents: 1 }),
    ).rejects.toBeInstanceOf(PaymentAmountMismatchError);
  });
});
