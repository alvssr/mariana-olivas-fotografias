import type Redis from "ioredis";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RedisRateLimiter } from "@/infrastructure/security/redis-rate-limiter";

const request = { key: "gallery-pin:gallery-1:http", limit: 2, windowSeconds: 2 };

function setup() {
  const evaluate = vi.fn<(script: string, keys: number, key: string, windowMs: string) => Promise<[number, number]>>();
  const del = vi.fn<(key: string) => Promise<number>>();
  const limiter = new RedisRateLimiter({ eval: evaluate, del } as unknown as Redis);
  return { evaluate, del, limiter };
}

afterEach(() => vi.restoreAllMocks());

describe("RedisRateLimiter", () => {
  it("envia um script atômico que incrementa a chave e define a expiração no primeiro acesso", async () => {
    const { evaluate, limiter } = setup();
    evaluate.mockResolvedValueOnce([1, 2_000]);
    await limiter.consume(request);

    expect(evaluate).toHaveBeenCalledExactlyOnceWith(expect.any(String), 1, request.key, "2000");
    const script = evaluate.mock.calls[0]![0];
    expect(script).toContain('redis.call("INCR", KEYS[1])');
    expect(script).toMatch(/if current == 1 then\s+redis\.call\("PEXPIRE", KEYS\[1\], ARGV\[1\]\)/);
    expect(script).toContain('redis.call("PTTL", KEYS[1])');
  });

  it("bloqueia após atingir a cota, arredonda Retry-After e reabre a janela expirada", async () => {
    const { evaluate, limiter } = setup();
    const now = vi.spyOn(Date, "now").mockReturnValue(10_000);
    evaluate
      .mockResolvedValueOnce([1, 2_000])
      .mockResolvedValueOnce([2, 1_900])
      .mockResolvedValueOnce([3, 1_001])
      .mockResolvedValueOnce([1, 2_000]);

    expect(await limiter.consume(request)).toEqual({
      allowed: true, remaining: 1, resetAt: new Date(12_000), retryAfterSeconds: 2,
    });
    now.mockReturnValue(10_100);
    expect(await limiter.consume(request)).toMatchObject({
      allowed: true, remaining: 0, resetAt: new Date(12_000),
    });
    now.mockReturnValue(10_999);
    expect(await limiter.consume(request)).toEqual({
      allowed: false, remaining: 0, resetAt: new Date(12_000), retryAfterSeconds: 2,
    });

    now.mockReturnValue(12_000);
    expect(await limiter.consume(request)).toEqual({
      allowed: true, remaining: 1, resetAt: new Date(14_000), retryAfterSeconds: 2,
    });
  });

  it("remove somente a chave solicitada no reset", async () => {
    const { evaluate, del, limiter } = setup();
    del.mockResolvedValueOnce(1);
    await expect(limiter.reset(request.key)).resolves.toBeUndefined();
    expect(del).toHaveBeenCalledExactlyOnceWith(request.key);
    expect(evaluate).not.toHaveBeenCalled();
  });

  it("propaga a falha de Redis sem devolver uma decisão de acesso ou confirmar o reset", async () => {
    const { evaluate, del, limiter } = setup();
    const unavailable = new Error("Redis indisponível");
    evaluate.mockRejectedValueOnce(unavailable);
    del.mockRejectedValueOnce(unavailable);
    await expect(limiter.consume(request)).rejects.toBe(unavailable);
    await expect(limiter.reset(request.key)).rejects.toBe(unavailable);
    expect(evaluate).toHaveBeenCalledTimes(1);
  });
});
