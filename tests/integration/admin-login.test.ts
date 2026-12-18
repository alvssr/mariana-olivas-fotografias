import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/login/route";
import { getEnv, type Env } from "@/infrastructure/config/env";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { ADMIN_PASSWORD_COST, ScryptHasher } from "@/infrastructure/security/scrypt-hasher";

vi.mock("@/infrastructure/config/env", () => ({ getEnv: vi.fn() }));

const secret = "s".repeat(32);
const password = "a test-only admin password";
const adminEmail = "admin@example.com";
let passwordHash: string;

function login(email: string, candidate: string) {
  return POST(new Request("https://studio.test/api/admin/login", {
    method: "POST",
    body: JSON.stringify({ email, password: candidate }),
  }));
}

describe("login administrativo", () => {
  beforeAll(async () => {
    passwordHash = await new ScryptHasher(ADMIN_PASSWORD_COST).hash(password);
  });

  beforeEach(() => {
    vi.mocked(getEnv).mockReturnValue({
      NODE_ENV: "test",
      ADMIN_EMAIL: adminEmail,
      ADMIN_PASSWORD_HASH: passwordHash,
      JWT_SECRET: secret,
    } as Env);
  });

  it("verifica a senha contra o hash e emite uma sessão válida", async () => {
    const response = await login(adminEmail, password);
    expect(response.status).toBe(200);
    const token = response.cookies.get("mo_admin_session")?.value;
    expect(token).toBeTruthy();
    expect(await new JwtAdminAuthorization(secret).isAuthorized(`Bearer ${token}`)).toBe(true);
  });

  it("rejeita uma senha incorreta sem emitir sessão", async () => {
    const response = await login(adminEmail, "wrong password");
    expect(response.status).toBe(401);
    expect(response.cookies.get("mo_admin_session")).toBeUndefined();
  });

  it("mantém o login desativado se apenas a configuração legada estiver presente", async () => {
    vi.mocked(getEnv).mockReturnValue({
      ...getEnv(), ADMIN_PASSWORD_HASH: undefined, ADMIN_PASSWORD: password,
    } as Env);
    expect((await login(adminEmail, password)).status).toBe(503);
  });
});
