import { describe, expect, it, vi } from "vitest";
import { PaymentChargeNotCreatedError } from "@/application/errors/application-error";
import { CartCheckoutUseCase } from "@/application/use-cases/billing/cart-checkout.use-case";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import { HandlePaymentWebhookUseCase } from "@/application/use-cases/billing/handle-payment-webhook.use-case";
import { issueOrderDeliveryLink } from "@/application/use-cases/billing/order-delivery-link";
import { RequestOriginalDownloadUseCase } from "@/application/use-cases/galleries/request-original-download.use-case";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Money } from "@/domain/value-objects/money";
import { aDeliveredGallery, aPhoto, createHarness } from "../../../support/in-memory";
import { cartCheckoutInputSchema } from "@/application/dtos/cart";
import { acceptProposalInputSchema } from "@/application/dtos/proposals";
import { testCard, testClientIp, testPayer } from "../../../support/checkout-payment";

function setup() {
  const harness = createHarness();
  const { galleries } = harness.repositories;
  const sendOrderRecoveryMail = vi.fn<SendOrderRecoveryMail>().mockResolvedValue(undefined);
  galleries.seedGallery(
    aDeliveredGallery({
      id: "public", type: GalleryType.PUBLIC_EVENT, photoPrice: Money.fromCents(101),
      discountMinQuantity: 2, discountPercent: 50,
    }),
    aDeliveredGallery({
      id: "private", includedPhotos: 1, photoPrice: Money.fromCents(1000),
      discountMinQuantity: 2, discountPercent: 10,
    }),
    aDeliveredGallery({
      id: "other", type: GalleryType.PUBLIC_EVENT, photoPrice: Money.fromCents(100),
      discountMinQuantity: 2, discountPercent: 50,
    }),
  );
  galleries.seedPhotos(
    aPhoto({ id: "public-1", galleryId: "public" }),
    aPhoto({ id: "public-2", galleryId: "public" }),
    aPhoto({ id: "private-1", galleryId: "private", displayOrder: 0 }),
    aPhoto({ id: "private-2", galleryId: "private", displayOrder: 1 }),
    aPhoto({ id: "private-3", galleryId: "private", displayOrder: 2 }),
    aPhoto({ id: "other-1", galleryId: "other" }),
    aPhoto({ id: "other-2", galleryId: "other" }),
  );
  const checkout = new CartCheckoutUseCase({ ...harness, galleries, sendOrderRecoveryMail });
  const download = new RequestOriginalDownloadUseCase({ ...harness, galleries });
  const input = {
    downloadToken: "a".repeat(64),
    paymentMethod: "PIX", phone: "11987654321", cpfCnpj: "00000000000",
    clientName: "Ana Olivas", clientEmail: "cliente@example.com",
    groups: [
      { albumId: "public", kind: "PUBLIC_ALBUM", photoIds: ["public-1", "public-2"], expectedPrice: { photoCount: 2, videoCount: 0, totalCents: 102 } },
      { albumId: "private", kind: "PRIVATE_EXTRA", pin: "123456", photoIds: ["private-1", "private-2", "private-3"], expectedPrice: { photoCount: 2, videoCount: 0, totalCents: 1800 } },
      { albumId: "other", kind: "PUBLIC_ALBUM", photoIds: ["other-1"], expectedPrice: { photoCount: 1, videoCount: 0, totalCents: 100 } },
    ],
  };
  return { harness, galleries, checkout, download, input, sendOrderRecoveryMail };
}

describe("checkout unificado", () => {
  it.each(["PIX", "BOLETO", "CREDIT_CARD"])("valida os dados de %s em ambos os checkouts", (paymentMethod) => {
    const { input } = setup();
    const proposal = { ...testPayer, proposalId: "proposal-1", idempotencyKey: "attempt-1", paymentMethod };
    const card = paymentMethod === "CREDIT_CARD" ? testCard : undefined;
    expect(cartCheckoutInputSchema.safeParse({ ...input, paymentMethod, card }).success).toBe(true);
    expect(acceptProposalInputSchema.safeParse({ ...proposal, card }).success).toBe(true);
    expect(cartCheckoutInputSchema.safeParse({ ...input, paymentMethod, card: { ...testCard, ccv: "12345" } }).success).toBe(false);
    expect(acceptProposalInputSchema.safeParse({ ...proposal, cpfCnpj: "123" }).success).toBe(false);
    expect(cartCheckoutInputSchema.safeParse({ ...input, paymentMethod, card, remoteIp: "1.2.3.4" }).success).toBe(false);
  });

  it("exige confirmação da taxa atual e guarda o acréscimo no total conciliado", async () => {
    const { harness, checkout, input } = setup();
    const quoteInstallmentTotal = vi.fn().mockResolvedValue(2075);
    Object.assign(harness.payments, { quoteInstallmentTotal });
    const details = { ...input, paymentMethod: "CREDIT_CARD", card: {
      ...testCard, installments: 2, installmentTotalCents: 2050,
    } };
    await expect(checkout.execute(details, testClientIp)).rejects.toMatchObject({ code: "INSTALLMENT_QUOTE_CHANGED" });
    expect(harness.payments.charges).toHaveLength(0);
    expect(harness.repositories.orders.all()).toHaveLength(0);

    const confirmed = {
      ...details, card: { ...details.card, installmentTotalCents: 2075 },
    };
    const receipt = await checkout.execute(confirmed, testClientIp);
    expect(quoteInstallmentTotal).toHaveBeenCalledWith(2002, 2);
    expect(receipt.installmentFeeCents).toBe(73);
    expect(harness.payments.charges[0]?.amountCents).toBe(2075);
    expect(harness.repositories.transactions.all()[0]?.amount.toCents()).toBe(2075);
    quoteInstallmentTotal.mockRejectedValue(new Error("unavailable"));
    await expect(checkout.execute(confirmed, testClientIp)).resolves.toMatchObject({ duplicate: true });
    expect(quoteInstallmentTotal).toHaveBeenCalledTimes(2);
  });
  it.each([
    ["clientName", undefined],
    ["clientName", "   "],
    ["clientEmail", undefined],
    ["clientEmail", "inválido"],
  ] as const)("rejeita %s inválido (%s) antes de criar o pedido", async (field, value) => {
    const { harness, galleries, input } = setup();
    const checkout = new CartCheckoutUseCase({ ...harness, galleries });

    await expect(checkout.execute({ ...input, [field]: value })).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: [field] })],
    });
    expect(harness.repositories.orders.all()).toHaveLength(0);
    expect(harness.payments.charges).toHaveLength(0);
  });

  it("cobra uma vez, aplica descontos por álbum após a cota e entrega pelo webhook", async () => {
    const { harness, galleries, checkout, download, input, sendOrderRecoveryMail } = setup();
    const receipt = await checkout.execute(input);
    const replay = await checkout.execute({ ...input, groups: [...input.groups].reverse() });
    expect(replay).toMatchObject({ orderId: receipt.orderId, duplicate: true });
    await expect(checkout.execute({ ...input, clientName: "Outro Pagador" }))
      .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(harness.payments.charges).toHaveLength(1);
    expect(harness.payments.charges[0]).toMatchObject({
      amountCents: 2002, customerName: input.clientName, customerEmail: input.clientEmail,
    });
    expect(receipt.groups).toEqual([
      expect.objectContaining({ albumId: "other", subtotalCents: 100, discountCents: 0, totalCents: 100 }),
      expect.objectContaining({ albumId: "private", title: "Álbum privado", subtotalCents: 2000, discountCents: 200, totalCents: 1800, publicPhotos: [] }),
      expect.objectContaining({ albumId: "public", subtotalCents: 202, discountCents: 100, totalCents: 102 }),
    ]);
    expect(await galleries.findPhotoById("private-1")).toMatchObject({ includedInPackage: true });
    expect(await galleries.findPhotoById("private-2")).toMatchObject({ orderId: receipt.orderId, paid: false });
    expect(await galleries.findPhotoById("public-1")).toMatchObject({ orderId: null, paid: false });
    expect(await galleries.deletePhotos("public", ["public-1"])).toEqual({ status: "conflict" });

    const credentials = { downloadToken: input.downloadToken };
    expect(await checkout.recover(credentials)).toMatchObject({ status: "PENDING", canResend: true });
    await checkout.recover({ ...credentials, email: "outro@example.com" }, true);
    expect(sendOrderRecoveryMail).toHaveBeenCalledTimes(2);
    expect(sendOrderRecoveryMail).toHaveBeenLastCalledWith(expect.objectContaining({ email: input.clientEmail, resend: true }));
    await expect(checkout.recover({ downloadToken: "b".repeat(64) })).rejects.toMatchObject({ code: "NOT_FOUND" });

    const publicDownload = { ...credentials, galleryId: "public", photoId: "public-1" };
    const privateDownload = { galleryId: "private", photoId: "private-2", pin: "123456" };
    await expect(download.execute(publicDownload)).rejects.toMatchObject({ code: "ACCESS_DENIED" });
    const order = harness.repositories.orders.all()[0]!;
    const pendingToken = await harness.unitOfWork.run((tx) => issueOrderDeliveryLink(tx, order, harness.now()));
    await expect(checkout.recover({ downloadToken: pendingToken })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(download.execute({ ...publicDownload, downloadToken: pendingToken })).rejects.toMatchObject({ code: "ACCESS_DENIED" });
    const webhook = new HandlePaymentWebhookUseCase({ ...harness, sendOrderRecoveryMail });
    const transaction = harness.repositories.transactions.all()[0]!;
    const payment = {
      gatewayEventId: "evt-cart",
      eventType: "PAYMENT_CONFIRMED",
      gatewayPaymentId: transaction.externalId,
      amountCents: 2002,
      occurredAt: harness.now().toISOString(),
    };
    await webhook.execute(payment);
    await webhook.execute(payment);
    await webhook.execute({ ...payment, gatewayEventId: "another-confirmation" });
    expect(sendOrderRecoveryMail).toHaveBeenCalledTimes(3);
    expect(sendOrderRecoveryMail).toHaveBeenLastCalledWith(expect.objectContaining({ delivery: true, resend: false }));
    expect(await checkout.recover(credentials)).toMatchObject({ status: "PAID" });
    expect(await galleries.findPhotoById("private-2")).toMatchObject({ paid: true });
    expect(await galleries.findPhotoById("public-1")).toMatchObject({ orderId: null, paid: false });
    expect(await download.execute(publicDownload)).toHaveProperty("url");
    expect(await download.execute(privateDownload)).toHaveProperty("url");
    await expect(download.execute({ ...credentials, galleryId: "private", photoId: "private-2" }))
      .rejects.toMatchObject({ code: "ACCESS_DENIED" });
    await expect(download.execute({ ...credentials, galleryId: "other", photoId: "other-2" }))
      .rejects.toMatchObject({ code: "ACCESS_DENIED" });
    const { downloadToken } = sendOrderRecoveryMail.mock.lastCall![0]!;
    expect(downloadToken).not.toBe(input.downloadToken);
    expect(await checkout.recover({ downloadToken })).toMatchObject({
      deliveryOnly: true,
      groups: expect.arrayContaining([expect.objectContaining({ albumId: "private", privateMedia: ["private-2", "private-3"] })]),
    });
    await expect(checkout.recover({ downloadToken }, true)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(download.execute({ ...privateDownload, downloadToken })).resolves.toMatchObject({ fileName: "IMG_0001.jpg" });
    await expect(download.execute({ ...privateDownload, photoId: "private-1", downloadToken })).rejects.toMatchObject({ code: "ACCESS_DENIED" });
    await expect(download.execute({ ...privateDownload, pin: undefined, downloadToken })).rejects.toMatchObject({ code: "ACCESS_DENIED" });

    const expiresAt = harness.now().getTime() + 7 * 24 * 60 * 60 * 1000;
    harness.clock.date = new Date(expiresAt - 1_000);
    await expect(download.execute({ ...publicDownload, downloadToken })).resolves.toMatchObject({ expiresInSeconds: 1 });
    harness.clock.date = new Date(expiresAt);
    await expect(checkout.recover({ downloadToken })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(checkout.recover({ downloadToken }, true)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(download.execute({ ...publicDownload, downloadToken })).rejects.toMatchObject({ code: "ACCESS_DENIED" });

    await webhook.execute({ ...payment, gatewayEventId: "evt-refund", eventType: "PAYMENT_REFUNDED" });
    expect(await checkout.recover(credentials)).toMatchObject({ status: "UNAVAILABLE" });
    expect(await galleries.findPhotoById("private-2")).toMatchObject({ paid: false, orderId: null });
    await expect(download.execute(publicDownload)).rejects.toMatchObject({ code: "ACCESS_DENIED" });
  });

  it("recupera e reenvia o recibo de uma cobrança ambígua antes e depois da confirmação", async () => {
    const { harness, checkout, download, input, sendOrderRecoveryMail } = setup();
    const createCharge = harness.payments.createCharge.bind(harness.payments);
    const gateway = vi.spyOn(harness.payments, "createCharge").mockImplementationOnce(async (charge) => {
      await createCharge(charge);
      throw new Error("timeout após a criação");
    });
    await expect(checkout.execute(input)).rejects.toMatchObject({ code: "CHECKOUT_PENDING" });
    expect(harness.repositories.transactions.all()).toHaveLength(0);
    const orderId = harness.repositories.orders.all()[0]!.id;
    const credentials = { downloadToken: input.downloadToken };
    const pending = await checkout.recover(credentials);

    expect(pending).toMatchObject({
      orderId, status: "PENDING", canResend: true,
      groups: [
        { albumId: "other", totalCents: 100, publicPhotos: [] },
        { albumId: "private", totalCents: 1800, publicPhotos: [] },
        { albumId: "public", totalCents: 102, publicPhotos: [] },
      ],
    });
    expect(pending).not.toHaveProperty("checkoutUrl");
    for (const group of pending.groups) expect(group.privateMedia).toBeUndefined();
    await expect(download.execute({ ...credentials, galleryId: "public", photoId: "public-1" }))
      .rejects.toMatchObject({ code: "ACCESS_DENIED" });
    expect(harness.storage.downloads).toHaveLength(0);

    await expect(checkout.recover({ downloadToken: "b".repeat(64) }, true)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(sendOrderRecoveryMail).not.toHaveBeenCalled();
    await expect(checkout.recover(credentials, true)).resolves.toEqual(pending);
    expect(sendOrderRecoveryMail).toHaveBeenLastCalledWith({
      ...credentials, orderId, email: input.clientEmail, resend: true, delivery: false,
    });

    const charge = await harness.payments.findCharge({ orderId, amountCents: 2002 });
    expect(charge).not.toBeNull();
    const webhook = new HandlePaymentWebhookUseCase({ ...harness, sendOrderRecoveryMail });
    const event = {
      gatewayEventId: "evt-ambiguous-cart",
      eventType: "PAYMENT_CONFIRMED",
      orderId,
      gatewayPaymentId: charge!.externalId,
      amountCents: 2002,
      occurredAt: harness.now().toISOString(),
    };
    await expect(webhook.execute({ ...event, gatewayPaymentId: "wrong-charge" })).rejects.toMatchObject({ code: "PAYMENT_RECONCILIATION_REQUIRED" });
    await expect(webhook.execute({ ...event, amountCents: 2003 })).rejects.toMatchObject({ code: "PAYMENT_AMOUNT_MISMATCH" });
    expect(harness.repositories.transactions.all()).toHaveLength(0);
    const settled = await webhook.execute(event);

    const paid = await checkout.recover(credentials);
    expect(paid).toMatchObject({
      orderId, status: "PAID", canResend: true,
      groups: [
        { albumId: "other", publicPhotos: [{ photoId: "other-1" }] },
        { albumId: "private", privateMedia: ["private-2", "private-3"] },
        { albumId: "public", publicPhotos: [{ photoId: "public-1" }, { photoId: "public-2" }] },
      ],
    });
    await expect(checkout.recover(credentials, true)).resolves.toEqual(paid);
    const resent = sendOrderRecoveryMail.mock.lastCall![0];
    expect(resent).toMatchObject({ orderId, email: input.clientEmail, resend: true, delivery: true });
    expect(resent.downloadToken).not.toBe(input.downloadToken);
    await expect(checkout.recover({ downloadToken: resent.downloadToken }))
      .resolves.toMatchObject({ orderId, status: "PAID", deliveryOnly: true, canResend: false });

    await expect(checkout.execute(input)).resolves.toMatchObject({ orderId, checkoutUrl: charge!.checkoutUrl });
    expect(gateway).toHaveBeenCalledTimes(1);
    expect(harness.repositories.transactions.all()).toEqual([
      expect.objectContaining({ id: settled.transactionId, status: "PAID" }),
    ]);
  });

  it("bloqueia cobrança do carrinho até a foto pública ter uma prévia processada", async () => {
    const { harness, galleries, checkout, input } = setup();
    const photo = aPhoto({ id: "public-1", galleryId: "public", previewKey: undefined });
    galleries.seedPhotos(photo);
    await expect(checkout.execute(input)).rejects.toThrow("ainda estão sendo processadas");
    expect(await galleries.findPhotoById("private-1")).toMatchObject({ includedInPackage: false });
    expect(harness.payments.charges).toHaveLength(0);

    photo.attachPreview("galleries/public/previews/public-1.jpg");
    await galleries.savePhotos([photo]);
    await expect(checkout.execute(input)).resolves.toMatchObject({ checkoutUrl: expect.any(String) });
    expect(harness.payments.charges).toHaveLength(1);
  });

  it("recupera um checkout reexecutável como indisponível após rejeição definitiva", async () => {
    const { harness, checkout, input } = setup();
    vi.spyOn(harness.payments, "createCharge").mockRejectedValueOnce(new PaymentChargeNotCreatedError());
    await expect(checkout.execute(input)).rejects.toMatchObject({ code: "PAYMENT_CHARGE_NOT_CREATED" });
    await expect(checkout.recover({ downloadToken: input.downloadToken })).resolves.toMatchObject({
      orderId: harness.repositories.orders.all()[0]!.id,
      status: "UNAVAILABLE",
      groups: [{ publicPhotos: [] }, { publicPhotos: [] }, { publicPhotos: [] }],
    });
  });

  it("rejeita o orçamento desatualizado sem consumir cota nem chamar o Asaas", async () => {
    const { harness, galleries, checkout, input } = setup();
    const groups = input.groups.map((group) => group.albumId === "public"
      ? { ...group, expectedPrice: { ...group.expectedPrice, totalCents: 1 } } : group);
    await expect(checkout.execute({ ...input, groups })).rejects.toThrow("O preço ou a cota mudou");
    expect(harness.payments.charges).toHaveLength(0);
    expect(harness.repositories.orders.all()).toHaveLength(0);
    expect(await galleries.findPhotoById("private-1")).toMatchObject({ includedInPackage: false });
  });

  it("exige PIN válido para comprar extras mesmo com preços corretos", async () => {
    const { harness, checkout, input } = setup();
    const groups = input.groups.map((group) => ({ ...group, pin: "Errado01" }));
    await expect(checkout.execute({ ...input, groups })).rejects.toMatchObject({ code: "ACCESS_DENIED" });
    expect(harness.payments.charges).toHaveLength(0);
  });
});
