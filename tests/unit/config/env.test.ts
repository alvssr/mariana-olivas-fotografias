import { describe, expect, it } from "vitest";
import { parseEnv } from "@/infrastructure/config/env";

const validEnv = {
  NODE_ENV: "test",
  APP_URL: "http://localhost:3000",
  PORT: "3000",
  DATABASE_URL: "postgresql://user:password@localhost:5432/db",
  JWT_SECRET: "a".repeat(32),
  REDIS_URL: "redis://localhost:6379",
  R2_ACCOUNT_ID: "account",
  R2_ACCESS_KEY_ID: "access",
  R2_SECRET_ACCESS_KEY: "secret",
  R2_BUCKET: "bucket",
  ASAAS_API_KEY: "asaas-key",
  ASAAS_WEBHOOK_SECRET: "webhook-secret",
} satisfies NodeJS.ProcessEnv;

describe("parseEnv", () => {
  it("valida e tipa um ambiente completo", () => {
    const env = parseEnv(validEnv);
    expect(env.NODE_ENV).toBe("test");
    expect(env.PORT).toBe(3000);
    expect(env.APP_URL).toBe("http://localhost:3000");
  });

  it("rejeita JWT_SECRET curto", () => {
    expect(() => parseEnv({ ...validEnv, JWT_SECRET: "curto" })).toThrow(
      /JWT_SECRET/,
    );
  });

  it("rejeita senha em texto claro no campo de hash", () => {
    expect(() => parseEnv({ ...validEnv, ADMIN_PASSWORD_HASH: "plain password" }))
      .toThrow(/ADMIN_PASSWORD_HASH/);
  });

  it("rejeita APP_URL inválida", () => {
    expect(() => parseEnv({ ...validEnv, APP_URL: "nao-e-url" })).toThrow(
      /APP_URL/,
    );
  });
});
