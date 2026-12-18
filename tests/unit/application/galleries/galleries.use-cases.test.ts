import { describe, expect, it } from "vitest";
import {
  AccessDeniedError,
  BusinessRuleError,
} from "@/domain/errors/domain-error";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderType } from "@/domain/enums/order-type";
import { NotFoundError, RateLimitExceededError } from "@/application/errors/application-error";
import { UnlockGalleryByPinUseCase } from "@/application/use-cases/galleries/unlock-gallery-by-pin.use-case";
import { FinalizeSelectionCheckoutUseCase } from "@/application/use-cases/galleries/finalize-selection-checkout.use-case";
import { RequestOriginalDownloadUseCase } from "@/application/use-cases/galleries/request-original-download.use-case";
import {
  aDeliveredGallery,
  aPaidOrder,
  aPhoto,
  createHarness,
} from "../../../support/in-memory";

describe("UnlockGalleryByPinUseCase", () => {
  it("libera galeria com PIN correto", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aDeliveredGallery());
    const useCase = new UnlockGalleryByPinUseCase({
      galleries: harness.repositories.galleries,
      hasher: harness.hasher,
      rateLimiter: harness.rateLimiter,
      logger: harness.logger,
    });

    const output = await useCase.execute({
      galleryId: "gallery-1",
      pin: "123456",
      clientKey: "ip-1",
    });

    expect(output.unlocked).toBe(true);
  });

  it("rejeita PIN incorreto", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aDeliveredGallery());
    const useCase = new UnlockGalleryByPinUseCase({
      galleries: harness.repositories.galleries,
      hasher: harness.hasher,
      rateLimiter: harness.rateLimiter,
      logger: harness.logger,
    });

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        pin: "000000",
        clientKey: "ip-1",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("bloqueia força bruta após 5 tentativas", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aDeliveredGallery());
    const useCase = new UnlockGalleryByPinUseCase({
      galleries: harness.repositories.galleries,
      hasher: harness.hasher,
      rateLimiter: harness.rateLimiter,
      logger: harness.logger,
    });

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await expect(
        useCase.execute({
          galleryId: "gallery-1",
          pin: "000000",
          clientKey: "ip-1",
        }),
      ).rejects.toBeInstanceOf(AccessDeniedError);
    }

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        pin: "123456",
        clientKey: "ip-1",
      }),
    ).rejects.toBeInstanceOf(RateLimitExceededError);
  });

  it("lança NotFound para galeria inexistente", async () => {
    const harness = createHarness();
    const useCase = new UnlockGalleryByPinUseCase({
      galleries: harness.repositories.galleries,
      hasher: harness.hasher,
      rateLimiter: harness.rateLimiter,
      logger: harness.logger,
    });

    await expect(
      useCase.execute({
        galleryId: "missing",
        pin: "123456",
        clientKey: "ip-1",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("FinalizeSelectionCheckoutUseCase", () => {
  function setup() {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aDeliveredGallery());
    harness.repositories.galleries.seedPhotos(
      aPhoto({ id: "photo-1", displayOrder: 0 }),
      aPhoto({ id: "photo-2", displayOrder: 1 }),
      aPhoto({ id: "photo-3", displayOrder: 2 }),
    );
    const useCase = new FinalizeSelectionCheckoutUseCase({
      unitOfWork: harness.unitOfWork,
      payments: harness.payments,
      logger: harness.logger,
      idFactory: harness.idFactory,
      now: harness.now,
    });
    return { harness, useCase };
  }

  it("cobra apenas as fotos extras e cria pedido", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      galleryId: "gallery-1",
      photoIds: ["photo-1", "photo-2", "photo-3"],
      idempotencyKey: "selection-key-0001",
      paymentMethod: "PIX",
    });

    expect(output.requiresPayment).toBe(true);
    expect(output.includedPhotos).toBe(2);
    expect(output.selectedPhotos).toBe(3);
    expect(output.extraPhotos).toBe(1);
    expect(output.amountCents).toBe(2500);
    expect(harness.repositories.orders.all()).toHaveLength(1);
    expect(harness.repositories.orders.all()[0]!.photoIds).toEqual(["photo-3"]);
    expect(harness.repositories.galleries.allPhotos().filter((photo) => photo.includedInPackage)).toHaveLength(2);
  });

  it("não cobra quando seleção cabe no pacote", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      galleryId: "gallery-1",
      photoIds: ["photo-1", "photo-2"],
      idempotencyKey: "selection-key-0002",
      paymentMethod: "PIX",
    });

    expect(output.requiresPayment).toBe(false);
    expect(output.amountCents).toBe(0);
    expect(harness.repositories.orders.all()).toHaveLength(0);
  });

  it("é idempotente por chave", async () => {
    const { harness, useCase } = setup();
    const input = {
      galleryId: "gallery-1",
      photoIds: ["photo-1", "photo-2", "photo-3"],
      idempotencyKey: "selection-key-0003",
      paymentMethod: "PIX" as const,
    };

    const first = await useCase.execute(input);
    const second = await useCase.execute(input);

    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(harness.repositories.orders.all()).toHaveLength(1);
    expect(harness.payments.charges).toHaveLength(1);
  });

  it("rejeita foto de outra galeria", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(
      aPhoto({ id: "foreign", galleryId: "gallery-2" }),
    );

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        photoIds: ["foreign"],
        idempotencyKey: "selection-key-0004",
        paymentMethod: "PIX",
      }),
    ).rejects.toBeInstanceOf(BusinessRuleError);
  });
});

describe("RequestOriginalDownloadUseCase", () => {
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

  it("libera original pago com PIN válido", async () => {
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

    expect(output.url).toContain("r2.test");
    expect(harness.storage.downloads).toHaveLength(1);
  });

  it("nega original não pago", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(aPhoto());

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        photoId: "photo-1",
        pin: "123456",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("nega IDOR: foto de outra galeria", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(
      aPhoto({ paid: true, orderId: "order-1", galleryId: "gallery-2" }),
    );

    await expect(
      useCase.execute({
        galleryId: "gallery-1",
        photoId: "photo-1",
        pin: "123456",
      }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("libera foto paga de loja pública sem PIN", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedGallery(
      aDeliveredGallery({
        id: "gallery-public",
        type: GalleryType.PUBLIC_EVENT,
        pinHash: undefined,
      }),
    );
    harness.repositories.orders.seed(
      aPaidOrder({
        id: "order-public",
        type: OrderType.ALBUM,
        galleryId: "gallery-public",
        photoIds: ["public-photo"],
      }),
    );
    const downloadToken = "d".repeat(64);
    await harness.repositories.orders.setDownloadToken("order-public", downloadToken);
    harness.repositories.galleries.seedPhotos(
      aPhoto({
        id: "public-photo",
        galleryId: "gallery-public",
      }),
    );

    const output = await useCase.execute({
      galleryId: "gallery-public",
      photoId: "public-photo",
      downloadToken,
    });

    expect(output.url).toContain("r2.test");
  });
});
