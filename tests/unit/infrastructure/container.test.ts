import Redis from "ioredis";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { createContainer } from "@/infrastructure/composition/container";
import { parseEnv } from "@/infrastructure/config/env";

const env = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://localhost/studio",
  JWT_SECRET: "test".repeat(8),
  R2_ACCOUNT_ID: "test-account",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
  R2_BUCKET: "test-bucket",
  ASAAS_API_KEY: "test-api-key",
  ASAAS_WEBHOOK_SECRET: "test-webhook-secret-0123456789abcdef",
} satisfies NodeJS.ProcessEnv;

it("assina uploads sem REDIS_URL e exige Redis para limitar tentativas", async () => {
  const container = createContainer(parseEnv(env));
  const upload = await container.storage.createUploadUrl({
    key: "site/uploads/hero.jpg",
    contentType: "image/jpeg",
  });
  const url = new URL(upload.url);
  expect(url.pathname).toBe("/test-bucket/site/uploads/hero.jpg");
  expect(url.searchParams.has("X-Amz-Signature")).toBe(true);
  expect(() => container.rateLimiter).toThrow(/REDIS_URL/);
});

it("registra eventos de erro do PostgreSQL e Redis sem expor detalhes da conexão", () => {
  const poolOn = vi.spyOn(Pool.prototype, "on");
  const redisOn = vi.spyOn(Redis.prototype, "on");
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const container = createContainer(parseEnv({ ...env, REDIS_URL: "redis://localhost:6379" }));

  try {
    expect(redisOn).not.toHaveBeenCalled();
    const rateLimiter = container.rateLimiter;
    expect(container.rateLimiter).toBe(rateLimiter);
    const pool = poolOn.mock.contexts[poolOn.mock.calls.findIndex(([event]) => event === "error")];
    const redis = redisOn.mock.contexts[redisOn.mock.calls.findIndex(([event]) => event === "error")];
    expect(pool).toBeInstanceOf(Pool);
    expect(redis).toBeInstanceOf(Redis);
    expect(() => (pool as Pool).emit("error", new Error("postgres://user:password@localhost"))).not.toThrow();
    expect(() => (redis as Redis).emit("error", new TypeError("redis://:secret@localhost"))).not.toThrow();
    expect(log.mock.calls.map(([entry]) => JSON.parse(entry))).toEqual([
      expect.objectContaining({ message: "postgres.pool.error", context: { errorName: "Error" } }),
      expect.objectContaining({ message: "redis.connection.error", context: { errorName: "TypeError" } }),
    ]);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/localhost|password|secret/);
  } finally {
    poolOn.mockRestore();
    redisOn.mockRestore();
    log.mockRestore();
  }
});
