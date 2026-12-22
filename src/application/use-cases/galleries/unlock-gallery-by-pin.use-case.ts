import { GalleryStatus } from "@/domain/enums/gallery-status";
import { normalizeEventName } from "./search-albums";
import { AccessDeniedError } from "@/domain/errors/domain-error";
import {
  unlockGalleryByEventInputSchema,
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
const PIN_RATE_WINDOW_SECONDS = 300;

export interface UnlockGalleryByPinDeps {
  galleries: GalleryRepository;
  hasher: HasherPort;
  rateLimiter: RateLimiterPort;
  logger: LoggerPort;
  now?: () => Date;
}

export class UnlockGalleryByPinUseCase {
  constructor(private readonly deps: UnlockGalleryByPinDeps) {}

  async executeByEventName(rawInput: unknown): Promise<UnlockGalleryOutput> {
    const { eventName, pin } = unlockGalleryByEventInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const search = normalizeEventName(eventName);
    const galleries = (await this.deps.galleries.listAll()).filter(
      (gallery) =>
        gallery.isPrivate &&
        (gallery.status === GalleryStatus.READY || gallery.status === GalleryStatus.DELIVERED) &&
        !gallery.isExpired(now) &&
        (gallery.id === eventName || normalizeEventName(gallery.title) === search),
    );

    const matches: UnlockGalleryOutput[] = [];
    for (const gallery of galleries) {
      try {
        matches.push(await this.execute({ galleryId: gallery.id, pin, clientKey: "http" }));
      } catch (error) {
        if (!(error instanceof AccessDeniedError || error instanceof NotFoundError ||
            error instanceof RateLimitExceededError)) throw error;
      }
    }

    if (matches.length === 1) return matches[0]!;
    throw new AccessDeniedError("Não foi possível abrir o álbum. Confira o nome ou código do evento e o PIN.");
  }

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
    }

    const rateKey = `gallery-pin:${input.galleryId}:${input.clientKey}`;
    const limit = await this.deps.rateLimiter.consume({
      key: rateKey,
      limit: PIN_RATE_LIMIT,
      windowSeconds: PIN_RATE_WINDOW_SECONDS,
    });

    if (!limit.allowed) {
      this.deps.logger.warn(
        "gallery.pin.rate_limited",
        sanitizeLogContext({
          galleryId: input.galleryId,
          retryAfterSeconds: limit.retryAfterSeconds,
        }),
      );
      throw new RateLimitExceededError(limit.retryAfterSeconds);
    }

    if (!gallery.isPrivate || !gallery.pinHash) {
      throw new AccessDeniedError("Galeria não exige PIN.");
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

    await this.deps.rateLimiter.reset(rateKey);

    return unlockGalleryOutputSchema.parse({
      galleryId: gallery.id,
      unlocked: true,
      remainingAttempts: limit.remaining,
    });
  }
}
