import { describe, expect, it, vi } from "vitest";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { UpdateGalleryStatusUseCase } from "@/application/use-cases/admin/update-gallery-status.use-case";
import { ListPublicGalleriesUseCase } from "@/application/use-cases/public-store/list-public-galleries.use-case";
import { ListPublicGalleryPhotosUseCase } from "@/application/use-cases/public-store/list-public-gallery-photos.use-case";
import { PurchasePublicPhotosUseCase } from "@/application/use-cases/public-store/purchase-public-photos.use-case";
import {
  aDeliveredGallery,
  aGallery,
  aPhoto,
  createHarness,
} from "../../../support/in-memory";

function publicGallery(status = GalleryStatus.DELIVERED) {
  return aGallery({
    id: "gallery-public",
    type: GalleryType.PUBLIC_EVENT,
    pinHash: undefined,
    title: "Evento público",
    status,
  });
}

describe("ListPublicGalleriesUseCase", () => {
  it("não expõe nem consulta capas de álbuns privados na listagem pública", async () => {
    const harness = createHarness();
    const galleries = harness.repositories.galleries;
    const cover = aPhoto({
      id: "capa",
      previewKey: "previews/capa.jpg",
      originalKey: "originals/capa.jpg",
      displayOrder: 1,
    });
    galleries.seedGallery(
      aDeliveredGallery({ title: "Ensaio ao entardecer", coverPhotoId: cover.id }),
    );
    galleries.seedPhotos(
      aPhoto({ id: "outra-foto", previewKey: "previews/outra-foto.jpg" }),
      cover,
    );
    const findPhotoById = vi.spyOn(galleries, "findPhotoById");
    const listPhotos = vi.spyOn(galleries, "listPhotos");
    const createDownloadUrl = vi.spyOn(harness.storage, "createDownloadUrl");

    const output = await new ListPublicGalleriesUseCase({
      galleries,
      storage: harness.storage,
      now: harness.now,
    }).execute();

    expect(output).toMatchObject({ items: [], hasPublishedPrivateAlbums: true });
    expect(JSON.stringify(output)).not.toContain("Ensaio ao entardecer");
    expect(findPhotoById).not.toHaveBeenCalled();
    expect(listPhotos).not.toHaveBeenCalled();
    expect(createDownloadUrl).not.toHaveBeenCalled();
    expect(harness.storage.downloads).toEqual([]);
  });

  it("não habilita o card privado para rascunhos, arquivados ou publicados vencidos", async () => {
    const harness = createHarness();
    const { galleries } = harness.repositories;
    galleries.seedGallery(
      aGallery({ id: "draft" }),
      aGallery({ id: "archived", status: GalleryStatus.ARCHIVED }),
      aGallery({ id: "expired", status: GalleryStatus.DELIVERED, expiresAt: harness.now() }),
      publicGallery(),
    );
    const useCase = new ListPublicGalleriesUseCase({ ...harness, galleries });
    expect((await useCase.execute()).hasPublishedPrivateAlbums).toBe(false);
    galleries.seedGallery(aGallery({ id: "legacy-published", status: GalleryStatus.READY }));
    expect((await useCase.execute()).hasPublishedPrivateAlbums).toBe(true);
  });

  it("oculta álbuns privados e inativos, assinando apenas a capa pública", async () => {
    const harness = createHarness();
    const galleries = harness.repositories.galleries;
    galleries.seedGallery(aDeliveredGallery());
    galleries.seedGallery(aDeliveredGallery({ id: "capa-privada", coverPhotoId: "foto-publica" }));
    galleries.seedGallery(aGallery({ id: "rascunho" }));
    galleries.seedGallery(aGallery({ id: "expirado", status: GalleryStatus.READY, expiresAt: new Date(harness.now().getTime() - 1000), createdAt: new Date(harness.now().getTime() - 2000) }));
    galleries.seedGallery(publicGallery());
    galleries.seedPhotos(
      aPhoto(),
      aPhoto({ id: "foto-publica", galleryId: "gallery-public", previewKey: "previews/publica.jpg" }),
    );

    const output = await new ListPublicGalleriesUseCase({
      galleries,
      storage: harness.storage,
      now: harness.now,
    }).execute();

    expect(output.items).toEqual([
      expect.objectContaining({
        galleryId: "gallery-public",
        title: "Evento público",
        coverPreviewUrl: "https://r2.test/previews/publica.jpg?sig=test&ttl=300",
      }),
    ]);
    expect(harness.storage.downloads).toEqual([{ key: "previews/publica.jpg", expiresInSeconds: 300 }]);
  });
});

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
  function setup(status = GalleryStatus.DELIVERED) {
    const harness = createHarness();
    harness.repositories.galleries.seedGallery(publicGallery(status));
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

  it("libera o checkout múltiplo assim que o admin publica o evento", async () => {
    const { harness, useCase } = setup(GalleryStatus.DRAFT);
    const purchase = {
      galleryId: "gallery-public",
      photoIds: ["p1", "p2"],
      phone: "11987654321",
      cpfCnpj: "00000000000",
      idempotencyKey: "public-key-0001",
      downloadToken: "a".repeat(64),
      paymentMethod: "CREDIT_CARD",
    };
    await expect(useCase.execute(purchase)).rejects.toBeInstanceOf(BusinessRuleError);
    const publish = new UpdateGalleryStatusUseCase({
      galleries: harness.repositories.galleries,
      logger: harness.logger,
      now: harness.now,
    });
    await publish.execute({ galleryId: purchase.galleryId, status: GalleryStatus.DELIVERED });
    const output = await useCase.execute(purchase);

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
