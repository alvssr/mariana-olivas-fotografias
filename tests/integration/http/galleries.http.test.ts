import { setupHttpHarness, adminHeaders, asaasWebhookHeaders, galleryCredentials, post } from "./http-test-helpers";
import { expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import GaleriaPage from "@/app/galeria/[slug]/page";
import { POST as webhook } from "@/app/api/webhooks/payments/route";
import { POST as unlock } from "@/app/api/galleries/unlock/route";
import { POST as download } from "@/app/api/galleries/download/route";
import { POST as checkout } from "@/app/api/galleries/checkout/route";
import { GET as details } from "@/app/api/galleries/details/route";
import { POST as purchase } from "@/app/api/store/purchase/route";
import { POST as uploads } from "@/app/api/admin/uploads/route";
import { POST as derivatives } from "@/app/api/admin/derivatives/route";
import { DELETE as deleteGallery, GET as archivePreview, PATCH as updateGallery } from "@/app/api/admin/galleries/[id]/route";
import { POST as createGallery } from "@/app/api/admin/galleries/route";
import { DELETE as deleteGalleryMedia } from "@/app/api/admin/galleries/[id]/media/route";
import { GET as publicGalleries } from "@/app/api/store/galleries/route";
import { GET as publicPhotos } from "@/app/api/store/photos/route";
import { GalleryType } from "@/domain/enums/gallery-type";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { OrderType } from "@/domain/enums/order-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { ExpireGalleriesUseCase } from "@/application/use-cases/admin/expire-galleries.use-case";
import { defaultSiteContent } from "@/application/use-cases/site-content";
import { ALBUM_DELIVERY_WINDOW_MS } from "@/domain/services/album-delivery";
import { aDeliveredGallery, aGallery, aPhoto, anOrder, aPaidOrder } from "../../support/in-memory";

const getHarness = setupHttpHarness();

async function renderAlbumLogin(slug: string) {
  const stream = await renderToReadableStream(createElement(GaleriaPage, { params: Promise.resolve({ slug }) }));
  await stream.allReady;
  return new Response(stream).text();
}

it("renderiza só a capa derivada selecionada para o álbum do link, sem listar álbuns", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(
    aDeliveredGallery({ title: "Título privado", coverPhotoId: "photo-1", expiresAt: new Date(h.now().getTime() + 90_000) }),
    aDeliveredGallery({ id: "outro-album", title: "Outro título privado", coverPhotoId: "other-cover" }),
  );
  const cover = aPhoto();
  h.repositories.galleries.seedPhotos(
    cover,
    aPhoto({ id: "other-cover", galleryId: "outro-album", previewKey: "previews/other-cover.jpg" }),
  );
  const listAll = vi.spyOn(h.repositories.galleries, "listAll");

  const html = await renderAlbumLogin("gallery-1");
  expect(html).toContain(`https://r2.test/${cover.previewKey}`);
  expect(html).toContain('alt="Capa do álbum privado"');
  expect(html).toContain('name="pin"');
  for (const privateValue of [cover.originalKey, "other-cover", "Título privado", "Outro título privado", 'name="eventName"']) {
    expect(html).not.toContain(privateValue);
  }
  expect(listAll).not.toHaveBeenCalled();
  expect(h.storage.downloads).toEqual([{ key: cover.previewKey, expiresInSeconds: 90 }]);
});

it("renderiza a capa do estúdio quando não há capa ou a foto pertence a outro álbum", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(
    aDeliveredGallery(),
    aDeliveredGallery({ id: "capa-invalida", coverPhotoId: "photo-1" }),
  );
  h.repositories.galleries.seedPhotos(aPhoto());
  for (const id of ["gallery-1", "capa-invalida"]) {
    const html = await renderAlbumLogin(id);
    expect(html).toContain(`alt="${defaultSiteContent().hero.imageAlt}"`);
    expect(html).not.toContain("/previews/");
  }
  expect(h.storage.downloads).toEqual([]);
});

it("exige o ID do link e o PIN desse álbum, sem descobrir outro pelo nome ou PIN", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(
    aDeliveredGallery(),
    aDeliveredGallery({ id: "outro-album", title: "Evento privado", pinHash: "argon2id$Outro6" }),
  );
  const listAll = vi.spyOn(h.repositories.galleries, "listAll");
  expect((await unlock(post({ eventName: "Evento privado", pin: "Outro6" }))).status).toBe(400);
  expect((await unlock(post({ galleryId: "gallery-1", pin: "Outro6" }))).status).toBe(403);
  const response = await unlock(post(galleryCredentials));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ galleryId: "gallery-1", unlocked: true });
  expect(listAll).not.toHaveBeenCalled();
});

async function galleryDeletionRequest(mediaIds?: string[], confirmedOrderCount?: number) {
  return new Request(`https://studio.test/api/admin/galleries/gallery-1${mediaIds ? "/media" : ""}`, {
    method: "DELETE",
    headers: await adminHeaders(),
    body: mediaIds ? JSON.stringify({ photoIds: mediaIds }) :
      confirmedOrderCount === undefined ? undefined : JSON.stringify({ confirmedOrderCount }),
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
  expect(body).toMatchObject({ items: [], hasPublishedPrivateAlbums: true });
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

it("assina só a derivação pública e omite qualquer prévia ou capa que aponte para o original", async () => {
  const h = getHarness();
  const originalKey = "galleries/gallery-1/originals/sem-previa.jpg";
  const previewKey = "galleries/gallery-1/previews/photo-1.jpg";
  h.repositories.galleries.seedGallery(aGallery({
    type: GalleryType.PUBLIC_EVENT, status: GalleryStatus.DELIVERED, coverPhotoId: "sem-previa",
  }));
  h.repositories.galleries.seedPhotos(
    aPhoto({ id: "sem-previa", originalKey, previewKey: originalKey, displayOrder: 0 }),
    aPhoto({ id: "photo-1", previewKey, displayOrder: 1 }),
  );

  const cover = await publicGalleries(new Request("https://studio.test/api/store/galleries"));
  expect(await cover.json()).toMatchObject({ items: [{ coverPreviewUrl: null }] });
  const photos = await publicPhotos(new Request("https://studio.test/api/store/photos?galleryId=gallery-1"));
  expect(await photos.json()).toMatchObject({
    items: [
      { photoId: "sem-previa", previewUrl: null },
      { photoId: "photo-1", previewUrl: expect.stringContaining(previewKey) },
    ],
  });
  expect((await download(post({ galleryId: "gallery-1", photoId: "photo-1" }))).status).toBe(403);
  expect(h.storage.downloads).toEqual([{ key: previewKey, expiresInSeconds: 300 }]);
});

it("omite álbum público expirado da vitrine e bloqueia prévias e compra", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aGallery({
    type: GalleryType.PUBLIC_EVENT, status: GalleryStatus.DELIVERED, expiresAt: h.now(),
  }));
  h.repositories.galleries.seedPhotos(aPhoto());

  expect(await (await publicGalleries(new Request("https://studio.test/api/store/galleries"))).json())
    .toMatchObject({ items: [], hasPublishedPrivateAlbums: false });
  expect((await publicPhotos(new Request("https://studio.test/api/store/photos?galleryId=gallery-1"))).status)
    .toBe(403);
  expect((await purchase(post({
    galleryId: "gallery-1", photoIds: ["photo-1"], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX",
    idempotencyKey: "expired-purchase", downloadToken: "a".repeat(64),
  }))).status).toBe(403);
  expect(h.storage.downloads).toHaveLength(0);
  expect(h.payments.charges).toHaveLength(0);
});

it("limits PIN guesses across routes even with different untrusted client keys", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  expect((await unlock(post(galleryCredentials))).status).toBe(200);
  for (let i = 0; i < 5; i++) {
    expect((await unlock(post({ ...galleryCredentials, pin: "000000", clientKey: String(i) }, {
      "x-forwarded-for": `198.51.100.${i + 1}`,
    }))).status).toBe(403);
  }
  const verify = vi.spyOn(h.hasher, "verify");
  const result = await download(post({ ...galleryCredentials, pin: "000001", photoId: "photo-1" }));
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
  const consume = vi.spyOn(h.rateLimiter, "consume");
  const verify = vi.spyOn(h.hasher, "verify");
  expect((await download(post(input))).status).toBe(403);
  expect((await download(post({ ...input, orderId: "another" }))).status).toBe(403);
  expect(h.storage.downloads).toHaveLength(0);
  h.repositories.orders.seed(aPaidOrder());
  expect(consume).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ key: "gallery-pin:gallery-1:http" }));
  expect(verify).toHaveBeenCalledExactlyOnceWith(galleryCredentials.pin, "argon2id$123456");
  expect(consume.mock.invocationCallOrder[0]).toBeLessThan(verify.mock.invocationCallOrder[0]!);
  expect((await download(post(input))).status).toBe(200);
  expect((await download(post({ ...input, orderId: "another" }))).status).toBe(403);
  expect(verify).toHaveBeenCalledTimes(1);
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
    expect((await h.repositories.galleries.findById(gallery.id))?.status).toBe(GalleryStatus.ARCHIVED);
    expect(await h.repositories.galleries.findPhotoById(photo.id)).toBeNull();
    expect(await h.repositories.galleries.listPendingMediaCleanup(gallery.id)).toContain(key);
    h.storage.deleted.push(key);
  });

  const response = await deleteGallery(await galleryDeletionRequest());

  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ id: gallery.id, title: gallery.title, removedPhotoCount: 1 });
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

it("arquiva álbum público vendido mediante confirmação e mantém pedido e originais comprados", async () => {
  const h = getHarness();
  const gallery = aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT });
  const paid = aPhoto();
  const unused = aPhoto({ id: "unused", originalKey: "galleries/gallery-1/originals/unused.jpg", previewKey: undefined });
  h.repositories.galleries.seedGallery(gallery);
  h.repositories.galleries.seedPhotos(paid, unused);
  const order = aPaidOrder({
    type: OrderType.ALBUM, galleryId: "gallery-1", photoIds: ["photo-1"],
  });
  h.repositories.orders.seed(order);
  const token = "a".repeat(64);
  await h.repositories.orders.setDownloadToken(order.id, token);

  const preview = await archivePreview(new Request("https://studio.test/api/admin/galleries/gallery-1", {
    headers: await adminHeaders(),
  }));
  expect(await preview.json()).toMatchObject({ linkedOrderCount: 1, removedPhotoCount: 1, retainedPhotoCount: 1 });
  expect((await deleteGallery(await galleryDeletionRequest())).status).toBe(409);
  expect(h.storage.deleted).toEqual([]);
  expect((await deleteGallery(await galleryDeletionRequest(undefined, 1))).status).toBe(200);
  expect(gallery.status).toBe(GalleryStatus.ARCHIVED);
  expect(await h.repositories.orders.findById(order.id)).toBe(order);
  expect(h.storage.deleted).toEqual([unused.originalKey]);
  expect(await (await publicGalleries(new Request("https://studio.test/api/store/galleries"))).json()).toMatchObject({ items: [] });
  expect((await download(post({ galleryId: gallery.id, photoId: paid.id, downloadToken: token }))).status).toBe(200);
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
  expect((await h.repositories.galleries.findById("gallery-1"))?.status)
    .toBe(mediaOnly ? GalleryStatus.DRAFT : GalleryStatus.ARCHIVED);
  expect(await h.repositories.galleries.listPendingMediaCleanup("gallery-1")).toEqual([first.originalKey]);
  expect(h.storage.deleted).toEqual(expect.arrayContaining([second.originalKey, first.previewKey]));

  deleteObject.mockClear();
  deleteObject.mockImplementation(async (key) => { h.storage.deleted.push(key); });
  expect((await handler(await galleryDeletionRequest(requestedIds))).status).toBe(mediaOnly ? 404 : 200);
  expect(deleteObject).toHaveBeenCalledExactlyOnceWith(first.originalKey);
  expect(await h.repositories.galleries.listPendingMediaCleanup("gallery-1")).toEqual([]);
});

it("impede compra avulsa entre a emissão do upload e a publicação da prévia", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  const galleryId = "gallery-1";
  const headers = await adminHeaders();
  const ticket = await uploads(post({
    galleryId,
    files: [{ fileName: "evento.jpg", contentType: "image/jpeg", sizeBytes: 1024, width: 80, height: 60 }],
  }, headers));
  expect(ticket.status).toBe(200);
  const { uploads: [{ photoId }] } = await ticket.json();
  const input = {
    galleryId, photoIds: [photoId], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX",
    idempotencyKey: "processed-purchase", downloadToken: "e".repeat(64),
  };
  const blocked = await purchase(post(input));
  expect(blocked.status).toBe(409);
  expect(await blocked.json()).toMatchObject({ message: expect.stringContaining("ainda estão sendo processadas") });
  expect(h.payments.charges).toHaveLength(0);
  expect(h.repositories.orders.all()).toHaveLength(0);

  const processed = await derivatives(post({ galleryId, photoIds: [photoId] }, headers));
  expect(processed.status).toBe(200);
  expect(await processed.json()).toMatchObject({ processed: 1 });
  expect((await purchase(post(input))).status).toBe(200);
  expect(h.payments.charges).toHaveLength(1);
});

it("persiste e permite limpar a data de expiração por configuração do Admin", async () => {
  const h = getHarness();
  const headers = await adminHeaders();
  const expiresAt = new Date(h.now().getTime() + 60_000).toISOString();
  const response = await createGallery(post({ title: "Evento", type: GalleryType.PUBLIC_EVENT, photoPriceCents: 1000, expiresAt }, headers));
  const created = await response.json();
  expect(created).toMatchObject({ expiresAt });
  const edit = (value: string | null) => updateGallery(new Request(`https://studio.test/api/admin/galleries/${created.id}`, {
    method: "PATCH", headers, body: JSON.stringify({ expiresAt: value }),
  }));
  expect((await edit("inválida")).status).toBe(400);
  expect(await (await edit(null)).json()).toMatchObject({ expiresAt: null });
  expect(await (await edit(expiresAt)).json()).toMatchObject({ expiresAt });
});

it("simula e repete a limpeza sem tocar pedidos em aberto nem entregas privadas válidas", async () => {
  const h = getHarness();
  const gallery = aGallery({ status: GalleryStatus.DELIVERED, expiresAt: h.now() });
  const paid = aPhoto({ paid: true, orderId: "paid" });
  const pending = aPhoto({ id: "pending-photo", orderId: "pending", originalKey: "galleries/gallery-1/originals/pending.jpg" });
  const unused = aPhoto({ id: "unused", originalKey: "galleries/gallery-1/originals/unused.jpg", previewKey: undefined });
  h.repositories.galleries.seedGallery(gallery);
  h.repositories.galleries.seedPhotos(paid, pending, unused);
  const paidOrder = aPaidOrder({ id: "paid", photoIds: [paid.id] });
  const pendingOrder = anOrder({ id: "pending", photoIds: [pending.id], status: OrderStatus.AWAITING_PAYMENT });
  h.repositories.orders.seed(paidOrder, pendingOrder);
  const job = new ExpireGalleriesUseCase({ ...h, galleries: h.repositories.galleries });
  expect(await job.execute(true)).toMatchObject({ archived: 1, removedMedia: 1, retainedMedia: 2 });
  expect(h.storage.deleted).toEqual([]);
  expect(gallery.status).toBe(GalleryStatus.DELIVERED);
  expect(await job.execute(false)).toMatchObject({ archived: 1, removedMedia: 1, retainedMedia: 2, failures: 0 });
  expect(h.storage.deleted).toEqual([unused.originalKey]);
  expect(gallery.status).toBe(GalleryStatus.ARCHIVED);
  const read = await details(new Request("https://studio.test/api/galleries/details?galleryId=gallery-1", {
    headers: { "x-gallery-pin": galleryCredentials.pin },
  }));
  expect(await read.json()).toMatchObject({ deliveryOnly: true, items: [{ photoId: paid.id, previewUrl: null }] });
  expect((await download(post({ ...galleryCredentials, photoId: paid.id }))).status).toBe(200);

  h.clock.date = new Date(h.now().getTime() + ALBUM_DELIVERY_WINDOW_MS);
  expect((await download(post({ ...galleryCredentials, photoId: paid.id }))).status).toBe(403);
  expect(await job.execute(false)).toMatchObject({ archived: 0, removedMedia: 1, retainedMedia: 1, failures: 0 });
  expect(await job.execute(false)).toMatchObject({ archived: 0, removedMedia: 0, retainedMedia: 1, failures: 0 });
  expect(await h.repositories.galleries.findPhotoById(pending.id)).not.toBeNull();
  expect(await h.repositories.orders.findById(paidOrder.id)).toBe(paidOrder);
  expect(await h.repositories.orders.findById(pendingOrder.id)).toBe(pendingOrder);
});
