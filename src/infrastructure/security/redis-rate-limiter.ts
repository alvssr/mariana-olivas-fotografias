import { createHmac } from "node:crypto";
import type Redis from "ioredis";
import type {
  RateLimitRequest,
  RateLimiterPort,
  RateLimitResult,
} from "@/application/ports/rate-limiter.port";

/**
 * INCR + PEXPIRE atômicos em um único script Lua. Evita a janela de corrida
 * entre incremento e definição de TTL que permitiria bypass do limite
 * (Saltzer & Schroeder — fail-safe defaults; OWASP ASVS).
 */
const CONSUME_SCRIPT = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
return { current, ttl }
`;

export class RedisRateLimiter implements RateLimiterPort {
  constructor(private readonly client: Redis, private readonly secret: string) {}

  async consume(request: RateLimitRequest): Promise<RateLimitResult> {
    const windowMs = Math.max(1, Math.ceil(request.windowSeconds * 1000));
    const raw = (await this.client.eval(
      CONSUME_SCRIPT,
      1,
      request.key,
      String(windowMs),
    )) as [number, number];

    const count = Number(raw[0]);
    const ttlMs = Math.max(0, Number(raw[1]));
    const now = Date.now();
    return {
      allowed: count <= request.limit,
      remaining: Math.max(0, request.limit - count),
      resetAt: new Date(now + ttlMs),
      retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
    };
  }

  async reset(key: string): Promise<void> {
    await this.client.del(key);
  }

  async verifiedPinGrant(scope: string, pin: string, pinHash: string) {
    // A shared secret keeps the same proof stable across workers without putting PINs in Redis.
    const digest = createHmac("sha256", this.secret)
      .update(JSON.stringify(["verified-pin-grant", scope, pinHash, pin]))
      .digest("hex");
    const key = `verified-pin-grant:${digest}`;
    return {
      valid: (await this.client.exists(key)) === 1,
      grant: async () => { await this.client.set(key, "1", "EX", 300, "NX"); },
    };
  }
}
