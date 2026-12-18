import { describe, expect, it } from "vitest";
import { GalleryType } from "@/domain/enums/gallery-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { ListPublicGalleryPhotosUseCase } from "@/application/use-cases/public-store/list-public-gallery-photos.use-case";
import { PurchasePublicPhotosUseCase } from "@/application/use-cases/public-store/purchase-public-photos.use-case";
import {
  aDeliveredGallery,
  aPhoto,
  createHarness,
} from "../../../support/in-memory";

function publicGallery() {
  return aDeliveredGallery({
    id: "gallery-public",
    type: GalleryType.PUBLIC_EVENT,
    pinHash: undefined,
    title: "Evento público",
  });
}

describe("ListPublicGalleryPhotosUseCase", () => {
  it("pagina por cursor e assina prévias", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(publicGallery());
    harness.repositories.galleries.seedPhotos(
      aPhoto({ id: "p1", galleryId: "gallery-public", displayOrder: 0 }),
      aPhoto({ id: "p2", galleryId: "gallery-public", displayOrder: 1 }),
      aPhoto({ id: "p3", galleryId: "gallery-public", displayOrder: 2 }),
    );
    const useCase = new ListPublicGalleryPhotosUseCase({
      galleries: harness.repositories.galleries,
      storage: harness.storage,
    });

    const first = await useCase.execute({
      galleryId: "gallery-public",
      limit: 2,
    });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBe("p2");
    expect(first.items[0]!.previewUrl).toContain("r2.test");

    const second = await useCase.execute({
      galleryId: "gallery-public",
      limit: 2,
      cursor: first.nextCursor,
    });
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.photoId).toBe("p3");
    expect(second.nextCursor).toBeNull();
  });

  it("rejeita galeria privada", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aDeliveredGallery());
    const useCase = new ListPublicGalleryPhotosUseCase({
      galleries: harness.repositories.galleries,
      storage: harness.storage,
    });

    await expect(
      useCase.execute({ galleryId: "gallery-1", limit: 20 }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });
});

describe("PurchasePublicPhotosUseCase", () => {
  function setup() {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(publicGallery());
    harness.repositories.galleries.seedPhotos(
      aPhoto({ id: "p1", galleryId: "gallery-public" }),
      aPhoto({ id: "p2", galleryId: "gallery-public" }),
    );
    const useCase = new PurchasePublicPhotosUseCase({
      unitOfWork: harness.unitOfWork,
      payments: harness.payments,
      logger: harness.logger,
      idFactory: harness.idFactory,
      now: harness.now,
    });
    return { harness, useCase };
  }

  it("cria checkout múltiplo com valor total", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      galleryId: "gallery-public",
      photoIds: ["p1", "p2"],
      phone: "11987654321",
      cpfCnpj: "00000000000",
      idempotencyKey: "public-key-0001",
      downloadToken: "a".repeat(64),
      paymentMethod: "CREDIT_CARD",
    });

    expect(output.photoCount).toBe(2);
    expect(output.amountCents).toBe(5000);
    expect(output).not.toHaveProperty("orderId");
    expect(output).not.toHaveProperty("downloadToken");
    expect(harness.repositories.orders.all()).toHaveLength(1);
    expect(harness.payments.charges[0]!.amountCents).toBe(5000);
  });

  it("é idempotente por chave", async () => {
    const { harness, useCase } = setup();
    const input = {
      galleryId: "gallery-public",
      photoIds: ["p1"],
      phone: "11987654321",
      cpfCnpj: "00000000000",
      idempotencyKey: "public-key-0002",
      downloadToken: "b".repeat(64),
      paymentMethod: "PIX" as const,
    };

    const first = await useCase.execute(input);
    const second = await useCase.execute(input);

    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(harness.repositories.orders.all()).toHaveLength(1);
    expect(harness.payments.charges).toHaveLength(1);
    await expect(useCase.execute({ ...input, downloadToken: "c".repeat(64) }))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });
});
