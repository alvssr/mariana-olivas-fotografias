import Redis from "ioredis";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { createContainer } from "@/infrastructure/composition/container";
import { parseEnv } from "@/infrastructure/config/env";

it("registra eventos de erro do PostgreSQL e Redis sem expor detalhes da conexão", () => {
  const poolOn = vi.spyOn(Pool.prototype, "on");
  const redisOn = vi.spyOn(Redis.prototype, "on");
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const env = parseEnv({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://localhost/studio",
    REDIS_URL: "redis://localhost:6379",
    JWT_SECRET: "test".repeat(8),
    R2_ACCOUNT_ID: "test-account",
    R2_ACCESS_KEY_ID: "test-access-key",
    R2_SECRET_ACCESS_KEY: "test-secret-key",
    R2_BUCKET: "test-bucket",
    ASAAS_API_KEY: "test-api-key",
    ASAAS_WEBHOOK_SECRET: "test-webhook-secret",
  });

  try {
    createContainer(env);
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
