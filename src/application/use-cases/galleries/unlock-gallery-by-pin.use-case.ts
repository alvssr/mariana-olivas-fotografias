import { GalleryStatus } from "@/domain/enums/gallery-status";
import { AccessDeniedError } from "@/domain/errors/domain-error";
import {
  unlockGalleryInputSchema,
  unlockGalleryOutputSchema,
  type UnlockGalleryOutput,
} from "@/application/dtos/galleries";
import {
  NotFoundError,
  RateLimitExceededError,
} from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";

const PIN_RATE_LIMIT = 5;
const PIN_GLOBAL_RATE_LIMIT = 50;
const PIN_RATE_WINDOW_SECONDS = 300;
const FALLBACK_CLIENT_KEY = "http";

export interface UnlockGalleryByPinDeps {
  galleries: GalleryRepository;
  hasher: HasherPort;
  rateLimiter: RateLimiterPort;
  logger: LoggerPort;
  now?: () => Date;
}

export class UnlockGalleryByPinUseCase {
  constructor(private readonly deps: UnlockGalleryByPinDeps) {}

  async execute(rawInput: unknown): Promise<UnlockGalleryOutput> {
    const input = unlockGalleryInputSchema.parse(rawInput);

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }
    const now = this.deps.now?.() ?? new Date();
    if (gallery.isExpired(now)) {
      const closedAt = gallery.expiresAt;
      if (!gallery.isPrivate || !closedAt ||
          !(await this.deps.galleries.listPhotos(gallery.id, { limit: 1, delivery: { closedAt, now } })).items.length) {
        gallery.assertNotExpired(now);
      }
    } else if (gallery.status !== GalleryStatus.READY && gallery.status !== GalleryStatus.DELIVERED) {
      throw new AccessDeniedError("Galeria indisponível.");
    }

    const clientRateKey = `gallery-pin:${input.galleryId}:${input.clientKey}`;
    if (!gallery.isPrivate || !gallery.pinHash) {
      throw new AccessDeniedError("Galeria não exige PIN.");
    }
    const grant = await this.deps.rateLimiter.verifiedPinGrant(clientRateKey, input.pin, gallery.pinHash);
    if (grant.valid) {
      return unlockGalleryOutputSchema.parse({
        galleryId: gallery.id, unlocked: true, remainingAttempts: PIN_RATE_LIMIT,
      });
    }

    const globalRateKey = `gallery-pin:${input.galleryId}:global`;
    const [limit, globalLimit] = await Promise.all([
      this.deps.rateLimiter.consume({
        key: clientRateKey,
        limit: PIN_RATE_LIMIT,
        windowSeconds: PIN_RATE_WINDOW_SECONDS,
      }),
      input.clientKey === FALLBACK_CLIENT_KEY
        ? Promise.resolve(null)
        : this.deps.rateLimiter.consume({
            key: globalRateKey,
            limit: PIN_GLOBAL_RATE_LIMIT,
            windowSeconds: PIN_RATE_WINDOW_SECONDS,
          }),
    ]);

    if (!limit.allowed || (globalLimit !== null && !globalLimit.allowed)) {
      const retryAfterSeconds = Math.max(
        limit.allowed ? 0 : limit.retryAfterSeconds,
        globalLimit && !globalLimit.allowed ? globalLimit.retryAfterSeconds : 0,
      );
      this.deps.logger.warn(
        "gallery.pin.rate_limited",
        sanitizeLogContext({
          galleryId: input.galleryId,
          retryAfterSeconds,
        }),
      );
      throw new RateLimitExceededError(retryAfterSeconds);
    }

    const valid = await this.deps.hasher.verify(input.pin, gallery.pinHash);
    if (!valid) {
      this.deps.logger.warn(
        "gallery.pin.invalid",
        sanitizeLogContext({ galleryId: input.galleryId }),
      );
      gallery.assertNotExpired(now);
      throw new AccessDeniedError("PIN inválido.");
    }

    await this.deps.rateLimiter.reset(clientRateKey);
    await grant.grant();

    return unlockGalleryOutputSchema.parse({
      galleryId: gallery.id,
      unlocked: true,
      remainingAttempts: limit.remaining,
    });
  }
}
