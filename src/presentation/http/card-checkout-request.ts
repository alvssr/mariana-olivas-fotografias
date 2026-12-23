import { isIP } from "node:net";
import { RateLimitExceededError } from "@/application/errors/application-error";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";
import { fingerprint } from "@/application/use-cases/billing/checkout-fingerprint";
import { getEnv } from "@/infrastructure/config/env";
import { HttpError } from "./http-error";
import { bodyField } from "./http-utils";

/** Per-IP limit for public writes without requiring the card-only trusted header. */
export async function enforcePublicWriteRateLimit(
  request: Request,
  deps: { rateLimiter: RateLimiterPort },
  scope: string,
  limit = 10,
  windowSeconds = 600,
): Promise<void> {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const ip = [forwarded, realIp].find((value): value is string => !!value && isIP(value) > 0) ?? "unknown";
  const result = await deps.rateLimiter.consume({
    key: `${scope}:${await fingerprint([ip])}`,
    limit,
    windowSeconds,
  });
  if (!result.allowed) throw new RateLimitExceededError(result.retryAfterSeconds);
}

/** Enable only behind an HTTPS proxy that overwrites the configured IP header. */
export async function cardCheckoutIp(request: Request, body: unknown, deps: { rateLimiter: RateLimiterPort }, quote = false) {
  if (!quote && bodyField(body, "paymentMethod") !== "CREDIT_CARD") {
    await enforcePublicWriteRateLimit(request, deps, "checkout-pix-boleto", 10, 600);
    return;
  }

  const { ASAAS_TRUSTED_CLIENT_IP_HEADER: header, APP_URL } = getEnv();
  const origin = request.headers.get("origin");
  const appUrl = new URL(APP_URL);
  const ip = header && request.headers.get(header);
  if (appUrl.protocol !== "https:" || (origin && origin !== appUrl.origin) ||
      request.headers.get("sec-fetch-site") === "cross-site" || !ip || !isIP(ip)) {
    throw new HttpError(422, "CARD_UNAVAILABLE", "Cartão indisponível neste acesso. Escolha Pix ou boleto.");
  }
  const limit = await deps.rateLimiter.consume({
    key: `${quote ? "checkout-quote" : "checkout-card"}:${await fingerprint([ip])}`,
    limit: quote ? 30 : 10, windowSeconds: quote ? 60 : 600,
  });
  if (!limit.allowed) throw new RateLimitExceededError(limit.retryAfterSeconds);
  return ip;
}
