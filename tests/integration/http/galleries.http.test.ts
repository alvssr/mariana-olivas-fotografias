import { setupHttpHarness, adminHeaders, asaasWebhookHeaders, galleryCredentials, post } from "./http-test-helpers";
import { expect, it, vi } from "vitest";
import { POST as webhook } from "@/app/api/webhooks/payments/route";
import { POST as unlock } from "@/app/api/galleries/unlock/route";
import { POST as download } from "@/app/api/galleries/download/route";
import { POST as checkout } from "@/app/api/galleries/checkout/route";
import { GET as details } from "@/app/api/galleries/details/route";
import { POST as purchase } from "@/app/api/store/purchase/route";
import { POST as uploads } from "@/app/api/admin/uploads/route";
import { DELETE as deleteGallery } from "@/app/api/admin/galleries/[id]/route";
import { DELETE as deleteGalleryMedia } from "@/app/api/admin/galleries/[id]/media/route";
import { GET as publicGalleries } from "@/app/api/store/galleries/route";
import { GET as publicPhotos } from "@/app/api/store/photos/route";
import { GalleryType } from "@/domain/enums/gallery-type";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { OrderType } from "@/domain/enums/order-type";
import { aDeliveredGallery, aGallery, aPhoto, anOrder, aPaidOrder } from "../../support/in-memory";

const getHarness = setupHttpHarness();

async function galleryDeletionRequest(mediaIds?: string[]) {
  return new Request(`https://studio.test/api/admin/galleries/gallery-1${mediaIds ? "/media" : ""}`, {
    method: "DELETE",
    headers: await adminHeaders(),
    body: mediaIds ? JSON.stringify({ photoIds: mediaIds }) : undefined,
  });
}

it("bloqueia detalhes, desbloqueio, seleção e original no instante de expiração", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aGallery({
    status: GalleryStatus.DELIVERED, expiresAt: h.now(),
  }));
  h.repositories.galleries.seedPhotos(aPhoto({ includedInPackage: true }));
  const verify = vi.spyOn(h.hasher, "verify");
  const responses = await Promise.all([
    details(new Request("https://studio.test/api/galleries/details?galleryId=gallery-1", {
      headers: { "x-gallery-pin": galleryCredentials.pin },
    })),
    unlock(post(galleryCredentials)),
    checkout(post({ ...galleryCredentials, photoIds: ["photo-1"], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX", idempotencyKey: "expired-selection" })),
    download(post({ ...galleryCredentials, photoId: "photo-1" })),
  ]);
  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ message: "Galeria expirada." });
  }
  expect(verify).not.toHaveBeenCalled();
  expect(h.storage.downloads).toHaveLength(0);
  expect(h.payments.charges).toHaveLength(0);
});

it("não expõe álbum privado nem assina capa na vitrine pública antes do PIN", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({
    title: "Ensaio Sigiloso",
    coverPhotoId: "capa-privada",
  }));
  h.repositories.galleries.seedPhotos(
    aPhoto({
      id: "capa-privada",
      previewKey: "previews/capa-privada.jpg",
      originalKey: "originals/capa-privada.jpg",
    }),
  );

  const response = await publicGalleries(new Request("https://studio.test/api/store/galleries"));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toEqual({ items: [] });
  expect(JSON.stringify(body)).not.toContain("Ensaio Sigiloso");
  expect(JSON.stringify(body)).not.toContain("gallery-1");
  expect(h.storage.downloads).toEqual([]);

  const detailsResponse = await details(
    new Request("https://studio.test/api/galleries/details?galleryId=gallery-1"),
  );
  expect(detailsResponse.status).toBe(403);
  expect(await detailsResponse.text()).not.toContain("Ensaio Sigiloso");
  expect(h.storage.downloads).toEqual([]);
});

it("omite álbum público expirado da vitrine e bloqueia prévias e compra", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aGallery({
    type: GalleryType.PUBLIC_EVENT, status: GalleryStatus.DELIVERED, expiresAt: h.now(),
  }));
  h.repositories.galleries.seedPhotos(aPhoto());

  expect(await (await publicGalleries(new Request("https://studio.test/api/store/galleries"))).json())
    .toEqual({ items: [] });
  expect((await publicPhotos(new Request("https://studio.test/api/store/photos?galleryId=gallery-1"))).status)
    .toBe(403);
  expect((await purchase(post({
    galleryId: "gallery-1", photoIds: ["photo-1"], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX",
    idempotencyKey: "expired-purchase", downloadToken: "a".repeat(64),
  }))).status).toBe(403);
  expect(h.storage.downloads).toHaveLength(0);
  expect(h.payments.charges).toHaveLength(0);
});

it("limita PIN mesmo alternando rotas e clientKey", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  expect((await unlock(post(galleryCredentials))).status).toBe(200);
  for (let i = 0; i < 5; i++) {
    expect((await unlock(post({ ...galleryCredentials, pin: "000000", clientKey: String(i) }))).status).toBe(403);
  }
  const verify = vi.spyOn(h.hasher, "verify");
  const result = await download(post({ ...galleryCredentials, photoId: "photo-1" }));
  expect(result.status).toBe(429);
  expect(verify).not.toHaveBeenCalled();
  expect(result.headers.get("Retry-After")).toBeTruthy();
  expect(JSON.stringify(h.logger)).not.toContain("000000");
});

it("exige pedido pago e vinculado antes de assinar o original", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  h.repositories.galleries.seedPhotos(aPhoto({ paid: true, orderId: "order-1" }));
  h.repositories.orders.seed(anOrder(), aPaidOrder({ id: "another" }));
  const input = { ...galleryCredentials, photoId: "photo-1" };
  expect((await download(post(input))).status).toBe(403);
  expect((await download(post({ ...input, orderId: "another" }))).status).toBe(403);
  expect(h.storage.downloads).toHaveLength(0);
  h.repositories.orders.seed(aPaidOrder());
  const consume = vi.spyOn(h.rateLimiter, "consume");
  const verify = vi.spyOn(h.hasher, "verify");
  expect((await download(post(input))).status).toBe(200);
  expect(consume).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ key: "gallery-pin:gallery-1:http" }));
  expect(verify).toHaveBeenCalledExactlyOnceWith(galleryCredentials.pin, "argon2id$123456");
  expect(consume.mock.invocationCallOrder[0]).toBeLessThan(verify.mock.invocationCallOrder[0]!);
});

it("bloqueia a consulta de detalhes antes de executar o hash do PIN", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  for (let i = 0; i < 5; i++) {
    expect((await unlock(post({ ...galleryCredentials, pin: "000000" }))).status).toBe(403);
  }
  const verify = vi.spyOn(h.hasher, "verify");
  const response = await details(new Request("https://studio.test/api/galleries/details?galleryId=gallery-1", {
    headers: { "x-gallery-pin": galleryCredentials.pin },
  }));
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBeTruthy();
  expect(verify).not.toHaveBeenCalled();
});

it("mantém o código fora das respostas públicas e exige-o para o original", async () => {
  const h = getHarness();
  const galleryId = "public-gallery";
  const photoId = "public-photo";
  const downloadToken = "f".repeat(64);
  h.repositories.galleries.seedGallery(aDeliveredGallery({
    id: galleryId, type: GalleryType.PUBLIC_EVENT, pinHash: undefined,
  }));
  h.repositories.galleries.seedPhotos(aPhoto({ id: photoId, galleryId }));
  const checkout = await purchase(post({
    galleryId, photoIds: [photoId], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX",
    idempotencyKey: "public-checkout", downloadToken,
  }));
  expect(checkout.status).toBe(200);
  const result = await checkout.json();
  expect(result).not.toHaveProperty("orderId");
  expect(JSON.stringify(result)).not.toContain(downloadToken);
  const orderId = h.repositories.orders.all()[0]!.id;
  const event = {
    id: "public-received", event: "PAYMENT_RECEIVED",
    payment: { id: result.externalId, value: result.amountCents / 100 },
  };
  expect((await webhook(post(event, asaasWebhookHeaders))).status).toBe(200);
  const listed = await details(new Request(`https://studio.test/api/galleries/details?galleryId=${galleryId}`));
  expect(listed.status).toBe(200);
  expect((await listed.json()).items[0]).not.toHaveProperty("orderId");

  const signedPreviews = h.storage.downloads.length;
  h.repositories.orders.seed(aPaidOrder({
    id: "other-buyer", galleryId, type: OrderType.ALBUM, photoIds: ["other-photo"],
  }));
  await h.repositories.orders.setDownloadToken("other-buyer", "b".repeat(64));
  expect((await download(post({ galleryId, photoId, orderId }))).status).toBe(403);
  expect((await download(post({ galleryId, photoId, downloadToken: "a".repeat(64) }))).status).toBe(403);
  expect((await download(post({ galleryId, photoId, downloadToken: "b".repeat(64) }))).status).toBe(403);
  expect(h.storage.downloads).toHaveLength(signedPreviews);
  expect((await download(post({ galleryId, photoId, downloadToken }))).status).toBe(200);
  expect(h.storage.downloads).toHaveLength(signedPreviews + 1);
  expect(JSON.stringify(h.logger.entries)).not.toContain(orderId);
  expect(JSON.stringify(h.logger.entries)).not.toContain(downloadToken);
});

it("emite tickets de upload em lote somente para o administrador", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  const input = {
    galleryId: "gallery-1",
    files: [{
      fileName: "original.jpg", contentType: "image/jpeg",
      sizeBytes: 1024, width: 80, height: 60,
    }],
  };
  expect((await uploads(post(input))).status).toBe(401);
  const headers = await adminHeaders();
  const oversized = { ...input, files: [{ ...input.files[0], sizeBytes: 50 * 1024 * 1024 + 1 }] };
  expect((await uploads(post(oversized, headers))).status).toBe(400);
  const response = await uploads(post(input, headers));
  expect(response.status).toBe(200);
  expect((await response.json()).uploads).toHaveLength(1);
});

it("bloqueia a compra em álbum READY antes de criar cobrança", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aGallery({ type: GalleryType.PUBLIC_EVENT, status: GalleryStatus.READY }));
  h.repositories.galleries.seedPhotos(aPhoto());
  const response = await purchase(post({
    galleryId: "gallery-1", photoIds: ["photo-1"], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX",
    idempotencyKey: "ready-album", downloadToken: "b".repeat(64),
  }));
  expect(response.status).toBe(409);
  expect(h.repositories.orders.all()).toHaveLength(0);
  expect(h.payments.charges).toHaveLength(0);
});

it("protege DELETE de álbum sem autenticação e mantém banco e storage intactos", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aGallery());
  h.repositories.galleries.seedPhotos(aPhoto());
  const response = await deleteGallery(new Request(
    "https://studio.test/api/admin/galleries/gallery-1", { method: "DELETE" },
  ));

  expect(response.status).toBe(401);
  expect(await h.repositories.galleries.findById("gallery-1")).not.toBeNull();
  expect(h.storage.deleted).toEqual([]);
});

it.each([GalleryType.PRIVATE, GalleryType.PUBLIC_EVENT])("confirma a exclusão de álbum %s antes de remover originais e prévias", async (type) => {
  const h = getHarness();
  const gallery = aGallery({ type });
  const photo = aPhoto({ includedInPackage: type === GalleryType.PRIVATE });
  h.repositories.galleries.seedGallery(gallery);
  h.repositories.galleries.seedPhotos(photo);
  const deleteObject = vi.spyOn(h.storage, "deleteObject").mockImplementation(async (key) => {
    expect(await h.repositories.galleries.findById(gallery.id)).toBeNull();
    expect(await h.repositories.galleries.findPhotoById(photo.id)).toBeNull();
    expect(await h.repositories.galleries.listPendingMediaCleanup(gallery.id)).toContain(key);
    h.storage.deleted.push(key);
  });

  const response = await deleteGallery(await galleryDeletionRequest());

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ id: gallery.id, title: gallery.title, removedPhotoCount: 1 });
  expect(deleteObject).toHaveBeenCalledTimes(2);
  expect(h.storage.deleted).toEqual(expect.arrayContaining([photo.originalKey, photo.previewKey]));
  expect(await h.repositories.galleries.listPendingMediaCleanup(gallery.id)).toEqual([]);
});

it.each([
  { paid: true, orderId: "order-paid" },
  { orderId: "order-1" },
])("recusa DELETE de álbum com mídia protegida (%j)", async (flags) => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aGallery());
  h.repositories.galleries.seedPhotos(aPhoto(flags));

  expect((await deleteGallery(await galleryDeletionRequest())).status).toBe(409);
  expect(await h.repositories.galleries.findPhotoById("photo-1")).not.toBeNull();
  expect(await h.repositories.galleries.listPendingMediaCleanup("gallery-1")).toEqual([]);
  expect(h.storage.deleted).toEqual([]);
});

it("preserva mídias de álbum público registradas em pedido pago", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  h.repositories.galleries.seedPhotos(aPhoto());
  h.repositories.orders.seed(aPaidOrder({
    type: OrderType.ALBUM, galleryId: "gallery-1", photoIds: ["photo-1"],
  }));

  expect((await deleteGallery(await galleryDeletionRequest())).status).toBe(409);
  expect(await h.repositories.galleries.findPhotoById("photo-1")).not.toBeNull();
  expect(h.storage.deleted).toEqual([]);
});

it.each([false, true])("retoma a limpeza parcial com DELETE repetido (somente mídias: %s)", async (mediaOnly) => {
  const h = getHarness();
  const first = aPhoto();
  const second = aPhoto({ id: "photo-2", originalKey: "galleries/gallery-1/originals/second.jpg" });
  h.repositories.galleries.seedGallery(aGallery());
  h.repositories.galleries.seedPhotos(first, second);
  const requestedIds = mediaOnly ? [first.id, second.id] : undefined;
  const handler = mediaOnly ? deleteGalleryMedia : deleteGallery;
  const deleteObject = vi.spyOn(h.storage, "deleteObject").mockImplementation(async (key) => {
    if (key === first.originalKey) throw new Error("storage indisponível");
    h.storage.deleted.push(key);
  });

  expect((await handler(await galleryDeletionRequest(requestedIds))).status).toBe(200);
  expect(await h.repositories.galleries.findPhotosByGalleryId("gallery-1")).toEqual([]);
  expect(Boolean(await h.repositories.galleries.findById("gallery-1"))).toBe(mediaOnly);
  expect(await h.repositories.galleries.listPendingMediaCleanup("gallery-1")).toEqual([first.originalKey]);
  expect(h.storage.deleted).toEqual(expect.arrayContaining([second.originalKey, first.previewKey]));

  deleteObject.mockClear();
  deleteObject.mockImplementation(async (key) => { h.storage.deleted.push(key); });
  expect((await handler(await galleryDeletionRequest(requestedIds))).status).toBe(404);
  expect(deleteObject).toHaveBeenCalledExactlyOnceWith(first.originalKey);
  expect(await h.repositories.galleries.listPendingMediaCleanup("gallery-1")).toEqual([]);
});
