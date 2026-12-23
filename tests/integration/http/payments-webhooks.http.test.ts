import { setupHttpHarness, adminHeaders, asaasWebhookHeaders, galleryCredentials, post, proposalPinHeader } from "./http-test-helpers";
import { expect, it, vi } from "vitest";
import { POST as accept } from "@/app/api/proposals/accept/route";
import { POST as webhook } from "@/app/api/webhooks/payments/route";
import { POST as download } from "@/app/api/galleries/download/route";
import { POST as checkout } from "@/app/api/galleries/checkout/route";
import { POST as purchase } from "@/app/api/store/purchase/route";
import { GET as dashboard } from "@/app/api/admin/dashboard/route";
import { PATCH as overrideStatus } from "@/app/api/admin/orders/status/route";
import { POST as cartStatus } from "@/app/api/store/cart/status/route";
import { GET as orderDetails } from "@/app/api/admin/orders/details/route";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import { CartCheckoutUseCase } from "@/application/use-cases/billing/cart-checkout.use-case";
import { testCard, testClientIp, testPayer } from "../../support/checkout-payment";
import { getContainer } from "@/infrastructure/composition/container";
import { MAX_WEBHOOK_PAYLOAD_BYTES } from "@/presentation/http/payments-handlers";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { aDeliveredGallery, aPhoto, aProposal, aQuoteRequest } from "../../support/in-memory";

const getHarness = setupHttpHarness();

it.each(["webhook", "admin"])("envia o link de entrega uma única vez ao confirmar pelo %s", async (channel) => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  h.repositories.galleries.seedPhotos(aPhoto());
  const sendOrderRecoveryMail = vi.fn<SendOrderRecoveryMail>().mockResolvedValue(undefined);
  vi.mocked(getContainer).mockReturnValue({ ...getContainer(), sendOrderRecoveryMail });
  const selection = { galleryId: "gallery-1", photoId: "photo-1" };
  const checkoutToken = "a".repeat(64);
  const response = await purchase(post({
    galleryId: selection.galleryId, photoIds: [selection.photoId],
    phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX",
    clientEmail: "comprador@example.com", idempotencyKey: "confirm-delivery", downloadToken: checkoutToken,
  }));
  expect(response.status).toBe(200);
  const [transaction] = h.repositories.transactions.all();
  const headers = await adminHeaders();
  const confirm = () => channel === "admin"
    ? overrideStatus(new Request("https://studio.test/api/admin/orders/status", {
      method: "PATCH",
      body: JSON.stringify({ orderId: transaction!.orderId, transactionId: transaction!.id, status: "PAID", reason: "Comprovante conferido" }),
      headers,
    }))
    : webhook(post({
      id: "confirmed-delivery", event: "PAYMENT_RECEIVED",
      payment: { id: transaction!.externalId, value: transaction!.amount.toCents() / 100 },
    }, asaasWebhookHeaders));

  expect(sendOrderRecoveryMail).not.toHaveBeenCalled();
  expect((await download(post({ ...selection, downloadToken: checkoutToken }))).status).toBe(403);
  const expectedStatus = channel === "admin" ? 204 : 200;
  expect((await confirm()).status).toBe(expectedStatus);
  expect((await confirm()).status).toBe(expectedStatus);
  expect(sendOrderRecoveryMail).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    email: "comprador@example.com", delivery: true, resend: false,
  }));
  const { downloadToken } = sendOrderRecoveryMail.mock.calls[0]![0];
  expect(downloadToken).not.toBe(checkoutToken);
  expect(await (await cartStatus(post({ downloadToken }))).json()).toMatchObject({ status: "PAID", deliveryOnly: true });
  expect((await download(post({ ...selection, downloadToken }))).status).toBe(200);
});

it("concilia o sinal pelo painel e mantém uma única receita quando o webhook chega depois", async () => {
  const h = getHarness();
  h.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
  h.repositories.proposals.seed(aProposal({ status: ProposalStatus.SENT, sentAt: h.now() }));
  const response = await accept(post({
    proposalId: "proposal-1", paymentMethod: "PIX", idempotencyKey: "manual-deposit",
  }, proposalPinHeader));
  expect(response.status).toBe(200);
  const order = h.repositories.orders.all()[0]!;
  const transaction = h.repositories.transactions.all()[0]!;
  const headers = await adminHeaders();
  const getDashboard = () => dashboard(new Request("https://studio.test/api/admin/dashboard", { headers }));
  const reconcile = (input: Record<string, unknown>, headers?: HeadersInit) =>
    overrideStatus(new Request("https://studio.test/api/admin/orders/status", {
      method: "PATCH",
      body: JSON.stringify({
        orderId: order.id, transactionId: transaction.id, status: "PAID", ...input,
      }),
      headers,
    }));

  expect(await (await getDashboard()).json()).toMatchObject({
    statement: [{ status: "PENDING", canOverrideStatus: true }],
  });
  expect((await reconcile({ reason: "Pix 123" })).status).toBe(401);
  expect((await reconcile({ reason: " " }, headers)).status).toBe(400);
  expect((await reconcile({ orderId: "missing", reason: "Pix 123" }, headers)).status).toBe(404);
  expect((await reconcile({ reason: "Pix 123", updatedBy: "forged" }, headers)).status).toBe(204);

  for (const id of ["late-payment", "late-payment", "other-confirmation-event"]) {
    const result = await webhook(post({
      id, event: "PAYMENT_RECEIVED",
      payment: { id: transaction.externalId, value: transaction.amount.toCents() / 100 },
    }, asaasWebhookHeaders));
    expect(result.status).toBe(200);
    expect(await result.json()).toMatchObject({ orderStatus: "PAID", transactionStatus: "PAID" });
  }

  expect(h.repositories.transactions.all()).toHaveLength(1);
  expect(order.statusOverride).toMatchObject({ manualOverride: true, reason: "Pix 123", updatedBy: "studio" });
  expect(await (await getDashboard()).json()).toMatchObject({
    paidOrders: 1,
    grossRevenueCents: transaction.amount.toCents(),
    netRevenueCents: transaction.amount.toCents(),
    receivableCents: 0,
    statement: [{ status: "PAID", canOverrideStatus: false }],
  });
});

function webhookRequest(body: BodyInit | null, headers: HeadersInit = {}): Request {
  return new Request("https://studio.test/api/webhooks/payments", {
    method: "POST",
    body,
    headers,
  });
}

it("aceita proposta, gera sinal e confirma uma única vez via Asaas", async () => {
  const h = getHarness();
  h.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
  h.repositories.proposals.seed(aProposal({ status: ProposalStatus.SENT, sentAt: h.now() }));
  const response = await accept(post({
    proposalId: "proposal-1", paymentMethod: "PIX", idempotencyKey: "deposit-1",
  }, proposalPinHeader));
  const deposit = await response.json();
  expect(deposit).toMatchObject({ amountCents: 150000, proposalStatus: "ACCEPTED" });
  const event = {
    id: "evt-1", event: "PAYMENT_RECEIVED",
    payment: { id: deposit.externalId, value: 1500, confirmedDate: "2026-05-02" },
  };
  expect((await webhook(post(event))).status).toBe(401);
  for (const duplicate of [false, true]) {
    const result = await webhook(post(event, asaasWebhookHeaders));
    expect(await result.json()).toMatchObject({
      duplicate, processed: !duplicate, orderId: deposit.orderId, orderStatus: "PAID",
    });
  }
});

it("permite compras paralelas da mesma foto com pedidos e tokens independentes", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  h.repositories.galleries.seedPhotos(aPhoto());
  const item = { galleryId: "gallery-1", photoId: "photo-1" };
  const input = { galleryId: item.galleryId, photoIds: [item.photoId], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX" };
  const buyers = [
    { ...input, idempotencyKey: "buyer-one", downloadToken: "a".repeat(64) },
    { ...input, idempotencyKey: "buyer-two", downloadToken: "b".repeat(64) },
  ];
  let onEntered!: () => void;
  let onRelease!: () => void;
  const entered = new Promise<void>((resolve) => { onEntered = resolve; });
  const release = new Promise<void>((resolve) => { onRelease = resolve; });
  const create = h.payments.createCharge.bind(h.payments);
  let attempts = 0;
  const gateway = vi.spyOn(h.payments, "createCharge").mockImplementation(async (charge) => {
    if (++attempts === buyers.length) onEntered();
    await release;
    return create(charge);
  });

  const requests = buyers.map((buyer) => purchase(post(buyer)));
  try {
    // As duas requisições precisam chegar ao gateway antes que qualquer cobrança termine.
    expect(await Promise.race([entered, ...requests])).toBeUndefined();
    expect(gateway).toHaveBeenCalledTimes(2);
    expect(new Set(gateway.mock.calls.map(([charge]) => charge.orderId)).size).toBe(2);
    const pending = await purchase(post(buyers[0]));
    expect(pending.status).toBe(409);
    expect(await pending.json()).toMatchObject({ error: "CHECKOUT_PENDING" });
    expect(gateway).toHaveBeenCalledTimes(2);
  } finally {
    onRelease();
  }
  const responses = await Promise.all(requests);
  expect(responses.map(({ status }) => status)).toEqual([200, 200]);
  const results = await Promise.all(responses.map((response) => response.json()));
  expect(new Set(results.map(({ externalId }) => externalId)).size).toBe(2);
  expect(h.repositories.orders.all().map((order) => order.photoIds)).toEqual([[item.photoId], [item.photoId]]);
  const replay = await purchase(post(buyers[0]));
  expect(await replay.json()).toMatchObject({ duplicate: true, externalId: results[0].externalId });
  expect(h.payments.charges).toHaveLength(2);

  for (const [index, buyer] of buyers.entries()) {
    const { externalId, amountCents } = results[index];
    const confirmed = await webhook(post({
      id: `parallel-paid-${index}`, event: "PAYMENT_RECEIVED",
      payment: { id: externalId, value: amountCents / 100 },
    }, asaasWebhookHeaders));
    expect(confirmed.status).toBe(200);
    expect((await download(post({ ...item, downloadToken: buyer.downloadToken }))).status).toBe(200);
  }
  expect(h.repositories.galleries.allPhotos()[0]).toMatchObject({ orderId: null, paid: false, selected: false });
});

it("conta a cota inclusa entre checkouts paralelos e libera apenas a foto inclusa sem pagamento", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ includedPhotos: 1 }));
  h.repositories.galleries.seedPhotos(aPhoto(), aPhoto({ id: "photo-2" }));
  const ids = ["photo-1", "photo-2"];
  const responses = await Promise.all(ids.map((photoId) => checkout(post({
    ...galleryCredentials, photoIds: [photoId], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX", idempotencyKey: `quota-${photoId}`,
  }))));
  expect(responses.map((response) => response.status)).toEqual([200, 200]);
  const outputs = await Promise.all(responses.map((response) => response.json()));
  const freeIndex = outputs.findIndex((output) => !output.requiresPayment);
  expect(outputs.filter((output) => !output.requiresPayment)).toHaveLength(1);
  expect(h.payments.charges).toHaveLength(1);
  expect(await h.repositories.galleries.countIncludedPhotos(galleryCredentials.galleryId)).toBe(1);
  const photoId = ids[freeIndex];
  expect((await download(post({ ...galleryCredentials, photoId }))).status).toBe(200);
  expect((await download(post({ galleryId: galleryCredentials.galleryId, photoId }))).status).toBe(403);
  expect((await download(post({ ...galleryCredentials, photoId: ids[1 - freeIndex] }))).status).toBe(403);
});

it("isola o estorno público e ignora uma confirmação atrasada", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  h.repositories.galleries.seedPhotos(aPhoto());
  const item = { galleryId: "gallery-1", photoId: "photo-1" };
  const input = { galleryId: item.galleryId, photoIds: [item.photoId], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX" };
  const firstToken = "a".repeat(64);
  const secondToken = "b".repeat(64);
  const buy = (idempotencyKey: string, downloadToken: string) =>
    purchase(post({ ...input, idempotencyKey, downloadToken }));
  const first = await buy("first-order", firstToken);
  const second = await buy("second-order", secondToken);
  expect(first.status).toBe(200);
  expect(second.status).toBe(200);
  const purchaseA = await first.json();
  const purchaseB = await second.json();
  const event = (id: string, type: string, result: { externalId: string; amountCents: number }) => webhook(post({
    id, event: type, payment: { id: result.externalId, value: result.amountCents / 100 },
  }, asaasWebhookHeaders));
  const original = (downloadToken: string) => download(post({ ...item, downloadToken }));

  expect((await event("paid-first", "PAYMENT_RECEIVED", purchaseA)).status).toBe(200);
  expect((await event("paid-second", "PAYMENT_RECEIVED", purchaseB)).status).toBe(200);
  expect((await original(firstToken)).status).toBe(200);
  expect((await original(secondToken)).status).toBe(200);

  const refund = await event("refund-first", "PAYMENT_REFUNDED", purchaseA);
  expect(await refund.json()).toMatchObject({ orderStatus: "REFUNDED", transactionStatus: "REFUNDED" });
  expect((await original(firstToken)).status).toBe(403);
  expect((await original(secondToken)).status).toBe(200);

  const late = await event("late-confirmation", "PAYMENT_CONFIRMED", purchaseA);
  expect(await late.json()).toMatchObject({ orderStatus: "REFUNDED", transactionStatus: "REFUNDED" });
  expect((await event("duplicate-refund", "PAYMENT_REFUNDED", purchaseA)).status).toBe(200);
  expect((await original(firstToken)).status).toBe(403);
  expect((await original(secondToken)).status).toBe(200);
  expect((await buy("third-order", "c".repeat(64))).status).toBe(200);
});

it("estorna antes da confirmação sem revogar a foto do pacote nem liberar a extra", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ includedPhotos: 1 }));
  h.repositories.galleries.seedPhotos(aPhoto(), aPhoto({ id: "photo-2", displayOrder: 1 }));
  const response = await checkout(post({
    ...galleryCredentials, photoIds: ["photo-1", "photo-2"], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX", idempotencyKey: "mixed-checkout",
  }));
  expect(response.status).toBe(200);
  const { externalId, amountCents } = await response.json();
  const event = (id: string, type: string) => webhook(post({
    id, event: type, payment: { id: externalId, value: amountCents / 100 },
  }, asaasWebhookHeaders));
  const refunded = await event("refund-before-confirm", "PAYMENT_REFUNDED");
  expect(await refunded.json()).toMatchObject({ orderStatus: "REFUNDED", transactionStatus: "REFUNDED" });
  expect((await event("confirm-after-refund", "PAYMENT_RECEIVED")).status).toBe(200);
  expect((await download(post({ ...galleryCredentials, photoId: "photo-1" }))).status).toBe(200);
  expect((await download(post({ ...galleryCredentials, photoId: "photo-2" }))).status).toBe(403);
  expect(h.repositories.galleries.allPhotos().find((photo) => photo.id === "photo-2")?.orderId).toBeNull();
});

it("autentica o webhook antes de consumir o corpo e rejeita payload acima do limite", async () => {
  const h = getHarness();
  let bodyTouched = false;
  const request = new Request("https://studio.test/api/webhooks/payments", {
    method: "POST",
    body: "{}",
  });
  const originalBody = request.body;
  Object.defineProperty(request, "text", {
    value: async () => {
      bodyTouched = true;
      return "{}";
    },
  });
  Object.defineProperty(request, "body", {
    get() {
      bodyTouched = true;
      return originalBody;
    },
  });
  const unauthorized = await webhook(request);
  expect(unauthorized.status).toBe(401);
  expect(bodyTouched).toBe(false);

  const oversized = JSON.stringify({
    id: "evt-oversized",
    event: "PAYMENT_CONFIRMED",
    payment: { id: "pay-oversized", value: 10, padding: "x".repeat(MAX_WEBHOOK_PAYLOAD_BYTES) },
  });
  const tooLarge = await webhook(webhookRequest(oversized, asaasWebhookHeaders));
  expect(tooLarge.status).toBe(413);
  expect(await tooLarge.json()).toMatchObject({ error: "PAYLOAD_TOO_LARGE" });
  expect(h.repositories.webhookEvents.all()).toHaveLength(0);
});

it("confirma o parcelamento uma vez pelo total e suspende a entrega até concluir o estorno", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  h.repositories.galleries.seedPhotos(aPhoto());
  const downloadToken = "b".repeat(64);
  const sendOrderRecoveryMail = vi.fn<SendOrderRecoveryMail>().mockResolvedValue(undefined);
  vi.mocked(getContainer).mockReturnValue({ ...getContainer(), sendOrderRecoveryMail });
  const installmentId = "plan-1";
  const externalId = `installment:${installmentId}`;
  vi.spyOn(h.payments, "createCharge").mockResolvedValue({ externalId, status: "PENDING" });
  const lookup = vi.spyOn(h.payments, "findCharge").mockResolvedValue({ externalId, status: "PENDING" });
  const selection = { galleryId: "gallery-1", photoId: "photo-1" };
  const result = await new CartCheckoutUseCase(getContainer()).execute({
    groups: [{ albumId: selection.galleryId, kind: "PUBLIC_ALBUM", photoIds: [selection.photoId],
      expectedPrice: { photoCount: 1, videoCount: 0, totalCents: 2500 } }],
    phone: testPayer.phone, cpfCnpj: testPayer.cpfCnpj, paymentMethod: "CREDIT_CARD", card: testCard,
    clientName: testPayer.customerName, clientEmail: testPayer.customerEmail, downloadToken,
  }, testClientIp);
  const amountCents = 2500;
  const event = (id: string, type: string, paymentId: string, headers = asaasWebhookHeaders) => webhook(post({
    id, event: type, dateCreated: "2026-05-02 12:00:00",
    payment: {
      id: paymentId, installment: installmentId, externalReference: result.orderId,
      billingType: "CREDIT_CARD", value: amountCents / 200,
    },
  }, headers));

  expect((await event("evt-first", "PAYMENT_CONFIRMED", "pay_a", { "asaas-access-token": "invalid" })).status).toBe(401);
  expect(lookup).not.toHaveBeenCalled();
  expect(await (await event("evt-first", "PAYMENT_CONFIRMED", "pay_a")).json()).toMatchObject({ orderStatus: "AWAITING_PAYMENT" });
  expect(lookup).toHaveBeenCalledWith({ orderId: result.orderId, amountCents, installmentId, eventPaymentId: "pay_a" });

  lookup.mockResolvedValue({ externalId, status: "PAID", netCents: 2425 });
  expect(await (await event("evt-second", "PAYMENT_RECEIVED", "pay_b")).json()).toMatchObject({ orderStatus: "PAID" });
  expect(await (await event("evt-second", "PAYMENT_RECEIVED", "pay_b")).json()).toMatchObject({ duplicate: true });
  expect(lookup).toHaveBeenCalledTimes(2);
  expect(h.repositories.transactions.all()[0]?.gatewayNet?.toCents()).toBe(2425);
  expect(sendOrderRecoveryMail.mock.calls.filter(([mail]) => mail.delivery)).toHaveLength(1);
  const downloadRequest = () => download(post({ ...selection, downloadToken }));
  expect((await downloadRequest()).status).toBe(200);

  lookup.mockResolvedValue({ externalId, status: "PENDING", installmentRefund: "PARTIAL" });
  expect((await event("evt-refund-a", "PAYMENT_REFUNDED", "pay_a")).status).toBe(200);
  expect((await downloadRequest()).status).toBe(403);
  lookup.mockResolvedValue({ externalId, status: "PENDING", installmentRefund: "FULL" });
  expect(await (await event("evt-refund-b", "PAYMENT_REFUNDED", "pay_b")).json()).toMatchObject({ orderStatus: "REFUNDED" });
  expect(h.repositories.transactions.all()).toHaveLength(1);
});

it("usa o líquido recebido do Asaas no painel, mesmo após confirmação duplicada ou fora de ordem", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  h.repositories.galleries.seedPhotos(aPhoto());
  const checkout = await purchase(post({
    galleryId: "gallery-1", photoIds: ["photo-1"], phone: "11987654321",
    cpfCnpj: "00000000000", paymentMethod: "PIX", idempotencyKey: "asaas-net", downloadToken: "e".repeat(64),
    clientEmail: "comprador@example.com",
  }));
  expect(checkout.status).toBe(200);
  const transaction = h.repositories.transactions.all()[0]!;
  const event = (id: string, type: string, netValue: number) => webhook(post({
    id, event: type, payment: { id: transaction.externalId, value: 25, netValue },
  }, asaasWebhookHeaders));
  expect((await event("evt-received", "PAYMENT_RECEIVED", 24.1)).status).toBe(200);
  expect((await event("evt-confirmed-late", "PAYMENT_CONFIRMED", 24.5)).status).toBe(200);
  expect((await event("evt-received", "PAYMENT_RECEIVED", 24.1)).status).toBe(200);
  const headers = await adminHeaders();
  const response = await dashboard(new Request("https://studio.test/api/admin/dashboard", { headers }));
  expect(await response.json()).toMatchObject({
    asaasRevenue: { grossFormatted: "R$ 25,00", feesFormatted: "R$ 0,90", netFormatted: "R$ 24,10", reportedPayments: 1, missingPayments: 0 },
    statement: [{ gatewayNetFormatted: "R$ 24,10" }],
  });
  const detailsUrl = `https://studio.test/api/admin/orders/details?orderId=${transaction.orderId}&transactionId=${transaction.id}`;
  const details = await orderDetails(new Request(detailsUrl, { headers }));
  expect(await details.json()).toMatchObject({ buyerPhone: "11987654321" });
});

it("ignora evento fora do escopo com 200 e rejeita payload suportado inválido com 400", async () => {
  const h = getHarness();
  const ignored = await webhook(post({
    id: "evt-out-of-scope", event: "PAYMENT_CREATED", payment: { id: "pay-1" },
  }, asaasWebhookHeaders));
  expect(ignored.status).toBe(200);
  expect(await ignored.json()).toEqual({ ignored: true });

  const invalid = await webhook(post({
    id: "evt-invalid", event: "PAYMENT_CONFIRMED", payment: { id: "pay-1" },
  }, asaasWebhookHeaders));
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ error: "INVALID_WEBHOOK_PAYLOAD" });

  const invalidJson = await webhook(webhookRequest("{", asaasWebhookHeaders));
  expect(invalidJson.status).toBe(400);
  expect(await invalidJson.json()).toMatchObject({ error: "INVALID_JSON" });
  expect(h.repositories.webhookEvents.all()).toHaveLength(0);
});

it("responde 200 para cobranças externas e para pedidos próprios sem conciliação, registrando o alerta", async () => {
  const h = getHarness();
  const deliver = (reference?: string) => webhook(post({
    id: `evt-${reference ?? "sem-referencia"}`,
    event: "PAYMENT_RECEIVED",
    payment: { id: "pay_unknown", value: 25, externalReference: reference },
  }, asaasWebhookHeaders));

  for (const reference of [undefined, "cobranca-de-outra-integracao"]) {
    const response = await deliver(reference);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ignored: true });
  }
  const missingOrder = await deliver("order_a4877ad8-64b9-4ef7-853d-38c961a91e24");
  expect(missingOrder.status).toBe(200);
  expect(await missingOrder.json()).toEqual({ accepted: true, reconciliationRequired: true });
  expect(h.logger.has("warn", "payment.reconciliation_required")).toBe(true);
  expect(h.repositories.transactions.all()).toHaveLength(0);
  expect(h.repositories.webhookEvents.all()).toHaveLength(0);
});

it("restaura a entrega só após a liquidação do ciclo de disputa atual e revoga após estorno", async () => {
  const h = getHarness();
  h.repositories.galleries.seedGallery(aDeliveredGallery({ type: GalleryType.PUBLIC_EVENT }));
  h.repositories.galleries.seedPhotos(aPhoto());
  const item = { galleryId: "gallery-1", photoId: "photo-1" };
  const downloadToken = "d".repeat(64);
  const response = await purchase(post({
    galleryId: item.galleryId,
    photoIds: [item.photoId],
    phone: "11987654321",
    cpfCnpj: "00000000000",
    paymentMethod: "PIX",
    idempotencyKey: "chargeback-order",
    downloadToken,
  }));
  expect(response.status).toBe(200);
  const order = await response.json();
  const event = (id: string, type: string, dateCreated = "2026-05-02 12:00:00", chargeback?: { status: string }) => webhook(post({
    id, event: type, dateCreated,
    payment: { id: order.externalId, value: order.amountCents / 100, confirmedDate: "2026-05-02", chargeback },
  }, asaasWebhookHeaders));
  const downloadOriginal = () => download(post({ ...item, downloadToken }));

  expect((await event("chargeback-paid", "PAYMENT_RECEIVED")).status).toBe(200);
  expect((await downloadOriginal()).status).toBe(200);

  const disputed = await event("chargeback-1", "PAYMENT_CHARGEBACK_REQUESTED", "2026-05-03 12:00:00");
  expect(disputed.status).toBe(200);
  expect(await disputed.json()).toMatchObject({
    processed: true, duplicate: false, orderStatus: "PAID",
  });
  expect(h.repositories.orders.all()[0]?.isDisputed).toBe(true);
  expect((await downloadOriginal()).status).toBe(403);

  const duplicate = await event("chargeback-1", "PAYMENT_CHARGEBACK_REQUESTED", "2026-05-03 12:00:00");
  expect(await duplicate.json()).toMatchObject({ duplicate: true });
  expect((await downloadOriginal()).status).toBe(403);

  // Recebido fora de ordem: a liquidação só é reconhecida quando chega o aviso anterior do Asaas.
  expect((await event("settlement", "PAYMENT_RECEIVED", "2026-05-06 12:00:00")).status).toBe(200);
  expect((await downloadOriginal()).status).toBe(403);
  expect((await event("reversal-pending", "PAYMENT_AWAITING_CHARGEBACK_REVERSAL", "2026-05-05 12:00:00")).status).toBe(200);
  expect(h.repositories.orders.all()[0]?.disputedAt).toBeNull();
  expect((await downloadOriginal()).status).toBe(200);

  expect((await event("chargeback-2", "PAYMENT_CHARGEBACK_REQUESTED", "2026-05-07 12:00:00")).status).toBe(200);
  expect((await event("old-reversal", "PAYMENT_CONFIRMED", "2026-05-06 18:00:00", { status: "REVERSED" })).status).toBe(200);
  expect((await event("late-original-confirm", "PAYMENT_CONFIRMED")).status).toBe(200);
  expect((await downloadOriginal()).status).toBe(403);
  expect((await event("current-reversal", "PAYMENT_CONFIRMED", "2026-05-08 12:00:00", { status: "REVERSED" })).status).toBe(200);
  expect((await downloadOriginal()).status).toBe(200);

  const refunded = await event("chargeback-refund", "PAYMENT_REFUNDED", "2026-05-09 12:00:00");
  expect(await refunded.json()).toMatchObject({
    orderStatus: "REFUNDED", transactionStatus: "REFUNDED",
  });
  expect((await downloadOriginal()).status).toBe(403);

  const late = await event("chargeback-late-confirm", "PAYMENT_CONFIRMED");
  expect(await late.json()).toMatchObject({
    orderStatus: "REFUNDED", transactionStatus: "REFUNDED",
  });
  expect((await downloadOriginal()).status).toBe(403);
});
