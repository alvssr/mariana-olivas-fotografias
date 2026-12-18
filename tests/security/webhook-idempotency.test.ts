import { describe, expect, it } from "vitest";
import { GalleryType } from "@/domain/enums/gallery-type";
import { PurchasePublicPhotosUseCase } from "@/application/use-cases/public-store/purchase-public-photos.use-case";
import { HandlePaymentWebhookUseCase } from "@/application/use-cases/billing/handle-payment-webhook.use-case";
import {
  aDeliveredGallery,
  aPhoto,
  createHarness,
} from "../support/in-memory";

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
});
