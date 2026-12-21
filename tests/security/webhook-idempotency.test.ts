import { describe, expect, it } from "vitest";
import { GalleryType } from "@/domain/enums/gallery-type";
import { PaymentAmountMismatchError } from "@/application/errors/application-error";
import { PurchasePublicPhotosUseCase } from "@/application/use-cases/public-store/purchase-public-photos.use-case";
import { HandlePaymentWebhookUseCase } from "@/application/use-cases/billing/handle-payment-webhook.use-case";
import {
  aDeliveredGallery,
  aPhoto,
  createHarness,
} from "../support/in-memory";

async function setupPublicCheckout(harness = createHarness()) {
  harness.repositories.galleries.seedGallery(
    aDeliveredGallery({
      id: "gallery-public",
      type: GalleryType.PUBLIC_EVENT,
      pinHash: undefined,
    }),
  );
  harness.repositories.galleries.seedPhotos(
    aPhoto({ id: "p1", galleryId: "gallery-public" }),
  );
  const purchase = new PurchasePublicPhotosUseCase({
    unitOfWork: harness.unitOfWork,
    payments: harness.payments,
    logger: harness.logger,
    idFactory: harness.idFactory,
    now: harness.now,
  });
  const checkout = await purchase.execute({
    galleryId: "gallery-public",
    photoIds: ["p1"],
    phone: "11987654321",
    cpfCnpj: "00000000000",
    idempotencyKey: "security-checkout-1",
    downloadToken: "a".repeat(64),
    paymentMethod: "PIX",
  });
  const webhook = new HandlePaymentWebhookUseCase({
    unitOfWork: harness.unitOfWork,
    logger: harness.logger,
    idFactory: harness.idFactory,
    now: harness.now,
  });
  const event = {
    gatewayEventId: "evt_security_1",
    eventType: "PAYMENT_CONFIRMED" as const,
    gatewayPaymentId: checkout.externalId,
    amountCents: checkout.amountCents,
    occurredAt: "2026-05-02T12:00:00.000Z",
  };
  return { harness, webhook, event };
}

describe("Segurança — idempotência do webhook", () => {
  it("o mesmo gatewayEventId enviado 2x registra apenas uma transação", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(
      aDeliveredGallery({
        id: "gallery-public",
        type: GalleryType.PUBLIC_EVENT,
        pinHash: undefined,
      }),
    );
    harness.repositories.galleries.seedPhotos(
      aPhoto({ id: "p1", galleryId: "gallery-public" }),
    );

    const purchase = new PurchasePublicPhotosUseCase({
      unitOfWork: harness.unitOfWork,
      payments: harness.payments,
      logger: harness.logger,
      idFactory: harness.idFactory,
      now: harness.now,
    });
    const checkout = await purchase.execute({
      galleryId: "gallery-public",
      photoIds: ["p1"],
      phone: "11987654321",
      cpfCnpj: "00000000000",
      idempotencyKey: "security-checkout-1",
      downloadToken: "a".repeat(64),
      paymentMethod: "PIX",
    });

    const webhook = new HandlePaymentWebhookUseCase({
      unitOfWork: harness.unitOfWork,
      logger: harness.logger,
      idFactory: harness.idFactory,
      now: harness.now,
    });
    const event = {
      gatewayEventId: "evt_security_1",
      eventType: "PAYMENT_CONFIRMED" as const,
      gatewayPaymentId: checkout.externalId,
      amountCents: checkout.amountCents,
      occurredAt: "2026-05-02T12:00:00.000Z",
    };

    const first = await webhook.execute(event);
    const second = await webhook.execute(event);

    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(harness.repositories.transactions.all()).toHaveLength(1);
    expect(harness.repositories.webhookEvents.all()).toHaveLength(1);
  });

  it("processa entregas concorrentes do mesmo evento uma única vez", async () => {
    const { harness, webhook, event } = await setupPublicCheckout();

    const results = await Promise.all([
      webhook.execute(event),
      webhook.execute(event),
      webhook.execute(event),
    ]);

    expect(results.filter(({ processed }) => processed)).toHaveLength(1);
    expect(results.filter(({ duplicate }) => duplicate)).toHaveLength(2);
    expect(harness.repositories.transactions.all()).toHaveLength(1);
    const events = harness.repositories.webhookEvents.all();
    expect(events).toHaveLength(1);
    expect(events[0]?.processedAt).toEqual(harness.now());
  });

  it("reverte a reivindicação quando a transação falha e permite reprocessar", async () => {
    const { harness, webhook, event } = await setupPublicCheckout();

    await expect(
      webhook.execute({ ...event, amountCents: event.amountCents + 1 }),
    ).rejects.toBeInstanceOf(PaymentAmountMismatchError);
    expect(harness.repositories.webhookEvents.all()).toHaveLength(0);

    const retried = await webhook.execute(event);
    expect(retried).toMatchObject({ processed: true, duplicate: false });
    expect(harness.repositories.webhookEvents.all()).toHaveLength(1);
  });

  it("reivindica o evento uma única vez pela chave única", async () => {
    const harness = createHarness();
    const event = {
      id: "webhook-1",
      gatewayEventId: "gateway-event-unique",
      provider: "asaas",
      eventType: "PAYMENT_CONFIRMED",
      receivedAt: harness.now(),
      processedAt: harness.now(),
    };

    expect(await harness.repositories.webhookEvents.claim(event)).toEqual(event);
    expect(
      await harness.repositories.webhookEvents.claim({ ...event, id: "webhook-2" }),
    ).toBeNull();
  });
});
