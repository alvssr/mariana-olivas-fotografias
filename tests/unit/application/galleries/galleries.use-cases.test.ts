import { describe, expect, it } from "vitest";
import {
  AccessDeniedError,
  BusinessRuleError,
} from "@/domain/errors/domain-error";
import { galleryPinSchema } from "@/application/dtos/galleries";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderType } from "@/domain/enums/order-type";
import { NotFoundError, RateLimitExceededError } from "@/application/errors/application-error";
import { GetGalleryDetailsUseCase } from "@/application/use-cases/galleries/get-gallery-details.use-case";
import { UnlockGalleryByPinUseCase } from "@/application/use-cases/galleries/unlock-gallery-by-pin.use-case";
import { FinalizeSelectionCheckoutUseCase } from "@/application/use-cases/galleries/finalize-selection-checkout.use-case";
import { RequestOriginalDownloadUseCase } from "@/application/use-cases/galleries/request-original-download.use-case";
import {
  aDeliveredGallery,
  aPaidOrder,
  aPhoto,
  createHarness,
} from "../../../support/in-memory";

describe("Formato do PIN de álbum", () => {
  it.each(["0194", "01948", "019482", "DomPizza7"])("aceita %s preservando zeros à esquerda", (pin) => {
    expect(galleryPinSchema.parse(pin)).toBe(pin);
  });

  it.each(["123", "12345!", "12a4", "12-4", "12 4", " 1234", "1234 ", "1234\n", "１２３４", 1234])(
    "rejeita %j no cliente e no servidor",
    async (pin) => {
      expect(galleryPinSchema.safeParse(pin).success).toBe(false);
      const harness = createHarness();
      const useCase = new UnlockGalleryByPinUseCase({
        galleries: harness.repositories.galleries,
        hasher: harness.hasher,
        rateLimiter: harness.rateLimiter,
        logger: harness.logger,
      });
      await expect(useCase.execute({ galleryId: "gallery-1", pin, clientKey: "http" }))
        .rejects.toMatchObject({ name: "ZodError" });
      await expect(useCase.executeByEventName({ eventName: "Evento", pin }))
        .rejects.toMatchObject({ name: "ZodError" });
    },
  );
});

describe("UnlockGalleryByPinUseCase", () => {
  it("carrega somente as prévias do ID desbloqueado pelo nome", async () => {
    const harness = createHarness();
    const galleries = harness.repositories.galleries;
    galleries.seedGallery(aDeliveredGallery({ title: "Dom Pizzaria", pinHash: await harness.hasher.hash("Dom007") }));
    galleries.seedPhotos(aPhoto(), aPhoto({ id: "outra", galleryId: "outro" }));
    const deps = { ...harness, galleries };
    const { galleryId } = await new UnlockGalleryByPinUseCase(deps)
      .executeByEventName({ eventName: "Dom Pizzaria", pin: "Dom007" });
    const details = await new GetGalleryDetailsUseCase(deps).execute({ galleryId, pin: "Dom007" });
    expect(details.items).toHaveLength(1);
    expect(details.items[0]).toMatchObject({ photoId: "photo-1", previewUrl: expect.stringContaining("/previews/IMG_0001.jpg") });
  });

  it("abre álbum privado pelo nome do evento somente com o PIN correspondente", async () => {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(aDeliveredGallery({ title: "Formatura de João" }));
    const useCase = new UnlockGalleryByPinUseCase({
      galleries: harness.repositories.galleries,
      hasher: harness.hasher,
      rateLimiter: harness.rateLimiter,
      logger: harness.logger,
    });

    const eventName = "  FORMATURA DE JOAO ";
    const missingAlbum = useCase.executeByEventName({ eventName: "Outro evento", pin: "123456" });
    await expect(missingAlbum).rejects.toBeInstanceOf(AccessDeniedError);
    const missingAlbumError = await missingAlbum.catch((error: unknown) => error);
    await expect(useCase.executeByEventName({ eventName, pin: "014826" }))
      .rejects.toEqual(missingAlbumError);
    await expect(useCase.executeByEventName({ eventName, pin: "123456" }))
      .resolves.toMatchObject({ galleryId: "gallery-1", unlocked: true });
  });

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

describe("GetGalleryDetailsUseCase", () => {
  it.each([
    { state: "pendente", orderId: "pending-order" },
    { state: "incluso", includedInPackage: true },
    { state: "pago", paid: true, orderId: "paid-order" },
  ])("nunca assina o original de vídeo na rota de detalhes ($state)", async ({
    state, orderId, includedInPackage, paid,
  }) => {
    const harness = createHarness();
    const galleries = harness.repositories.galleries;
    const originalKey = "galleries/gallery-1/originals/VIDEO.mp4";
    galleries.seedGallery(aDeliveredGallery());
    galleries.seedPhotos(aPhoto({
      id: state,
      mediaType: GalleryMediaType.VIDEO,
      fileName: "VIDEO.mp4",
      originalKey,
      previewKey: undefined,
      orderId,
      includedInPackage,
      paid,
    }));

    const details = await new GetGalleryDetailsUseCase({ ...harness, galleries })
      .execute({ galleryId: "gallery-1", pin: "123456" });

    expect(details.items).toHaveLength(1);
    expect(details.items[0]).toMatchObject({
      photoId: state,
      previewUrl: null,
      previewExpiresAt: null,
    });
    expect(harness.storage.downloads).toEqual([]);
  });

  it("serve apenas a prévia do vídeo mesmo quando há direito ao original", async () => {
    const harness = createHarness();
    const galleries = harness.repositories.galleries;
    const originalKey = "galleries/gallery-1/originals/VIDEO.mp4";
    const previewKey = "galleries/gallery-1/previews/VIDEO.mp4";
    galleries.seedGallery(aDeliveredGallery());
    galleries.seedPhotos(aPhoto({
      id: "video-1",
      mediaType: GalleryMediaType.VIDEO,
      fileName: "VIDEO.mp4",
      originalKey,
      previewKey,
      orderId: "paid-order",
      includedInPackage: true,
      paid: true,
    }));

    const details = await new GetGalleryDetailsUseCase({ ...harness, galleries })
      .execute({ galleryId: "gallery-1", pin: "123456" });

    expect(details.items[0]?.previewUrl).toContain(previewKey);
    expect(harness.storage.downloads.map(({ key }) => key)).toEqual([previewKey]);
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
      phone: "11987654321",
      cpfCnpj: "00000000000",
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

  it("ignora mídias adquiridas reenviadas e cobra apenas a mídia nova", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(
      aPhoto({ id: "inclusa-1", includedInPackage: true }),
      aPhoto({ id: "inclusa-2", includedInPackage: true }),
      aPhoto({ id: "paga", paid: true, orderId: "pedido-pago" }),
    );

    const output = await useCase.execute({
      galleryId: "gallery-1",
      photoIds: ["inclusa-1", "paga", "photo-1"],
      phone: "11987654321",
      cpfCnpj: "00000000000",
      idempotencyKey: "selection-acquired-0001",
      paymentMethod: "PIX",
    });

    expect(output).toMatchObject({ selectedPhotos: 1, includedPhotos: 0, extraPhotos: 1, amountCents: 2500 });
    expect(harness.repositories.orders.all()[0]!.photoIds).toEqual(["photo-1"]);
  });

  it("mantém o conflito para mídias reservadas em um pedido pendente", async () => {
    const { harness, useCase } = setup();
    harness.repositories.galleries.seedPhotos(aPhoto({ id: "pendente", orderId: "pedido-pendente" }));

    await expect(useCase.execute({
      galleryId: "gallery-1",
      photoIds: ["pendente", "photo-1"],
      idempotencyKey: "selection-pending-0001",
      paymentMethod: "PIX",
    })).rejects.toMatchObject({ code: "PHOTO_RESERVATION_CONFLICT" });
    expect(harness.payments.charges).toHaveLength(0);
  });

  it("não cobra quando seleção cabe no pacote", async () => {
    const { harness, useCase } = setup();

    const output = await useCase.execute({
      galleryId: "gallery-1",
      photoIds: ["photo-1", "photo-2"],
      phone: "11987654321",
      cpfCnpj: "00000000000",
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
      phone: "11987654321",
      cpfCnpj: "00000000000",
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
        phone: "11987654321",
        cpfCnpj: "00000000000",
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
