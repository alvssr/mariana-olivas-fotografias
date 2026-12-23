import { setupHttpHarness, adminHeaders, post, proposalPinHeader } from "./http-test-helpers";
import { expect, it } from "vitest";
import { adminProposalSchema, createProposalOutputSchema } from "@/application/dtos/proposals";
import { GET as availability } from "@/app/api/availability/route";
import { PATCH as quoteStatus } from "@/app/api/admin/quotes/status/route";
import { PATCH as linkAlbum } from "@/app/api/admin/quotes/album/route";
import { GET as listQuotes } from "@/app/api/admin/quotes/route";
import { POST as quote } from "@/app/api/quotes/route";
import { POST as accept } from "@/app/api/proposals/accept/route";
import { POST as createProposal } from "@/app/api/admin/proposals/route";
import { PATCH as updateProposal } from "@/app/api/admin/proposals/[id]/route";
import { POST as sendProposal } from "@/app/api/admin/proposals/send/route";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { aGallery, aProposal, aQuoteRequest } from "../../support/in-memory";

const getHarness = setupHttpHarness();

it("mantém o álbum privado vinculado nas etapas pós-fechamento, sem devolver o PIN ou seu hash", async () => {
  const h = getHarness();
  h.repositories.quoteRequests.seed(
    aQuoteRequest({ status: QuoteRequestStatus.WON }),
    aQuoteRequest({ id: "open-quote" }),
  );
  h.repositories.galleries.seedGallery(aGallery({ title: "Nosso casamento", pinHash: "hash-de-teste" }));
  const headers = await adminHeaders();
  const patch = (body: unknown, auth?: HeadersInit) => new Request("https://studio.test", {
    method: "PATCH", headers: auth, body: JSON.stringify(body),
  });
  const album = { quoteRequestId: "quote-1", galleryId: "gallery-1" };
  expect((await linkAlbum(patch(album))).status).toBe(401);
  expect((await linkAlbum(patch({ ...album, quoteRequestId: "open-quote" }, headers))).status).toBe(409);
  expect((await linkAlbum(patch(album, headers))).status).toBe(200);
  const move = (status: QuoteRequestStatus) =>
    quoteStatus(patch({ quoteRequestId: album.quoteRequestId, status }, headers));
  expect((await move(QuoteRequestStatus.ALBUM_DELIVERED)).status).toBe(409);
  for (const status of [
    QuoteRequestStatus.EDITING_AND_ALBUM,
    QuoteRequestStatus.ALBUM_DELIVERED,
    QuoteRequestStatus.EDITING_AND_ALBUM,
    QuoteRequestStatus.WON,
  ]) {
    expect((await move(status)).status).toBe(200);
    const response = await listQuotes(new Request("https://studio.test", { headers }));
    const body = await response.text();
    expect(JSON.parse(body)).toMatchObject({
      items: expect.arrayContaining([expect.objectContaining({
        id: "quote-1", status, linkedGalleryId: album.galleryId,
      })]),
      privateAlbums: [expect.objectContaining({ title: "Nosso casamento", hasPin: true })],
    });
    expect(body).not.toMatch(/hash-de-teste|pinHash/);
  }
});

it("valida consentimento e horário antes de persistir o orçamento e listá-lo no CRM", async () => {
  const h = getHarness();
  const input = {
    clientName: "Ana Silva", email: "ana@example.com", phone: "11912345678",
    eventType: "Casamento", eventDate: "2030-06-01", location: "Cuiabá",
  };
  expect((await quote(post(input))).status).toBe(400);
  expect((await quote(post({ ...input, privacyConsent: true, eventTime: "24:00" }))).status).toBe(400);
  const created = await quote(post({ ...input, privacyConsent: true, eventTime: "16:30" }));
  expect(created.status).toBe(201);
  const { id } = await created.json();
  expect((await h.repositories.quoteRequests.findById(id))?.eventTime).toBe("16:30");
  const listed = await listQuotes(new Request("https://studio.test", { headers: await adminHeaders() }));
  expect(await listed.json()).toMatchObject({ items: [{ id, eventTime: "16:30" }] });
});

it("atualiza a agenda pública após o aceite e o fechamento no CRM", async () => {
  const h = getHarness();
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

it("bloqueia PATCH direto para Proposta Enviada sem envio real da proposta", async () => {
  const h = getHarness();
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
