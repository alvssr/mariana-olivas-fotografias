import { setupHttpHarness, adminHeaders, post, proposalPinHeader } from "./http-test-helpers";
import { expect, it } from "vitest";
import { POST as accept } from "@/app/api/proposals/accept/route";
import { GET as proposalById } from "@/app/api/proposals/[id]/route";
import { GET as listProposals, POST as createProposal } from "@/app/api/admin/proposals/route";
import { PATCH as updateProposal } from "@/app/api/admin/proposals/[id]/route";
import { POST as counterProposal } from "@/app/api/proposals/counter/route";
import { POST as declineProposal } from "@/app/api/proposals/decline/route";
import { POST as sendProposal } from "@/app/api/admin/proposals/send/route";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { aProposal, aQuoteRequest } from "../../support/in-memory";

const getHarness = setupHttpHarness();

it("envia proposta criada pela API e habilita o aceite do cliente", async () => {
  const h = getHarness();
  h.repositories.quoteRequests.seed(aQuoteRequest());
  const headers = await adminHeaders();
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

it("expõe proposta por id sem dados de contato e retorna 404 quando ausente", async () => {
  const h = getHarness();
  h.repositories.quoteRequests.seed(
    aQuoteRequest({ message: "Mensagem privada do CRM" }),
  );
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
    event: { type: "Casamento", location: "São Paulo", notes: null },
  });
  expect(body).not.toHaveProperty("quoteRequestId");
  expect(JSON.stringify(body)).not.toContain("ana@example.com");
  expect(JSON.stringify(body)).not.toContain("11912345678");
  expect(JSON.stringify(body)).not.toContain("Mensagem privada do CRM");
  const missing = await proposalById(
    new Request("https://studio.test/api/proposals/inexistente"),
  );
  expect(missing.status).toBe(404);
});

it("expõe CRM autenticado, atualiza plano e registra contra-proposta pública", async () => {
  const h = getHarness();
  h.repositories.quoteRequests.seed(aQuoteRequest({ eventTime: "16:00", message: "Preferência privada" }));
  const headers = await adminHeaders();
  const serviceDetails = {
    eventLocation: "Rua das Flores, 123",
    eventTime: "17:30",
    includedScope: "Cobertura da cerimônia",
    excludedScope: "Álbum impresso",
    previewBusinessDays: 4,
    finalDeliveryBusinessDays: 20,
    balanceTerms: "Saldo na entrega",
    reschedulingTerms: "Remarcar em caso de chuva",
    usageTerms: "Portfólio apenas com autorização",
  };

  const created = await createProposal(post({
    quoteRequestId: "quote-1",
    title: "Casamento",
    depositCents: 150000,
    expiresAt: "2030-06-01T12:00:00.000Z",
    paymentTerms: "50% no aceite",
    deadlineDays: 30,
    serviceDetails,
    extraHourPriceCents: 25000,
    items: [
      { description: "Cobertura 8h", quantity: 2, unitPriceCents: 200000 },
      { description: "Álbum 30x30", quantity: 1, unitPriceCents: 100000 },
      { description: "Outros adicionais", quantity: 1, unitPriceCents: 20000 },
    ],
    discountCents: 50000,
  }, headers));
  expect(created.status).toBe(201);
  const proposal = await created.json();
  expect(proposal).toMatchObject({
    totalCents: 470000,
    subtotalCents: 520000,
    discountCents: 50000,
    serviceDetails: { ...serviceDetails, includesRaw: false },
    extraHourPriceCents: 25000,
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
  expect((await updateProposal(patch({ serviceDetails: { ...serviceDetails, previewBusinessDays: 1.5 } }, headers))).status).toBe(400);
  expect((await updateProposal(patch({ extraHourPriceCents: -1 }, headers))).status).toBe(400);
  const updated = await updateProposal(patch({
    title: "Casamento revisado",
    depositCents: 100000,
    deadlineDays: 20,
    serviceDetails: { ...serviceDetails, eventTime: "18:00", previewBusinessDays: null, includesRaw: true },
    extraHourPriceCents: null,
  }, headers));
  expect(updated.status).toBe(200);
  expect(await updated.json()).toMatchObject({
    id: proposal.id,
    title: "Casamento revisado",
    totalCents: 470000,
    depositCents: 100000,
    deadlineDays: 20,
    extraHourPriceCents: null,
  });

  expect((await counterProposal(post({
    publicCode: proposal.publicCode,
    message: "Podemos incluir o álbum impresso?",
  }))).status).toBe(404);

  const sent = await sendProposal(post({ proposalId: proposal.id }, headers));
  expect(sent.status).toBe(200);
  const customerHeaders = { "x-proposal-pin": (await sent.json()).pin };
  const publicProposal = await proposalById(new Request(`https://studio.test/api/proposals/${proposal.id}`, { headers: customerHeaders }));
  const publicBody = await publicProposal.json();
  expect(publicBody).toMatchObject({
    event: { location: serviceDetails.eventLocation, notes: null },
    serviceDetails: { ...serviceDetails, eventTime: "18:00", previewBusinessDays: null, includesRaw: true },
    extraHourPriceCents: null,
  });
  expect(JSON.stringify(publicBody)).not.toContain("Preferência privada");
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
    openValueCents: 470000,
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
      { description: "Outros adicionais", quantity: 1, unitPriceCents: 20000, subtotalCents: 20000 },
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
  const h = getHarness();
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
  const h = getHarness();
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
