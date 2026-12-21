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
  ASAAS_WEBHOOK_SECRET: "webhook-secret-0123456789abcdefg",
} satisfies NodeJS.ProcessEnv;

describe("parseEnv", () => {
  it("valida e tipa um ambiente completo", () => {
    const env = parseEnv(validEnv);
    expect(env.NODE_ENV).toBe("test");
    expect(env.PORT).toBe(3000);
    expect(env.APP_URL).toBe("http://localhost:3000");
  });

  it("aceita endpoint customizado e rediss sem exigir conta R2", () => {
    const env = parseEnv({
      ...validEnv,
      R2_ACCOUNT_ID: undefined,
      REDIS_URL: "rediss://redis.example.test:6379",
      S3_ENDPOINT: "https://project.storage.supabase.co/storage/v1/s3",
      S3_REGION: "us-east-1",
      S3_FORCE_PATH_STYLE: "true",
    });
    expect(env).toMatchObject({
      S3_ENDPOINT: "https://project.storage.supabase.co/storage/v1/s3",
      S3_REGION: "us-east-1",
      S3_FORCE_PATH_STYLE: true,
    });
    expect(env.R2_ACCOUNT_ID).toBeUndefined();
    expect(parseEnv({ ...validEnv, S3_FORCE_PATH_STYLE: "false" }).S3_FORCE_PATH_STYLE).toBe(false);
  });

  it("exige conta R2 quando não há endpoint e rejeita opções inválidas", () => {
    expect(() => parseEnv({ ...validEnv, R2_ACCOUNT_ID: undefined })).toThrow(/R2_ACCOUNT_ID/);
    expect(() => parseEnv({ ...validEnv, S3_ENDPOINT: "ftp://storage.example.test" })).toThrow(/S3_ENDPOINT/);
    expect(() => parseEnv({ ...validEnv, S3_FORCE_PATH_STYLE: "yes" })).toThrow(/S3_FORCE_PATH_STYLE/);
  });

  it("rejeita JWT_SECRET curto", () => {
    expect(() => parseEnv({ ...validEnv, JWT_SECRET: "curto" })).toThrow(
      /JWT_SECRET/,
    );
  });

  it("valida tamanho e ausência de espaços no segredo de webhook", () => {
    expect(() => parseEnv({ ...validEnv, ASAAS_WEBHOOK_SECRET: "curto" }))
      .toThrow(/ASAAS_WEBHOOK_SECRET/);
    expect(() => parseEnv({ ...validEnv, ASAAS_WEBHOOK_SECRET: "a".repeat(256) }))
      .toThrow(/ASAAS_WEBHOOK_SECRET/);
    expect(() => parseEnv({ ...validEnv, ASAAS_WEBHOOK_SECRET: `${"a".repeat(31)} b` }))
      .toThrow(/ASAAS_WEBHOOK_SECRET/);
    expect(parseEnv({ ...validEnv, ASAAS_WEBHOOK_SECRET: "b".repeat(255) })
      .ASAAS_WEBHOOK_SECRET).toHaveLength(255);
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

  it("normaliza ASAAS_BASE_URL (espaços, barra final, vazio) e rejeita URL desconhecida", () => {
    expect(parseEnv({ ...validEnv, ASAAS_BASE_URL: " https://api.asaas.com/v3/ " }).ASAAS_BASE_URL)
      .toBe("https://api.asaas.com/v3");
    expect(parseEnv({ ...validEnv, ASAAS_BASE_URL: "" }).ASAAS_BASE_URL)
      .toBe("https://api-sandbox.asaas.com/v3");
    expect(() => parseEnv({ ...validEnv, ASAAS_BASE_URL: "https://api.asaas.com/v2" }))
      .toThrow(/ASAAS_BASE_URL/);
  });
});
