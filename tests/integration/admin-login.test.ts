import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as loginHandler } from "@/app/api/admin/login/route";
import { POST as logout } from "@/app/api/admin/logout/route";
import { getContainer, type AppContainer } from "@/infrastructure/composition/container";
import { getEnv, type Env } from "@/infrastructure/config/env";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { ADMIN_PASSWORD_COST, ScryptHasher } from "@/infrastructure/security/scrypt-hasher";
import { FakeRateLimiter } from "../support/in-memory/fakes";
import { InMemoryAdminSessionRepository } from "../support/in-memory/repositories";

vi.mock("@/infrastructure/config/env", () => ({ getEnv: vi.fn() }));
vi.mock("@/infrastructure/composition/container", () => ({ getContainer: vi.fn() }));

const secret = "s".repeat(32);
const password = "a test-only admin password";
const adminEmail = "admin@example.com";
let passwordHash: string;
let adminAuth: JwtAdminAuthorization;

function login(email: string, candidate: string) {
  return loginHandler(new Request("https://studio.test/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ email, password: candidate }),
  }));
}

describe("login administrativo", () => {
  beforeAll(async () => {
    passwordHash = await new ScryptHasher(ADMIN_PASSWORD_COST).hash(password);
  });

  beforeEach(() => {
    adminAuth = new JwtAdminAuthorization(
      secret,
      new InMemoryAdminSessionRepository(),
    );
    vi.mocked(getEnv).mockReturnValue({
      NODE_ENV: "test",
      ADMIN_EMAIL: adminEmail,
      ADMIN_PASSWORD_HASH: passwordHash,
      JWT_SECRET: secret,
    } as Env);
    vi.mocked(getContainer).mockReturnValue({
      rateLimiter: new FakeRateLimiter(),
      adminAuth,
      adminPasswordHasher: new ScryptHasher(ADMIN_PASSWORD_COST),
      adminCredentials: {
        async get() { return { passwordHash: getEnv().ADMIN_PASSWORD_HASH ?? null, version: 0 }; },
      },
    } as unknown as AppContainer);
  });

  it("verifica a senha contra o hash e emite uma sessão válida", async () => {
    const response = await login(adminEmail, password);
    expect(response.status).toBe(200);
    const sessionCookie = response.cookies.get("mo_admin_session");
    expect(sessionCookie?.value).toBeTruthy();
    expect(sessionCookie?.path).toBe("/");
    expect(sessionCookie?.httpOnly).toBe(true);
    expect(sessionCookie?.sameSite).toBe("lax");
    expect(sessionCookie?.secure).toBe(false);
    expect(await adminAuth.isAuthorized(
      `Bearer ${sessionCookie?.value}`,
    )).toBe(true);
  });

  it("revoga a sessão no servidor antes de limpar o cookie no logout", async () => {
    const response = await login(adminEmail, password);
    const token = response.cookies.get("mo_admin_session")?.value;
    expect(token).toBeTruthy();
    expect(await adminAuth.isAuthorized(`Bearer ${token}`)).toBe(true);

    const revoked = await logout(new Request("https://studio.test/api/admin/logout", {
      method: "POST",
      headers: { cookie: `mo_admin_session=${token}` },
    }));
    expect(revoked.status).toBe(200);
    expect(revoked.cookies.get("mo_admin_session")?.maxAge).toBe(0);
    expect(await adminAuth.isAuthorized(`Bearer ${token}`)).toBe(false);
  });

  it("marca o cookie como Secure em produção (HTTPS)", async () => {
    vi.mocked(getEnv).mockReturnValue({
      ...getEnv(),
      NODE_ENV: "production",
    } as Env);

    const response = await login(adminEmail, password);
    expect(response.status).toBe(200);
    const sessionCookie = response.cookies.get("mo_admin_session");
    expect(sessionCookie?.path).toBe("/");
    expect(sessionCookie?.httpOnly).toBe(true);
    expect(sessionCookie?.sameSite).toBe("lax");
    expect(sessionCookie?.secure).toBe(true);
  });

  it("rejeita uma senha incorreta sem emitir sessão", async () => {
    const response = await login(adminEmail, "wrong password");
    expect(response.status).toBe(401);
    expect(response.cookies.get("mo_admin_session")).toBeUndefined();
  });

  it("bloqueia a sexta tentativa antes de verificar a senha", async () => {
    const limiter = new FakeRateLimiter(() => new Date(0));
    vi.mocked(getContainer).mockReturnValue({
      ...getContainer(),
      rateLimiter: limiter,
    });
    const verify = vi.spyOn(ScryptHasher.prototype, "verify").mockResolvedValue(false);

    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        expect((await login(`other-${attempt}@example.com`, "wrong password")).status).toBe(401);
      }
      expect(verify).toHaveBeenCalledTimes(5);
      verify.mockClear();

      const response = await login(adminEmail, password);
      expect(response.status).toBe(429);
      expect(response.headers.get("Retry-After")).toBe("300");
      expect(response.cookies.get("mo_admin_session")).toBeUndefined();
      expect(verify).not.toHaveBeenCalled();
    } finally {
      verify.mockRestore();
    }
  });

  it("bounds the login body before authenticating", async () => {
    const response = await login(adminEmail, "a".repeat(8 * 1024));
    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ error: "PAYLOAD_TOO_LARGE" });
  });

  it("mantém o login desativado se apenas a configuração legada estiver presente", async () => {
    vi.mocked(getEnv).mockReturnValue({
      ...getEnv(), ADMIN_PASSWORD_HASH: undefined, ADMIN_PASSWORD: password,
    } as Env);
    expect((await login(adminEmail, password)).status).toBe(503);
  });
});
