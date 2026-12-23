import type { LoggerPort, LogContext, LogLevel } from "@/application/ports/logger.port";
import { PaymentAmountMismatchError } from "@/application/errors/application-error";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { HasherPort } from "@/application/ports/hasher.port";
import type {
  RateLimitRequest,
  RateLimiterPort,
  RateLimitResult,
} from "@/application/ports/rate-limiter.port";
import type {
  ChargeResult,
  CreateChargeInput,
  PaymentGatewayPort,
  RefundInput,
} from "@/application/ports/payment-gateway.port";
import type {
  PresignedDownloadInput,
  PresignedUploadInput,
  PresignedUrlResult,
  StoragePort,
} from "@/application/ports/storage.port";
import type {
  WatermarkInput,
  WatermarkPort,
  WatermarkResult,
} from "@/application/ports/watermark.port";

export class FakeHasher implements HasherPort {
  async hash(plain: string): Promise<string> {
    return `argon2id$${plain}`;
  }

  async verify(plain: string, hash: string): Promise<boolean> {
    return hash === `argon2id$${plain}`;
  }
}

interface RateWindow {
  count: number;
  resetAt: Date;
}

export class FakeRateLimiter implements RateLimiterPort {
  private windows = new Map<string, RateWindow>();
  private grants = new Map<string, number>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  async consume(request: RateLimitRequest): Promise<RateLimitResult> {
    const now = this.now();
    const current = this.windows.get(request.key);
    if (!current || current.resetAt.getTime() <= now.getTime()) {
      const resetAt = new Date(now.getTime() + request.windowSeconds * 1000);
      this.windows.set(request.key, { count: 1, resetAt });
      return {
        allowed: true,
        remaining: request.limit - 1,
        resetAt,
        retryAfterSeconds: request.windowSeconds,
      };
    }

    if (current.count >= request.limit) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: current.resetAt,
        retryAfterSeconds: Math.ceil(
          (current.resetAt.getTime() - now.getTime()) / 1000,
        ),
      };
    }

    current.count += 1;
    return {
      allowed: true,
      remaining: request.limit - current.count,
      resetAt: current.resetAt,
      retryAfterSeconds: Math.ceil(
        (current.resetAt.getTime() - now.getTime()) / 1000,
      ),
    };
  }

  async reset(key: string): Promise<void> {
    this.windows.delete(key);
  }

  async verifiedPinGrant(scope: string, pin: string, pinHash: string) {
    const key = JSON.stringify([scope, pinHash, pin]);
    const valid = () => (this.grants.get(key) ?? -Infinity) > this.now().getTime();
    return {
      valid: valid(),
      grant: async () => {
        if (!valid()) this.grants.set(key, this.now().getTime() + 300_000);
      },
    };
  }
}

export interface LogEntry {
  level: LogLevel;
  message: string;
  context?: LogContext;
}

export class FakeLogger implements LoggerPort {
  readonly entries: LogEntry[] = [];

  debug(message: string, context?: LogContext): void {
    this.entries.push({
      level: "debug",
      message,
      context: sanitizeLogContext(context),
    });
  }

  info(message: string, context?: LogContext): void {
    this.entries.push({
      level: "info",
      message,
      context: sanitizeLogContext(context),
    });
  }

  warn(message: string, context?: LogContext): void {
    this.entries.push({
      level: "warn",
      message,
      context: sanitizeLogContext(context),
    });
  }

  error(message: string, context?: LogContext): void {
    this.entries.push({
      level: "error",
      message,
      context: sanitizeLogContext(context),
    });
  }

  has(level: LogLevel, message: string): boolean {
    return this.entries.some(
      (entry) => entry.level === level && entry.message === message,
    );
  }
}

export class FakePaymentGateway implements PaymentGatewayPort {
  readonly charges: CreateChargeInput[] = [];
  readonly refunds: RefundInput[] = [];
  readonly cancellations: string[] = [];
  private counter = 0;
  private readonly created = new Map<string, { charge: ChargeResult; amountCents: number }>();

  async createCharge(input: CreateChargeInput): Promise<ChargeResult> {
    this.charges.push(input);
    this.counter += 1;
    const result: ChargeResult = {
      externalId: `pay_${input.orderId}_${this.counter}`,
      status: "PENDING",
      checkoutUrl: `https://checkout.test/${input.orderId}`,
      rawStatus: "PENDING",
    };
    this.created.set(input.orderId, { charge: result, amountCents: input.amountCents });
    return result;
  }

  async findCharge(reference: { orderId: string; amountCents: number }): Promise<ChargeResult | null> {
    const payment = this.created.get(reference.orderId);
    if (payment && payment.amountCents !== reference.amountCents) throw new PaymentAmountMismatchError();
    return payment?.charge ?? null;
  }

  async cancelCharge(externalId: string): Promise<void> {
    this.cancellations.push(externalId);
  }

  async refund(input: RefundInput): Promise<void> {
    this.refunds.push(input);
  }
}

export class FakeStorage implements StoragePort {
  readonly downloads: PresignedDownloadInput[] = [];
  readonly uploads: PresignedUploadInput[] = [];
  readonly deleted: string[] = [];

  async createUploadUrl(
    input: PresignedUploadInput,
  ): Promise<PresignedUrlResult> {
    this.uploads.push(input);
    return this.sign(input.key, input.expiresInSeconds ?? 300);
  }

  async createDownloadUrl(
    input: PresignedDownloadInput,
  ): Promise<PresignedUrlResult> {
    this.downloads.push(input);
    return this.sign(input.key, input.expiresInSeconds ?? 120);
  }

  async getObjectSize(_key: string, signal: AbortSignal): Promise<number | undefined> {
    signal.throwIfAborted();
    return undefined;
  }

  async deleteObject(key: string): Promise<void> {
    this.deleted.push(key);
  }

  private sign(key: string, expiresInSeconds: number): PresignedUrlResult {
    return {
      key,
      url: `https://r2.test/${key}?sig=test&ttl=${expiresInSeconds}`,
      expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
    };
  }
}

export class FakeWatermark implements WatermarkPort {
  readonly calls: WatermarkInput[] = [];

  async applyWatermark(input: WatermarkInput): Promise<WatermarkResult> {
    this.calls.push(input);
    return { outputKey: input.outputKey, width: 1200, height: 800 };
  }
}
