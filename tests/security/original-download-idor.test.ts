import { describe, expect, it } from "vitest";
import { AccessDeniedError } from "@/domain/errors/domain-error";
import { RequestOriginalDownloadUseCase } from "@/application/use-cases/galleries/request-original-download.use-case";
import {
  aDeliveredGallery,
  aPaidOrder,
  aPhoto,
  createHarness,
} from "../support/in-memory";

function setup() {
  const harness = createHarness();
  harness.repositories.galleries.seedGallery(aDeliveredGallery());
  harness.repositories.orders.seed(aPaidOrder());
  const useCase = new RequestOriginalDownloadUseCase({
    galleries: harness.repositories.galleries,
    unitOfWork: harness.unitOfWork,
    storage: harness.storage,
    hasher: harness.hasher,
    rateLimiter: harness.rateLimiter,
    logger: harness.logger,
  });
  return { harness, useCase };
}

describe("Segurança — prevenção de IDOR no download de originais", () => {
  it("nega acesso a foto pertencente a outra galeria", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(
      aPhoto({
        id: "foreign-photo",
        galleryId: "gallery-2",
        paid: true,
        orderId: "order-1",
      }),
    );

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        photoId: "foreign-photo",
        orderId: "order-1",
        pin: "123456",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    expect(harness.storage.downloads).toHaveLength(0);
  });

  it("nega original não pago mesmo com PIN válido", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(aPhoto());

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        photoId: "photo-1",
        pin: "123456",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    expect(harness.storage.downloads).toHaveLength(0);
  });

  it("nega original quando o pedido informado é de outra galeria", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(
      aPhoto({ paid: true, orderId: "order-1" }),
    );
    harness.repositories.orders.seed(
      aPaidOrder({ id: "order-2", galleryId: "gallery-2" }),
    );

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        photoId: "photo-1",
        orderId: "order-2",
        pin: "123456",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("só emite URL assinada para foto adquirida", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(
      aPhoto({ paid: true, orderId: "order-1" }),
    );

    const output = await useCase.execute({
      galleryId: "gallery-1",
      photoId: "photo-1",
      orderId: "order-1",
      pin: "123456",
    });

    expect(output.url).toContain("sig=");
    expect(harness.storage.downloads[0]!.expiresInSeconds).toBe(120);
  });
});
