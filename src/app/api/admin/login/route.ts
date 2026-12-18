import { createHash, timingSafeEqual } from "node:crypto";
import { SignJWT } from "jose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getContainer } from "@/infrastructure/composition/container";
import { getEnv } from "@/infrastructure/config/env";
import { ADMIN_PASSWORD_COST, ScryptHasher } from "@/infrastructure/security/scrypt-hasher";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
} from "@/presentation/http/admin-session";
import { UnauthorizedError } from "@/presentation/http/http-error";

const loginInputSchema = z.object({
  email: z.email(),
  password: z.string().min(1).max(1024),
});

const ADMIN_LOGIN_RATE_KEY = "admin-login";
const ADMIN_LOGIN_RATE_LIMIT = 5;
const ADMIN_LOGIN_RATE_WINDOW_SECONDS = 300;

const passwordHasher = new ScryptHasher(ADMIN_PASSWORD_COST);

function safeEqual(left: string, right: string): boolean {
  const leftDigest = createHash("sha256").update(left).digest();
  const rightDigest = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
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

  const { rateLimiter } = getContainer();
  const limit = await rateLimiter.consume({
    key: ADMIN_LOGIN_RATE_KEY,
    limit: ADMIN_LOGIN_RATE_LIMIT,
    windowSeconds: ADMIN_LOGIN_RATE_WINDOW_SECONDS,
  });
  if (!limit.allowed) {
    const response = NextResponse.json(
      {
        error: "RATE_LIMIT_EXCEEDED",
        message: "Muitas tentativas. Tente novamente mais tarde.",
      },
      { status: 429 },
    );
    response.headers.set("Retry-After", String(limit.retryAfterSeconds));
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const env = getEnv();
  const configuredEmail = env.ADMIN_EMAIL?.trim().toLowerCase();
  const passwordHash = env.ADMIN_PASSWORD_HASH;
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
  const passwordMatches = await passwordHasher.verify(parsed.data.password, passwordHash);
  if (!emailMatches || !passwordMatches) {
    return NextResponse.json(
      {
        error: new UnauthorizedError().code,
        message: "Credenciais inválidas.",
      },
      { status: 401 },
    );
  }

  await rateLimiter.reset(ADMIN_LOGIN_RATE_KEY);

  const token = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(configuredEmail)
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_SESSION_MAX_AGE_SECONDS}s`)
    .sign(new TextEncoder().encode(env.JWT_SECRET));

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
