import { beforeEach, expect, it, vi } from "vitest";
import { adminProposalSchema, createProposalOutputSchema } from "@/application/dtos/proposals";
import { SignJWT } from "jose";
import { GET as availability } from "@/app/api/availability/route";
import { PATCH as quoteStatus } from "@/app/api/admin/quotes/status/route";
import { GET as publicCollections } from "@/app/api/portfolio/collections/route";
import { GET as adminCollections, POST as createCollection } from "@/app/api/admin/portfolio/collections/route";
import { PATCH as updateCollection, DELETE as deleteCollection } from "@/app/api/admin/portfolio/collections/[id]/route";
import { POST as quote } from "@/app/api/quotes/route";
import { POST as accept } from "@/app/api/proposals/accept/route";
import { GET as proposalById } from "@/app/api/proposals/[id]/route";
import { POST as webhook } from "@/app/api/webhooks/payments/route";
import { POST as unlock } from "@/app/api/galleries/unlock/route";
import { POST as download } from "@/app/api/galleries/download/route";
import { POST as checkout } from "@/app/api/galleries/checkout/route";
import { GET as details } from "@/app/api/galleries/details/route";
import { POST as purchase } from "@/app/api/store/purchase/route";
import { GET as dashboard } from "@/app/api/admin/dashboard/route";
import { POST as uploads } from "@/app/api/admin/uploads/route";
import { DELETE as deleteGallery } from "@/app/api/admin/galleries/[id]/route";
import { DELETE as deleteGalleryMedia } from "@/app/api/admin/galleries/[id]/media/route";
import {
  GET as listProposals,
  POST as createProposal,
} from "@/app/api/admin/proposals/route";
import { PATCH as updateProposal } from "@/app/api/admin/proposals/[id]/route";
import { POST as counterProposal } from "@/app/api/proposals/counter/route";
import { POST as declineProposal } from "@/app/api/proposals/decline/route";
import { POST as sendProposal } from "@/app/api/admin/proposals/send/route";
import { GET as publicGalleries } from "@/app/api/store/galleries/route";
import { GET as publicPhotos } from "@/app/api/store/photos/route";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { Money } from "@/domain/value-objects/money";
import { getContainer } from "@/infrastructure/composition/container";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { AsaasWebhookPayloadMapper, AsaasWebhookVerifier } from "@/infrastructure/payments/asaas-webhook";
import {
  aDeliveredGallery, aGallery, aPhoto, aPortfolioItem, aProposal, aTransaction, anOrder, aPaidOrder, aQuoteRequest, createHarness, PROPOSAL_PIN,
} from "../support/in-memory";

vi.mock("@/infrastructure/composition/container", () => ({ getContainer: vi.fn() }));
vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

const secret = crypto.randomUUID();
let h: ReturnType<typeof createHarness>;
beforeEach(() => {
  h = createHarness();
  vi.mocked(getContainer).mockReturnValue({
    ...h, ...h.repositories,
    adminAuth: new JwtAdminAuthorization(secret),
    webhookMapper: new AsaasWebhookPayloadMapper(),
    webhookVerifier: new AsaasWebhookVerifier(secret),
  });
});

function post(body: unknown, headers?: Record<string, string>) {
  return new Request("https://studio.test", { method: "POST", body: JSON.stringify(body), headers });
}

it("valida consentimento antes de persistir o orçamento", async () => {
  const input = {
    clientName: "Ana Silva", email: "ana@example.com", phone: "11912345678",
    eventType: "Casamento", eventDate: "2030-06-01", location: "Cuiabá",
  };
  expect((await quote(post(input))).status).toBe(400);
  expect((await quote(post({ ...input, privacyConsent: true }))).status).toBe(201);
  expect(h.repositories.quoteRequests.all()).toHaveLength(1);
});

const proposalPinHeader = { "x-proposal-pin": PROPOSAL_PIN };

async function adminHeaders() {
  const token = await new SignJWT({ role: "admin" }).setSubject("studio")
    .setExpirationTime("5m").setProtectedHeader({ alg: "HS256" }).sign(new TextEncoder().encode(secret));
  return { authorization: "Bearer " + token };
}

it("atualiza a agenda pública após o aceite e o fechamento no CRM", async () => {
  h.repositories.quoteRequests.seed(
    aQuoteRequest({ eventDate: new Date("2090-06-12"), status: QuoteRequestStatus.PROPOSAL_SENT, linkedProposalId: "proposal-1" }),
    aQuoteRequest({ id: "quote-2", eventDate: new Date("2090-06-15"), status: QuoteRequestStatus.PROPOSAL_SENT }),
  );
  h.repositories.proposals.seed(aProposal({
    status: ProposalStatus.SENT, sentAt: h.now(), expiresAt: new Date("2090-06-01"),
  }));
  async function readDays() {
    const response = await availability(new Request("https://studio.test/api/availability?month=2090-06"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    return (await response.json()).days;
  }
  const before = await readDays();
  expect(before[11]).toEqual({ date: "2090-06-12", status: "pending" });
  expect(before[14]).toEqual({ date: "2090-06-15", status: "available" });

  expect((await accept(post({
    proposalId: "proposal-1", paymentMethod: "PIX", idempotencyKey: "calendar-acceptance",
  }, proposalPinHeader))).status).toBe(200);
  expect((await readDays())[11]).toEqual({ date: "2090-06-12", status: "occupied" });

  expect((await quoteStatus(new Request("https://studio.test/api/admin/quotes/status", {
    method: "PATCH", headers: await adminHeaders(),
    body: JSON.stringify({ quoteRequestId: "quote-2", status: "WON" }),
  }))).status).toBe(200);
  expect((await readDays())[14]).toEqual({ date: "2090-06-15", status: "occupied" });
  expect((await availability(new Request("https://studio.test/api/availability?month=2090-13"))).status).toBe(400);
});

it("sincroniza o CRUD de coleções do Admin com a vitrine e conta só ensaios publicados na API pública", async () => {
  const publicUrl = "https://studio.test/api/portfolio/collections";
  const adminUrl = "https://studio.test/api/admin/portfolio/collections";
  const headers = await adminHeaders();
  const list = async () => (await publicCollections(new Request(publicUrl))).json();
  expect(await list()).toEqual({ items: [], useCategoryFallback: true });
  expect((await adminCollections(new Request(adminUrl))).status).toBe(401);

  const created = await createCollection(post({ name: "Casamentos", sortOrder: 3 }, headers));
  expect(created.status).toBe(201);
  const { id } = await created.json();
  expect(await list()).toEqual({ items: [], useCategoryFallback: false });

  h.repositories.portfolio.seed(
    aPortfolioItem({ id: "publicado", collectionId: id, published: true }),
    aPortfolioItem({ id: "rascunho", collectionId: id, published: false }),
  );
  const coverImageUrl = "/api/media/portfolio/capa.jpg";
  const collectionUrl = adminUrl + "/" + id;
  const patchCollection = (body: unknown) => updateCollection(new Request(collectionUrl, {
    method: "PATCH", headers, body: JSON.stringify(body),
  }));
  expect((await patchCollection({
    name: "Casamentos em filme", description: "Coleção editorial", coverImageUrl, sortOrder: 1, published: true,
  })).status).toBe(200);
  const admin = await adminCollections(new Request(adminUrl, { headers }));
  expect(await admin.json()).toMatchObject({ items: [{ id, name: "Casamentos em filme", sortOrder: 1, published: true }] });
  expect(await list()).toMatchObject({ useCategoryFallback: false, items: [{
    id, name: "Casamentos em filme", description: "Coleção editorial", coverImageUrl, sortOrder: 1, itemCount: 1,
  }] });

  expect((await patchCollection({ published: false })).status).toBe(200);
  expect(await list()).toEqual({ items: [], useCategoryFallback: false });
  expect((await deleteCollection(new Request(collectionUrl, { method: "DELETE", headers }))).ok).toBe(true);
  expect(await list()).toEqual({ items: [], useCategoryFallback: true });
});

it("envia proposta criada pela API e habilita o aceite do cliente", async () => {
  h.repositories.quoteRequests.seed(aQuoteRequest());
  const token = await new SignJWT({ role: "admin" }).setSubject("studio")
    .setExpirationTime("5m").setProtectedHeader({ alg: "HS256" }).sign(new TextEncoder().encode(secret));
  const headers = { authorization: `Bearer ${token}` };
  const created = await createProposal(post({
    quoteRequestId: "quote-1", title: "Casamento", totalCents: 500000,
    depositCents: 150000, expiresAt: "2030-06-01T12:00:00.000Z",
  }, headers));
  expect(created.status).toBe(201);
  const { id } = await created.json();
  expect((await sendProposal(post({ proposalId: id }))).status).toBe(401);
  const acceptance = { proposalId: id, paymentMethod: "PIX", idempotencyKey: "deposit-send" };
  const detailsUrl = `https://studio.test/api/proposals/${id}`;
  expect((await proposalById(new Request(detailsUrl, { headers: proposalPinHeader }))).status).toBe(404);
  expect((await proposalById(new Request(detailsUrl, { headers }))).status).toBe(200);
  expect((await accept(post(acceptance, proposalPinHeader))).status).toBe(404);
  expect(h.payments.charges).toHaveLength(0);

  const sent = await sendProposal(post({ proposalId: id }, headers));
  expect(sent.status).toBe(200);
  const body = await sent.json();
  expect(body).toMatchObject({ id, status: ProposalStatus.SENT, sentAt: h.now().toISOString() });
  expect(body.pin).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  expect(await (await sendProposal(post({ proposalId: id }, headers))).json()).toEqual({ ...body, pin: null });
  expect((await h.repositories.quoteRequests.findById("quote-1"))?.status).toBe(QuoteRequestStatus.PROPOSAL_SENT);
  expect((await accept(post({ ...acceptance, admin: true }, headers))).status).toBe(403);
  const accepted = await accept(post(acceptance, { "x-proposal-pin": body.pin }));
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toMatchObject({ proposalStatus: ProposalStatus.ACCEPTED });
  expect((await sendProposal(post({ proposalId: id }, headers))).status).toBe(409);
});

it("bloqueia PATCH direto para Proposta Enviada sem envio real da proposta", async () => {
  h.repositories.quoteRequests.seed(
    aQuoteRequest({ status: QuoteRequestStatus.IN_REVIEW }),
  );
  const headers = await adminHeaders();
  const moveToSent = () => quoteStatus(new Request(
    "https://studio.test/api/admin/quotes/status",
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        quoteRequestId: "quote-1",
        status: QuoteRequestStatus.PROPOSAL_SENT,
      }),
    },
  ));
  expect((await moveToSent()).status).toBe(409);
  expect((await h.repositories.quoteRequests.findById("quote-1"))?.status).toBe(
    QuoteRequestStatus.IN_REVIEW,
  );

  const created = await createProposal(post({
    quoteRequestId: "quote-1",
    title: "Casamento",
    totalCents: 500000,
    depositCents: 150000,
    expiresAt: "2030-06-01T12:00:00.000Z",
  }, headers));
  expect(created.status).toBe(201);
  const proposal = createProposalOutputSchema.parse(await created.json());
  expect((await moveToSent()).status).toBe(409);

  const edited = await updateProposal(new Request(
    `https://studio.test/api/admin/proposals/${proposal.id}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({ title: "Casamento revisado" }),
    },
  ));
  expect(edited.status).toBe(200);
  expect(adminProposalSchema.parse(await edited.json())).toMatchObject({
    id: proposal.id,
    publicCode: proposal.publicCode,
    status: ProposalStatus.DRAFT,
    title: "Casamento revisado",
  });
  expect((await sendProposal(post({ proposalId: proposal.id }))).status).toBe(401);
  expect((await h.repositories.quoteRequests.findById("quote-1"))?.status).toBe(
    QuoteRequestStatus.IN_REVIEW,
  );

  expect((await sendProposal(post({ proposalId: proposal.id }, headers))).status).toBe(200);
  expect((await h.repositories.quoteRequests.findById("quote-1"))?.status).toBe(
    QuoteRequestStatus.PROPOSAL_SENT,
  );
});

it("aceita proposta, gera sinal e confirma uma única vez via Asaas", async () => {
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
    const result = await webhook(post(event, { "asaas-access-token": secret }));
    expect(await result.json()).toMatchObject({
      duplicate, processed: !duplicate, orderId: deposit.orderId, orderStatus: "PAID",
    });
  }
});

it("expõe proposta por id sem dados de contato e retorna 404 quando ausente", async () => {
  h.repositories.quoteRequests.seed(aQuoteRequest());
  h.repositories.proposals.seed(
    aProposal({ status: ProposalStatus.SENT, sentAt: h.now() }),
  );
  const url = "https://studio.test/api/proposals/proposal-1";
  expect((await proposalById(new Request(url))).status).toBe(403);
  const response = await proposalById(new Request(url, { headers: proposalPinHeader }));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toMatchObject({
    id: "proposal-1",
    totalCents: 500000,
    depositCents: 150000,
    event: { type: "Casamento", location: "São Paulo" },
  });
  expect(JSON.stringify(body)).not.toContain("ana@example.com");
  expect(JSON.stringify(body)).not.toContain("11912345678");
  const missing = await proposalById(
    new Request("https://studio.test/api/proposals/inexistente"),
  );
  expect(missing.status).toBe(404);
});

it("expõe CRM autenticado, atualiza plano e registra contra-proposta pública", async () => {
  h.repositories.quoteRequests.seed(aQuoteRequest());
  const token = await new SignJWT({ role: "admin" }).setSubject("studio")
    .setExpirationTime("5m").setProtectedHeader({ alg: "HS256" }).sign(new TextEncoder().encode(secret));
  const headers = { authorization: `Bearer ${token}` };

  const created = await createProposal(post({
    quoteRequestId: "quote-1",
    title: "Casamento",
    depositCents: 150000,
    expiresAt: "2030-06-01T12:00:00.000Z",
    paymentTerms: "50% no aceite",
    deadlineDays: 30,
    items: [
      { description: "Cobertura 8h", quantity: 2, unitPriceCents: 200000 },
      { description: "Álbum 30x30", quantity: 1, unitPriceCents: 100000 },
    ],
    discountCents: 50000,
  }, headers));
  expect(created.status).toBe(201);
  const proposal = await created.json();
  expect(proposal).toMatchObject({
    totalCents: 450000,
    subtotalCents: 500000,
    discountCents: 50000,
  });
  expect(proposal.publicCode).toMatch(/^PROP-[A-Z0-9]{6}$/);
  expect(proposal.pin).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

  expect((await listProposals(new Request("https://studio.test/api/admin/proposals"))).status).toBe(401);
  const listed = await listProposals(new Request("https://studio.test/api/admin/proposals", { headers }));
  expect(listed.status).toBe(200);
  const crm = await listed.json();
  expect(crm.items).toHaveLength(1);
  expect(crm.items[0].publicCode).toBe(proposal.publicCode);
  // O PIN em claro só é retornado na emissão (criação/envio/regeneração), nunca na listagem.
  expect(JSON.stringify(crm)).not.toContain(proposal.pin);
  expect(JSON.stringify(crm)).not.toContain("pinHash");
  expect(crm.metrics).toMatchObject({
    totalProposals: 1,
    openCount: 0,
    openValueCents: 0,
    acceptedCount: 0,
    closedRevenueCents: 0,
    conversionRatePct: 0,
  });

  const url = `https://studio.test/api/admin/proposals/${proposal.id}`;
  const patch = (body: unknown, extra?: Record<string, string>) =>
    new Request(url, { method: "PATCH", body: JSON.stringify(body), headers: extra });
  expect((await updateProposal(patch({ title: "Sem auth" }))).status).toBe(401);
  const updated = await updateProposal(patch({
    title: "Casamento revisado",
    depositCents: 100000,
    deadlineDays: 20,
  }, headers));
  expect(updated.status).toBe(200);
  expect(await updated.json()).toMatchObject({
    id: proposal.id,
    title: "Casamento revisado",
    totalCents: 450000,
    depositCents: 100000,
    deadlineDays: 20,
  });

  expect((await counterProposal(post({
    publicCode: proposal.publicCode,
    message: "Podemos incluir o álbum impresso?",
  }))).status).toBe(404);

  const sent = await sendProposal(post({ proposalId: proposal.id }, headers));
  expect(sent.status).toBe(200);
  const customerHeaders = { "x-proposal-pin": (await sent.json()).pin };
  const countered = await counterProposal(post({
    publicCode: proposal.publicCode.toLowerCase(),
    message: "Podemos incluir o álbum impresso no pacote?",
  }, customerHeaders));
  expect(countered.status).toBe(200);
  expect((await h.repositories.quoteRequests.findById("quote-1"))?.status).toBe(QuoteRequestStatus.IN_REVIEW);
  expect(await countered.json()).toMatchObject({
    proposalId: proposal.id,
    status: ProposalStatus.COUNTER_PROPOSAL,
    message: "Podemos incluir o álbum impresso no pacote?",
  });

  const afterCounter = await (await listProposals(
    new Request("https://studio.test/api/admin/proposals", { headers }),
  )).json();
  expect(afterCounter.items[0]).toMatchObject({
    status: ProposalStatus.COUNTER_PROPOSAL,
    counterProposalMessage: "Podemos incluir o álbum impresso no pacote?",
  });
  expect(afterCounter.metrics).toMatchObject({
    openCount: 1,
    openValueCents: 450000,
    acceptedCount: 0,
    closedRevenueCents: 0,
    conversionRatePct: 0,
  });

  const pub = await proposalById(new Request(
    `https://studio.test/api/proposals/${proposal.publicCode.toLowerCase()}`, { headers: customerHeaders },
  ));
  expect(pub.status).toBe(200);
  expect(await pub.json()).toMatchObject({
    publicCode: proposal.publicCode,
    counterProposalMessage: "Podemos incluir o álbum impresso no pacote?",
    items: [
      { description: "Cobertura 8h", quantity: 2, unitPriceCents: 200000, subtotalCents: 400000 },
      { description: "Álbum 30x30", quantity: 1, unitPriceCents: 100000, subtotalCents: 100000 },
    ],
  });

  expect((await counterProposal(post({
    publicCode: "PROP-NAOEXI",
    message: "Mensagem detalhada para proposta inexistente.",
  }))).status).toBe(404);
  expect((await counterProposal(post({
    publicCode: proposal.publicCode.toLowerCase(),
    message: "curta",
  }))).status).toBe(400);

  const resent = await sendProposal(post({ proposalId: proposal.id }, headers));
  expect(resent.status).toBe(200);
  expect(await resent.json()).toMatchObject({ status: ProposalStatus.SENT });
});

it("prepara proposta com PIN de rascunho, compartilha link e reflete recusa no CRM", async () => {
  h.repositories.quoteRequests.seed(aQuoteRequest());
  const headers = await adminHeaders();
  const created = await createProposal(post({
    quoteRequestId: "quote-1",
    title: "Pacote Casamento",
    items: [
      { description: "Pacote — Pacote Casamento", quantity: 1, unitPriceCents: 400000 },
      { description: "Deslocamento e adicionais", quantity: 1, unitPriceCents: 50000 },
    ],
    discountCents: 30000,
    depositCents: 100000,
    expiresAt: "2030-06-01T12:00:00.000Z",
    serviceType: "Casamento",
    durationMinutes: 480,
    includedPhotos: 300,
    extraPhotoPriceCents: 4500,
    travelFeeCents: 50000,
    scopeNotes: "Cerimônia e festa",
    paymentCondition: "Pix",
    paymentTerms: "Sinal via Pix e saldo na entrega",
  }, headers));
  expect(created.status).toBe(201);
  const proposal = await created.json();
  expect(proposal).toMatchObject({
    subtotalCents: 450000,
    discountCents: 30000,
    totalCents: 420000,
    serviceType: "Casamento",
    durationMinutes: 480,
    includedPhotos: 300,
    extraPhotoPriceCents: 4500,
    travelFeeCents: 50000,
    scopeNotes: "Cerimônia e festa",
    paymentCondition: "Pix",
  });
  expect(proposal.publicCode).toMatch(/^PROP-[A-Z0-9]{6}$/);

  const draftPin = await sendProposal(post({
    proposalId: proposal.id,
    issuePin: true,
  }, headers));
  expect(draftPin.status).toBe(200);
  const draftBody = await draftPin.json();
  expect(draftBody).toMatchObject({
    id: proposal.id,
    status: ProposalStatus.DRAFT,
    sentAt: null,
  });
  expect(draftBody.pin).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  expect((await h.repositories.quoteRequests.findById("quote-1"))?.status).toBe(
    QuoteRequestStatus.NEW,
  );
  const publicUrl = `https://studio.test/api/proposals/${proposal.publicCode}`;
  expect((await proposalById(new Request(publicUrl, {
    headers: { "x-proposal-pin": draftBody.pin },
  }))).status).toBe(404);

  const sent = await sendProposal(post({ proposalId: proposal.id }, headers));
  expect(sent.status).toBe(200);
  const sentBody = await sent.json();
  expect(sentBody).toMatchObject({ status: ProposalStatus.SENT });
  expect(sentBody.pin).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  const customerHeaders = { "x-proposal-pin": sentBody.pin };

  const listed = await (await listProposals(
    new Request("https://studio.test/api/admin/proposals", { headers }),
  )).json();
  expect(listed.metrics).toMatchObject({
    totalProposals: 1,
    openCount: 1,
    openValueCents: 420000,
    acceptedCount: 0,
    conversionRatePct: 0,
  });

  const pub = await proposalById(new Request(publicUrl, { headers: customerHeaders }));
  expect(pub.status).toBe(200);
  const publicBody = await pub.json();
  expect(publicBody).toMatchObject({
    publicCode: proposal.publicCode,
    serviceType: "Casamento",
    durationMinutes: 480,
    includedPhotos: 300,
    extraPhotoPriceCents: 4500,
    travelFeeCents: 50000,
    scopeNotes: "Cerimônia e festa",
    paymentCondition: "Pix",
    paymentTerms: "Sinal via Pix e saldo na entrega",
  });
  expect(publicBody).not.toHaveProperty("pin");
  expect(publicBody).not.toHaveProperty("pinHash");
  expect(JSON.stringify(publicBody)).not.toContain(sentBody.pin);

  expect((await declineProposal(post({ proposalId: proposal.id }))).status).toBe(403);
  const declined = await declineProposal(
    post({ proposalId: proposal.id }, customerHeaders),
  );
  expect(declined.status).toBe(200);
  expect(await declined.json()).toMatchObject({
    proposalId: proposal.id,
    status: ProposalStatus.DECLINED,
  });
  expect((await h.repositories.quoteRequests.findById("quote-1"))?.status).toBe(
    QuoteRequestStatus.LOST,
  );
  const afterDecline = await (await listProposals(
    new Request("https://studio.test/api/admin/proposals", { headers }),
  )).json();
  expect(afterDecline.items[0]).toMatchObject({ status: ProposalStatus.DECLINED });
  expect(afterDecline.metrics).toMatchObject({
    openCount: 0,
    openValueCents: 0,
    acceptedCount: 0,
    closedRevenueCents: 0,
    conversionRatePct: 0,
  });
});

it("compartilha o limite de PIN entre leitura, aceite e contraproposta", async () => {
  h.repositories.quoteRequests.seed(aQuoteRequest({ status: QuoteRequestStatus.PROPOSAL_SENT }));
  const proposal = aProposal({ status: ProposalStatus.SENT, sentAt: h.now() });
  h.repositories.proposals.seed(proposal);
  const wrongPin = { "x-proposal-pin": "Z9Z9Z9" };
  const counter = { publicCode: proposal.publicCode, message: "Podemos incluir o álbum impresso?" };
  const acceptance = { proposalId: proposal.id, paymentMethod: "PIX", idempotencyKey: "deposit-limited" };
  for (let attempt = 0; attempt < 3; attempt++) {
    const url = `https://studio.test/api/proposals/${proposal.publicCode}`;
    expect((await proposalById(new Request(url, { headers: wrongPin }))).status).toBe(403);
  }
  expect((await accept(post(acceptance, wrongPin))).status).toBe(403);
  expect((await counterProposal(post(counter, wrongPin))).status).toBe(403);
  expect((await counterProposal(post(counter, proposalPinHeader))).status).toBe(429);
  expect(h.payments.charges).toHaveLength(0);
  expect(h.repositories.proposals.all()[0]?.status).toBe(ProposalStatus.SENT);
  expect(h.repositories.quoteRequests.all()[0]?.status).toBe(QuoteRequestStatus.PROPOSAL_SENT);
});

const credentials = { galleryId: "gallery-1", pin: "123456" };

it("bloqueia detalhes, desbloqueio, seleção e original no instante de expiração", async () => {
  h.repositories.galleries.seedGallery(aGallery({
    status: GalleryStatus.DELIVERED, expiresAt: h.now(),
  }));
  h.repositories.galleries.seedPhotos(aPhoto({ includedInPackage: true }));
  const verify = vi.spyOn(h.hasher, "verify");
  const responses = await Promise.all([
    details(new Request("https://studio.test/api/galleries/details?galleryId=gallery-1", {
      headers: { "x-gallery-pin": credentials.pin },
    })),
    unlock(post(credentials)),
    checkout(post({ ...credentials, photoIds: ["photo-1"], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX", idempotencyKey: "expired-selection" })),
    download(post({ ...credentials, photoId: "photo-1" })),
  ]);
  for (const response of responses) {
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ message: "Galeria expirada." });
  }
  expect(verify).not.toHaveBeenCalled();
  expect(h.storage.downloads).toHaveLength(0);
  expect(h.payments.charges).toHaveLength(0);
});

it("omite álbum público expirado da vitrine e bloqueia prévias e compra", async () => {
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
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  expect((await unlock(post(credentials))).status).toBe(200);
  for (let i = 0; i < 5; i++) {
    expect((await unlock(post({ ...credentials, pin: "000000", clientKey: String(i) }))).status).toBe(403);
  }
  const verify = vi.spyOn(h.hasher, "verify");
  const result = await download(post({ ...credentials, photoId: "photo-1" }));
  expect(result.status).toBe(429);
  expect(verify).not.toHaveBeenCalled();
  expect(result.headers.get("Retry-After")).toBeTruthy();
  expect(JSON.stringify(h.logger)).not.toContain("000000");
});

it("exige pedido pago e vinculado antes de assinar o original", async () => {
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  h.repositories.galleries.seedPhotos(aPhoto({ paid: true, orderId: "order-1" }));
  h.repositories.orders.seed(anOrder(), aPaidOrder({ id: "another" }));
  const input = { ...credentials, photoId: "photo-1" };
  expect((await download(post(input))).status).toBe(403);
  expect((await download(post({ ...input, orderId: "another" }))).status).toBe(403);
  expect(h.storage.downloads).toHaveLength(0);
  h.repositories.orders.seed(aPaidOrder());
  const consume = vi.spyOn(h.rateLimiter, "consume");
  const verify = vi.spyOn(h.hasher, "verify");
  expect((await download(post(input))).status).toBe(200);
  expect(consume).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ key: "gallery-pin:gallery-1:http" }));
  expect(verify).toHaveBeenCalledExactlyOnceWith(credentials.pin, "argon2id$123456");
  expect(consume.mock.invocationCallOrder[0]).toBeLessThan(verify.mock.invocationCallOrder[0]!);
});

it("bloqueia a consulta de detalhes antes de executar o hash do PIN", async () => {
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  for (let i = 0; i < 5; i++) {
    expect((await unlock(post({ ...credentials, pin: "000000" }))).status).toBe(403);
  }
  const verify = vi.spyOn(h.hasher, "verify");
  const response = await details(new Request("https://studio.test/api/galleries/details?galleryId=gallery-1", {
    headers: { "x-gallery-pin": credentials.pin },
  }));
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBeTruthy();
  expect(verify).not.toHaveBeenCalled();
});

it("mantém o código fora das respostas públicas e exige-o para o original", async () => {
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
  expect((await webhook(post(event, { "asaas-access-token": secret }))).status).toBe(200);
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

it("exige JWT administrativo válido", async () => {
  expect((await dashboard(new Request("https://studio.test"))).status).toBe(401);
  const token = await new SignJWT({ role: "admin" }).setSubject("studio")
    .setProtectedHeader({ alg: "HS256" }).setExpirationTime("5m").sign(new TextEncoder().encode(secret));
  const result = await dashboard(new Request("https://studio.test", {
    headers: { authorization: `Bearer ${token}` },
  }));
  expect(result.status).toBe(200);
});

it("filtra extrato do dashboard e exporta CSV filtrado", async () => {
  h.repositories.orders.seed(
    aPaidOrder({ id: "order-package", type: OrderType.PACKAGE }),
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

  const token = await new SignJWT({ role: "admin" }).setSubject("studio")
    .setExpirationTime("5m").setProtectedHeader({ alg: "HS256" }).sign(new TextEncoder().encode(secret));
  const headers = { authorization: `Bearer ${token}` };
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
  });
});

it("emite tickets de upload em lote somente para o administrador", async () => {
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  const input = {
    galleryId: "gallery-1",
    files: [{
      fileName: "original.jpg", contentType: "image/jpeg",
      sizeBytes: 1024, width: 80, height: 60,
    }],
  };
  expect((await uploads(post(input))).status).toBe(401);
  const token = await new SignJWT({ role: "admin" }).setSubject("studio")
    .setProtectedHeader({ alg: "HS256" }).setExpirationTime("5m").sign(new TextEncoder().encode(secret));
  const headers = { authorization: `Bearer ${token}` };
  const oversized = { ...input, files: [{ ...input.files[0], sizeBytes: 50 * 1024 * 1024 + 1 }] };
  expect((await uploads(post(oversized, headers))).status).toBe(400);
  const response = await uploads(post(input, headers));
  expect(response.status).toBe(200);
  expect((await response.json()).uploads).toHaveLength(1);
});

it("permite compras paralelas da mesma foto com pedidos e tokens independentes", async () => {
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
    }, { "asaas-access-token": secret }));
    expect(confirmed.status).toBe(200);
    expect((await download(post({ ...item, downloadToken: buyer.downloadToken }))).status).toBe(200);
  }
  expect(h.repositories.galleries.allPhotos()[0]).toMatchObject({ orderId: null, paid: false, selected: false });
});

it("bloqueia a compra em álbum READY antes de criar cobrança", async () => {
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

it("conta a cota inclusa entre checkouts paralelos e libera apenas a foto inclusa sem pagamento", async () => {
  h.repositories.galleries.seedGallery(aDeliveredGallery({ includedPhotos: 1 }));
  h.repositories.galleries.seedPhotos(aPhoto(), aPhoto({ id: "photo-2" }));
  const ids = ["photo-1", "photo-2"];
  const responses = await Promise.all(ids.map((photoId) => checkout(post({
    ...credentials, photoIds: [photoId], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX", idempotencyKey: `quota-${photoId}`,
  }))));
  expect(responses.map((response) => response.status)).toEqual([200, 200]);
  const outputs = await Promise.all(responses.map((response) => response.json()));
  const freeIndex = outputs.findIndex((output) => !output.requiresPayment);
  expect(outputs.filter((output) => !output.requiresPayment)).toHaveLength(1);
  expect(h.payments.charges).toHaveLength(1);
  expect(await h.repositories.galleries.countIncludedPhotos(credentials.galleryId)).toBe(1);
  const photoId = ids[freeIndex];
  expect((await download(post({ ...credentials, photoId }))).status).toBe(200);
  expect((await download(post({ galleryId: credentials.galleryId, photoId }))).status).toBe(403);
  expect((await download(post({ ...credentials, photoId: ids[1 - freeIndex] }))).status).toBe(403);
});

it("isola o estorno público e ignora uma confirmação atrasada", async () => {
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
  }, { "asaas-access-token": secret }));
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
  h.repositories.galleries.seedGallery(aDeliveredGallery({ includedPhotos: 1 }));
  h.repositories.galleries.seedPhotos(aPhoto(), aPhoto({ id: "photo-2", displayOrder: 1 }));
  const response = await checkout(post({
    ...credentials, photoIds: ["photo-1", "photo-2"], phone: "11987654321", cpfCnpj: "00000000000", paymentMethod: "PIX", idempotencyKey: "mixed-checkout",
  }));
  expect(response.status).toBe(200);
  const { externalId, amountCents } = await response.json();
  const event = (id: string, type: string) => webhook(post({
    id, event: type, payment: { id: externalId, value: amountCents / 100 },
  }, { "asaas-access-token": secret }));
  const refunded = await event("refund-before-confirm", "PAYMENT_REFUNDED");
  expect(await refunded.json()).toMatchObject({ orderStatus: "REFUNDED", transactionStatus: "REFUNDED" });
  expect((await event("confirm-after-refund", "PAYMENT_RECEIVED")).status).toBe(200);
  expect((await download(post({ ...credentials, photoId: "photo-1" }))).status).toBe(200);
  expect((await download(post({ ...credentials, photoId: "photo-2" }))).status).toBe(403);
  expect(h.repositories.galleries.allPhotos().find((photo) => photo.id === "photo-2")?.orderId).toBeNull();
});


async function galleryDeletionRequest(mediaIds?: string[]) {
  const token = await new SignJWT({ role: "admin" }).setSubject("studio")
    .setExpirationTime("5m").setProtectedHeader({ alg: "HS256" })
    .sign(new TextEncoder().encode(secret));
  return new Request(`https://studio.test/api/admin/galleries/gallery-1${mediaIds ? "/media" : ""}`, {
    method: "DELETE",
    headers: { authorization: `Bearer ${token}` },
    body: mediaIds ? JSON.stringify({ photoIds: mediaIds }) : undefined,
  });
}

it("protege DELETE de álbum sem autenticação e mantém banco e storage intactos", async () => {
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
  h.repositories.galleries.seedGallery(aGallery());
  h.repositories.galleries.seedPhotos(aPhoto(flags));

  expect((await deleteGallery(await galleryDeletionRequest())).status).toBe(409);
  expect(await h.repositories.galleries.findPhotoById("photo-1")).not.toBeNull();
  expect(await h.repositories.galleries.listPendingMediaCleanup("gallery-1")).toEqual([]);
  expect(h.storage.deleted).toEqual([]);
});

it("preserva mídias de álbum público registradas em pedido pago", async () => {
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
