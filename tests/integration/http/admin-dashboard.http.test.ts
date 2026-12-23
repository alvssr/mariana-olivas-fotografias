import { setupHttpHarness, adminHeaders, post } from "./http-test-helpers";
import { expect, it, vi } from "vitest";
import { GET as dashboard } from "@/app/api/admin/dashboard/route";
import { GET as details, POST as resend } from "@/app/api/admin/orders/details/route";
import { POST as cartStatus } from "@/app/api/store/cart/status/route";
import { POST as download } from "@/app/api/galleries/download/route";
import { getContainer } from "@/infrastructure/composition/container";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Money } from "@/domain/value-objects/money";
import { aTransaction, aPaidOrder, aDeliveredGallery, aPhoto } from "../../support/in-memory";
import { CSV_EXPORT_LIMIT } from "@/application/use-cases/admin/financial-dashboard-helpers";

const getHarness = setupHttpHarness();

it("exige JWT administrativo válido", async () => {
  expect((await dashboard(new Request("https://studio.test"))).status).toBe(401);
  const result = await dashboard(new Request("https://studio.test", {
    headers: await adminHeaders(),
  }));
  expect(result.status).toBe(200);
});

it("filtra extrato do dashboard e exporta CSV filtrado", async () => {
  const h = getHarness();
  const disputedPackage = aPaidOrder({ id: "order-package", type: OrderType.PACKAGE });
  disputedPackage.markDisputed(h.now());
  h.repositories.orders.seed(
    disputedPackage,
    aPaidOrder({ id: "order-album", type: OrderType.ALBUM }),
  );
  const card = aTransaction({
    id: "tx-card",
    orderId: "order-package",
    amount: Money.fromCents(3000),
    method: PaymentMethod.CREDIT_CARD,
    externalId: "pay_card",
  });
  card.markPaid(h.now());
  const pix = aTransaction({
    id: "tx-pix",
    orderId: "order-album",
    amount: Money.fromCents(2000),
    method: PaymentMethod.PIX,
    externalId: "pay_pix",
  });
  pix.markPaid(h.now());
  h.repositories.transactions.seed(card, pix);

  const headers = await adminHeaders();
  const query = "status=PAID&method=CREDIT_CARD&origin=PACKAGE";
  const csv = await dashboard(new Request(`https://studio.test/api/admin/dashboard?format=csv&${query}`, { headers }));
  expect(csv.status).toBe(200);
  expect(csv.headers.get("content-type")).toContain("text/csv");
  const csvBody = await csv.text();
  expect(csvBody).toContain("pay_card");
  expect(csvBody).not.toContain("pay_pix");

  const json = await dashboard(new Request(`https://studio.test/api/admin/dashboard?${query}`, { headers }));
  expect(json.status).toBe(200);
  const body = await json.json();
  expect(body.statement).toHaveLength(1);
  expect(body.statement[0]).toMatchObject({
    id: "tx-card",
    orderId: "order-package",
    origin: OrderType.PACKAGE,
    method: PaymentMethod.CREDIT_CARD,
    status: TransactionStatus.PAID,
    disputed: true,
  });
});

it.each([0, 1])("distinguishes the export limit from truncation with %i extra rows", async (extra) => {
  const { transactions } = getHarness().repositories;
  const order = aPaidOrder();
  const transaction = aTransaction();
  vi.spyOn(transactions, "listStatement").mockResolvedValue(Array.from(
    { length: CSV_EXPORT_LIMIT + extra },
    () => ({ transaction, origin: order.type, orderStatus: order.status, disputedAt: null }),
  ));
  const response = await dashboard(new Request("https://studio.test/api/admin/dashboard?format=csv", {
    headers: await adminHeaders(),
  }));
  expect(response.status).toBe(200);
  expect(response.headers.get("X-Export-Limit-Reached")).toBe("true");
  expect(response.headers.get("X-Export-Truncated")).toBe(String(extra > 0));
});

it("reserva os detalhes ao admin e valida o vínculo entre pedido e cobrança", async () => {
  const h = getHarness();
  const order = aPaidOrder({ discount: Money.fromCents(1000), photoIds: ["photo-1"] });
  order.recordStatusOverride({
    manualOverride: true, reason: "Comprovante conferido", updatedBy: "studio",
    updatedAt: h.now().toISOString(), transactionId: "transaction-1", status: OrderStatus.PAID,
  });
  order.markDisputed(h.now());
  order.refund(h.now());
  h.repositories.orders.seed(order);
  h.repositories.galleries.seedPhotos(aPhoto());
  const transaction = aTransaction();
  transaction.markPaid(h.now());
  transaction.refund();
  h.repositories.transactions.seed(transaction, aTransaction({ id: "tx-other", orderId: "other-order", externalId: "pay_other" }));

  const url = "https://studio.test/api/admin/orders/details?orderId=order-1&transactionId=";
  expect((await details(new Request(`${url}transaction-1`))).status).toBe(401);
  const headers = await adminHeaders();
  expect((await details(new Request(`${url}tx-other`, { headers }))).status).toBe(404);
  const response = await details(new Request(`${url}transaction-1`, { headers }));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({
    buyerEmail: "ana@example.com",
    orderStatus: OrderStatus.REFUNDED,
    grossCents: 6000, discountCents: 1000, netCents: 5000,
    items: [{ description: "Fotos extras", quantity: 2, subtotalCents: 5000 }],
    media: [{
      id: "photo-1", fileName: "IMG_0001.jpg", mediaType: "PHOTO",
      previewUrl: expect.stringContaining("/previews/IMG_0001.jpg?"),
    }],
    gatewayReference: "pay_order-1_1",
    refundedAt: h.now().toISOString(),
    disputedAt: h.now().toISOString(),
    statusOverride: { manualOverride: true, reason: "Comprovante conferido" },
    canResendDelivery: false,
  });
});

it("signs only an eligible order photo for an authenticated admin", async () => {
  const h = getHarness();
  const order = aPaidOrder({ photoIds: ["photo-1"] });
  const transaction = aTransaction();
  transaction.markPaid(h.now());
  h.repositories.orders.seed(order);
  h.repositories.transactions.seed(transaction, aTransaction({ id: "tx-other", orderId: "other-order", externalId: "pay_other" }));
  const photo = aPhoto({ paid: true, orderId: order.id });
  h.repositories.galleries.seedPhotos(photo, aPhoto({ id: "photo-2" }));
  const expiresAt = new Date(h.now().getTime() + 60_000);
  await h.repositories.galleries.save(aDeliveredGallery({ expiresAt }));

  const url = `https://studio.test/api/admin/orders/details?orderId=${order.id}&transactionId=${transaction.id}`;
  expect((await details(new Request(`${url}&photoId=${photo.id}`))).status).toBe(401);
  const headers = await adminHeaders();
  const get = (id: string) => details(new Request(`${url}&photoId=${id}`, { headers }));
  expect((await details(new Request(`${url.replace(transaction.id, "tx-other")}&photoId=${photo.id}`, { headers }))).status).toBe(404);
  expect((await get("photo-2")).status).toBe(404);
  expect(h.storage.downloads).toHaveLength(0);

  const response = await get(photo.id);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.json();
  expect(body).toMatchObject({ url: expect.stringContaining("/originals/IMG_0001.jpg?"), fileName: photo.fileName, expiresInSeconds: 60 });
  expect(body).not.toHaveProperty("key");
  expect(h.storage.downloads).toEqual([{ key: photo.originalKey, expiresInSeconds: 60, noStore: true }]);
  order.markDisputed(h.now());
  await h.repositories.orders.save(order);
  expect((await get(photo.id)).status).toBe(409);
  expect(h.storage.downloads).toHaveLength(1);
});

it("reenvia o acesso somente ao comprador de um pedido liquidado e bloqueia o link após disputa", async () => {
  const h = getHarness();
  const sendOrderRecoveryMail = vi.fn<SendOrderRecoveryMail>().mockResolvedValue(undefined);
  vi.mocked(getContainer).mockReturnValue({ ...getContainer(), sendOrderRecoveryMail });
  const order = aPaidOrder({ type: OrderType.ALBUM, photoIds: ["photo-1"] });
  h.repositories.orders.seed(order);
  await h.repositories.galleries.save(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  h.repositories.galleries.seedPhotos(aPhoto(), aPhoto({ id: "photo-2" }));
  const transaction = aTransaction();
  h.repositories.transactions.seed(transaction);

  const payload = { orderId: order.id, transactionId: transaction.id, email: "outro@example.com" };
  const share = { ...payload, action: "share" };
  const headers = await adminHeaders();
  expect((await resend(post(payload))).status).toBe(401);
  expect((await resend(post(share))).status).toBe(401);
  expect((await resend(post(payload, headers))).status).toBe(409);
  expect((await resend(post(share, headers))).status).toBe(409);
  expect(sendOrderRecoveryMail).not.toHaveBeenCalled();
  transaction.markPaid(h.now());
  await h.repositories.transactions.save(transaction);
  expect((await resend(post(payload, headers))).status).toBe(204);
  const shared = await resend(post(share, headers));
  expect(shared.status).toBe(200);
  expect(shared.headers.get("cache-control")).toBe("no-store");
  expect(await shared.json()).toMatchObject({ path: expect.stringMatching(/^\/entrega#pedido=[a-f0-9]{64}$/) });
  expect(sendOrderRecoveryMail).toHaveBeenCalledTimes(1);
  const [mail] = sendOrderRecoveryMail.mock.calls[0]!;
  expect(mail).toMatchObject({ email: "ana@example.com", delivery: true, resend: true });
  const { downloadToken } = mail;
  expect(await (await cartStatus(post({ downloadToken }))).json()).toMatchObject({
    status: "PAID", deliveryOnly: true,
    groups: [{ publicPhotos: [{ photoId: "photo-1" }] }],
  });
  const downloadRequest = { downloadToken, galleryId: "gallery-1", photoId: "photo-1" };
  expect((await download(post(downloadRequest))).status).toBe(200);
  expect((await download(post({ ...downloadRequest, photoId: "photo-2" }))).status).toBe(403);
  order.markDisputed(h.now());
  await h.repositories.orders.save(order);
  expect((await resend(post(payload, headers))).status).toBe(409);
  expect((await cartStatus(post({ downloadToken }))).status).toBe(404);
  expect((await download(post(downloadRequest))).status).toBe(403);
});
