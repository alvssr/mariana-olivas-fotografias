export interface RateLimitRequest {
  key: string;
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  retryAfterSeconds: number;
}

/**
 * Limitador atômico (Redis) para mitigar força bruta no PIN e abuso de
 * endpoints (OWASP ASVS; Saltzer & Schroeder — fail-safe defaults).
 */
export interface RateLimiterPort {
  consume(request: RateLimitRequest): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
  verifiedPinGrant(scope: string, pin: string, pinHash: string): Promise<{
    valid: boolean;
    grant(): Promise<void>;
  }>;
}
