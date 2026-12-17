import { beforeEach, expect, it, vi } from "vitest";
import { SignJWT } from "jose";
import { POST as quote } from "@/app/api/quotes/route";
import { POST as accept } from "@/app/api/proposals/accept/route";
import { GET as proposalById } from "@/app/api/proposals/[id]/route";
import { POST as webhook } from "@/app/api/webhooks/payments/route";
import { POST as unlock } from "@/app/api/galleries/unlock/route";
import { POST as download } from "@/app/api/galleries/download/route";
import { GET as dashboard } from "@/app/api/admin/dashboard/route";
import { ProposalStatus } from "@/domain/enums/proposal-status";
import { getContainer } from "@/infrastructure/composition/container";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { AsaasWebhookPayloadMapper, AsaasWebhookVerifier } from "@/infrastructure/payments/asaas-webhook";
import {
  aDeliveredGallery, aPhoto, aProposal, anOrder, aPaidOrder, aQuoteRequest, createHarness, InMemoryPortfolioRepository,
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
    ...h, ...h.repositories, portfolio: new InMemoryPortfolioRepository(),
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

it("aceita proposta, gera sinal e confirma uma única vez via Asaas", async () => {
  h.repositories.quoteRequests.seed(aQuoteRequest());
  h.repositories.proposals.seed(aProposal({ status: ProposalStatus.SENT, sentAt: h.now() }));
  const response = await accept(post({
    proposalId: "proposal-1", paymentMethod: "PIX", idempotencyKey: "deposit-1",
  }));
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
  const response = await proposalById(
    new Request("https://studio.test/api/proposals/proposal-1"),
  );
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

const credentials = { galleryId: "gallery-1", pin: "123456" };

it("limita PIN mesmo alternando rotas e clientKey", async () => {
  h.repositories.galleries.seedGallery(aDeliveredGallery());
  expect((await unlock(post(credentials))).status).toBe(200);
  for (let i = 0; i < 5; i++) {
    expect((await unlock(post({ ...credentials, pin: "000000", clientKey: String(i) }))).status).toBe(403);
  }
  const result = await download(post({ ...credentials, photoId: "photo-1" }));
  expect(result.status).toBe(429);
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
  expect((await download(post(input))).status).toBe(200);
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
