import { beforeEach, vi } from "vitest";
import { getContainer } from "@/infrastructure/composition/container";
import { AsaasWebhookPayloadMapper, AsaasWebhookVerifier } from "@/infrastructure/payments/asaas-webhook";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { createHarness, InMemoryAdminSessionRepository, PROPOSAL_PIN, type Harness } from "../../support/in-memory";

vi.mock("@/infrastructure/composition/container", () => ({ getContainer: vi.fn() }));
vi.mock("@/infrastructure/config/env", () => ({ getEnv: () => ({ APP_URL: "https://studio.test" }) }));
vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

const testSecret = crypto.randomUUID();
let adminSessions: InMemoryAdminSessionRepository;
let adminAuth: JwtAdminAuthorization;

/**
 * Registra o setup da suíte HTTP. O getter retorna o harness em memória
 * criado antes de cada teste, com autenticação e verificação de webhook.
 */
export function setupHttpHarness(): () => Harness {
  let harness: Harness;
  beforeEach(() => {
    harness = createHarness();
    adminSessions = new InMemoryAdminSessionRepository();
    adminAuth = new JwtAdminAuthorization(testSecret, adminSessions, {
      now: () => harness.now(),
    });
    vi.mocked(getContainer).mockReturnValue({
      ...harness,
      ...harness.repositories,
      adminAuth,
      webhookMapper: new AsaasWebhookPayloadMapper(),
      webhookVerifier: new AsaasWebhookVerifier(testSecret),
    });
  });
  return () => harness;
}

export function post(body: unknown, headers?: HeadersInit): Request {
  return new Request("https://studio.test", {
    method: "POST",
    body: JSON.stringify(body),
    headers,
  });
}

export async function adminHeaders(): Promise<Record<string, string>> {
  const { token } = await adminAuth.issueSession("studio", 300);
  return { authorization: `Bearer ${token}` };
}

export function currentAdminSessions(): InMemoryAdminSessionRepository {
  return adminSessions;
}

export function currentAdminAuth(): JwtAdminAuthorization {
  return adminAuth;
}

export const asaasWebhookHeaders = { "asaas-access-token": testSecret };
export const proposalPinHeader = { "x-proposal-pin": PROPOSAL_PIN };
export const galleryCredentials = { galleryId: "gallery-1", pin: "123456" };
