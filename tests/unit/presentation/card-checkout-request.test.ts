import { beforeEach, expect, it, vi } from "vitest";
import { getEnv } from "@/infrastructure/config/env";
import { cardCheckoutIp, enforcePublicWriteRateLimit } from "@/presentation/http/card-checkout-request";

vi.mock("@/infrastructure/config/env", () => ({ getEnv: vi.fn() }));

const consume = vi.fn().mockResolvedValue({ allowed: true });
const deps = { rateLimiter: { consume, reset: vi.fn(), verifiedPinGrant: vi.fn() } };
const card = { paymentMethod: "CREDIT_CARD", remoteIp: "203.0.113.88" };
const app = "https://studio.test";

beforeEach(() => {
  consume.mockClear();
  vi.mocked(getEnv).mockReturnValue({
    APP_URL: app, ASAAS_TRUSTED_CLIENT_IP_HEADER: "x-verified-ip",
  } as ReturnType<typeof getEnv>);
});

it("usa apenas o header sobrescrito pelo proxy e não usa o IP enviado no corpo ou no X-Forwarded-For", async () => {
  const request = new Request(app, { headers: {
    origin: app, "x-verified-ip": "203.0.113.10", "x-forwarded-for": "203.0.113.20",
  } });
  await expect(cardCheckoutIp(request, card, deps)).resolves.toBe("203.0.113.10");
  expect(consume).toHaveBeenCalledWith({ key: expect.stringMatching(/^checkout-card:[a-f0-9]{64}$/), limit: 10, windowSeconds: 600 });
});

it.each([
  { origin: app, "x-forwarded-for": "203.0.113.20" },
  { origin: app, "x-verified-ip": "203.0.113.10, 203.0.113.20" },
  { origin: "https://other.test", "x-verified-ip": "203.0.113.10" },
] as const)("rejeita ausência de IP confiável, múltiplos valores ou origem diferente", async (headers) => {
  const request = new Request(app, { headers: Object.entries(headers) });
  await expect(cardCheckoutIp(request, card, deps)).rejects.toMatchObject({ code: "CARD_UNAVAILABLE" });
  expect(consume).not.toHaveBeenCalled();
});

it("uses one fallback bucket for untrusted forwarding headers on public writes", async () => {
  for (const ip of ["203.0.113.20", "203.0.113.21"]) {
    await enforcePublicWriteRateLimit(new Request(app, {
      headers: { "x-forwarded-for": ip, "x-real-ip": ip },
    }), deps, "write");
  }
  expect(consume).toHaveBeenCalledTimes(2);
  expect(consume.mock.calls[0]).toEqual(consume.mock.calls[1]);
});
