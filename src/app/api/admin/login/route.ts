import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getContainer } from "@/infrastructure/composition/container";
import { getEnv } from "@/infrastructure/config/env";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
} from "@/presentation/http/admin-session";
import { trustedClientIp } from "@/presentation/http/card-checkout-request";
import { PayloadTooLargeError, UnauthorizedError } from "@/presentation/http/http-error";
import { readJson } from "@/presentation/http/responses";

const loginInputSchema = z.object({
  email: z.email(),
  password: z.string().min(1).max(1024),
});

const ADMIN_LOGIN_RATE_LIMIT = 5;
const ADMIN_LOGIN_GLOBAL_RATE_LIMIT = 100;
const ADMIN_LOGIN_RATE_WINDOW_SECONDS = 300;

function safeEqual(left: string, right: string): boolean {
  const leftDigest = createHash("sha256").update(left).digest();
  const rightDigest = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await readJson(request, 8 * 1024);
  } catch (error) {
    if (error instanceof PayloadTooLargeError) {
      return NextResponse.json(
        { error: error.code, message: error.message },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { error: "INVALID_JSON", message: "Corpo JSON inválido." },
      { status: 400 },
    );
  }

  const parsed = loginInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Informe e-mail e senha válidos." },
      { status: 400 },
    );
  }

  const { rateLimiter, adminAuth, adminCredentials, adminPasswordHasher } = getContainer();
  const perIpKey = `admin-login:ip:${trustedClientIp(request) ?? "unknown"}`;
  const globalKey = "admin-login:global";
  const [perIpLimit, globalLimit] = await Promise.all([
    rateLimiter.consume({
      key: perIpKey,
      limit: ADMIN_LOGIN_RATE_LIMIT,
      windowSeconds: ADMIN_LOGIN_RATE_WINDOW_SECONDS,
    }),
    rateLimiter.consume({
      key: globalKey,
      limit: ADMIN_LOGIN_GLOBAL_RATE_LIMIT,
      windowSeconds: ADMIN_LOGIN_RATE_WINDOW_SECONDS,
    }),
  ]);
  if (!perIpLimit.allowed || !globalLimit.allowed) {
    const retryAfterSeconds = Math.max(
      perIpLimit.allowed ? 0 : perIpLimit.retryAfterSeconds,
      globalLimit.allowed ? 0 : globalLimit.retryAfterSeconds,
    );
    const response = NextResponse.json(
      {
        error: "RATE_LIMIT_EXCEEDED",
        message: "Muitas tentativas. Tente novamente mais tarde.",
      },
      { status: 429 },
    );
    response.headers.set("Retry-After", String(retryAfterSeconds));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const env = getEnv();
  const configuredEmail = env.ADMIN_EMAIL?.trim().toLowerCase();
  const { passwordHash, version } = await adminCredentials.get();
  if (!configuredEmail || !passwordHash) {
    return NextResponse.json(
      {
        error: "ADMIN_NOT_CONFIGURED",
        message: "Acesso administrativo não configurado no servidor.",
      },
      { status: 503 },
    );
  }

  const emailMatches = safeEqual(
    parsed.data.email.trim().toLowerCase(),
    configuredEmail,
  );
  const passwordMatches = await adminPasswordHasher.verify(parsed.data.password, passwordHash);
  if (!emailMatches || !passwordMatches) {
    return NextResponse.json(
      {
        error: new UnauthorizedError().code,
        message: "Credenciais inválidas.",
      },
      { status: 401 },
    );
  }

  // Keep the global bucket intact so distributed guessing stays capped.
  await rateLimiter.reset(perIpKey);

  const { token } = await adminAuth.issueSession(
    configuredEmail,
    ADMIN_SESSION_MAX_AGE_SECONDS,
    version,
  );

  const response = NextResponse.json({ ok: true });
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set({
    name: ADMIN_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
