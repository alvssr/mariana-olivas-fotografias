import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/admin/login/route";
import { PATCH as changePassword } from "@/app/api/admin/profile/password/route";
import { getContainer } from "@/infrastructure/composition/container";
import { getEnv, type Env } from "@/infrastructure/config/env";
import { DrizzleAdminCredentialsRepository } from "@/infrastructure/db/repositories/admin-credentials.repository";
import { DrizzleAdminSessionRepository } from "@/infrastructure/db/repositories/admin-session.repository";
import * as schema from "@/infrastructure/db/schema";
import { JwtAdminAuthorization } from "@/infrastructure/security/jwt-admin-authorization";
import { ADMIN_PASSWORD_COST, ScryptHasher } from "@/infrastructure/security/scrypt-hasher";
import { createHarness } from "../support/in-memory";

vi.mock("@/infrastructure/config/env", () => ({ getEnv: vi.fn() }));
vi.mock("@/infrastructure/composition/container", () => ({ getContainer: vi.fn() }));

const connectionString = process.env.TEST_DATABASE_URL;

describe.runIf(Boolean(connectionString))("troca de senha administrativa em PostgreSQL", () => {
  const password = "original password for tests";
  const newPassword = "T3ste!ab";
  const email = "admin@example.com";
  let client: Client;
  let auth: JwtAdminAuthorization;
  let credentials: DrizzleAdminCredentialsRepository;

  beforeAll(async () => {
    client = new Client({ connectionString });
    await client.connect();
    const namespace = `admin_profile_${randomUUID().replaceAll("-", "")}`;
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA ${namespace}`);
    await client.query(`SET LOCAL search_path TO ${namespace}`);
    for (const name of ["0000_init.sql", "0016_order_dispute_and_admin_sessions.sql", "0022_admin_password_rotation.sql"]) {
      const migration = await readFile(new URL(`../../drizzle/${name}`, import.meta.url), "utf8");
      await client.query(migration.replace(/^(?:BEGIN|COMMIT);[ \t]*\r?$/gm, ""));
    }
    const db = drizzle(client, { schema });
    const hasher = new ScryptHasher(ADMIN_PASSWORD_COST);
    credentials = new DrizzleAdminCredentialsRepository(db, await hasher.hash(password));
    auth = new JwtAdminAuthorization(randomUUID(), new DrizzleAdminSessionRepository(db));
    const harness = createHarness();
    vi.mocked(getEnv).mockReturnValue({ ADMIN_EMAIL: email, NODE_ENV: "test" } as Env);
    vi.mocked(getContainer).mockReturnValue({
      ...harness, ...harness.repositories,
      adminCredentials: credentials, adminAuth: auth, adminPasswordHasher: hasher,
      webhookVerifier: { verify: vi.fn() },
      webhookMapper: { normalize: vi.fn() },
    });
  });

  afterAll(async () => {
    await client?.end();
  });

  it("exige sessão e senha atual, invalida credenciais antigas e aceita a nova senha", async () => {
    const signIn = (candidate: string) => login(new Request("https://studio.test/api/admin/login", {
      method: "POST", body: JSON.stringify({ email, password: candidate }),
    }));
    const rotate = (currentPassword: string, token?: string) => changePassword(new Request(
      "https://studio.test/api/admin/profile/password", {
        method: "PATCH", headers: token ? { authorization: `Bearer ${token}` } : undefined,
        body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword: newPassword }),
      },
    ));
    await client.query("DELETE FROM admin_credentials WHERE id = 'studio'");
    const session = await signIn(password);
    expect(session.status).toBe(200);
    const token = session.cookies.get("mo_admin_session")!.value;
    expect(await auth.isAuthorized(`Bearer ${token}`)).toBe(true);
    const before = await credentials.get();
    const other = await auth.issueSession(email, 300, before.version);
    expect((await rotate(password)).status).toBe(401);
    expect((await rotate("wrong", token)).status).toBe(403);
    expect(await auth.isAuthorized(`Bearer ${other.token}`)).toBe(true);

    const response = await rotate(password, token);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true });
    expect(await auth.isAuthorized(`Bearer ${token}`)).toBe(false);
    expect(await auth.isAuthorized(`Bearer ${other.token}`)).toBe(false);
    const stale = await auth.issueSession(email, 300, before.version);
    expect(await auth.isAuthorized(`Bearer ${stale.token}`)).toBe(false);
    expect(await credentials.rotatePassword(before.version, "stale")).toBe(false);
    expect((await signIn(password)).status).toBe(401);
    const freshSession = await signIn(newPassword);
    expect(freshSession.status).toBe(200);
    expect(await auth.isAuthorized(`Bearer ${freshSession.cookies.get("mo_admin_session")?.value}`)).toBe(true);
  }, 20_000);
});
