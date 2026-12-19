import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { AccessDeniedError } from "@/domain/errors/domain-error";
import {
  getGalleryDetailsInputSchema,
  getGalleryDetailsOutputSchema,
  type GetGalleryDetailsOutput,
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
import type { StoragePort } from "@/application/ports/storage.port";

const PIN_RATE_LIMIT = 5;
const PIN_RATE_WINDOW_SECONDS = 300;
const PREVIEW_TTL_SECONDS = 300;
const VISIBLE_STATUSES: readonly GalleryStatus[] = [
  GalleryStatus.READY,
  GalleryStatus.DELIVERED,
];

export interface GetGalleryDetailsDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
  hasher: HasherPort;
  rateLimiter: RateLimiterPort;
  logger: LoggerPort;
  now?: () => Date;
}

/**
 * Entrega metadados e prévias assinadas de uma galeria. Galerias privadas
 * exigem PIN válido; tentativas incorretas compartilham o mesmo limite do
 * desbloqueio para evitar força bruta (OWASP ASVS 2.2).
 */
export class GetGalleryDetailsUseCase {
  constructor(private readonly deps: GetGalleryDetailsDeps) {}

  async execute(rawInput: unknown): Promise<GetGalleryDetailsOutput> {
    const input = getGalleryDetailsInputSchema.parse(rawInput);

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }
    gallery.assertNotExpired(this.deps.now?.());
    if (!VISIBLE_STATUSES.includes(gallery.status)) {
      throw new AccessDeniedError("Galeria indisponível.");
    }

    if (gallery.isPrivate) {
      const rateKey = `gallery-pin:${gallery.id}:http`;
      const limit = await this.deps.rateLimiter.consume({
        key: rateKey,
        limit: PIN_RATE_LIMIT,
        windowSeconds: PIN_RATE_WINDOW_SECONDS,
      });
      if (!limit.allowed) {
        throw new RateLimitExceededError(limit.retryAfterSeconds);
      }
      const valid = input.pin && gallery.pinHash &&
        await this.deps.hasher.verify(input.pin, gallery.pinHash);
      if (!valid) {
        this.deps.logger.warn(
          "gallery.details.pin_invalid",
          sanitizeLogContext({ galleryId: gallery.id }),
        );
        throw new AccessDeniedError("PIN inválido.");
      }
      await this.deps.rateLimiter.reset(rateKey);
    }

    const page = await this.deps.galleries.listPhotos(gallery.id, {
      cursor: input.cursor ?? null,
      limit: input.limit,
    });

    const items = await Promise.all(
      page.items.map(async (photo) => {
        const paid = gallery.isPrivate && photo.paid;
        const includedInPackage = gallery.isPrivate && photo.includedInPackage;
        let previewKey = photo.previewKey;
        if (photo.mediaType === GalleryMediaType.VIDEO) {
          // Video originals require a private-gallery entitlement (ADR-0006).
          previewKey = paid || includedInPackage ? photo.originalKey : null;
        }
        const signed = previewKey
          ? await this.deps.storage.createDownloadUrl({
              key: previewKey,
              expiresInSeconds: PREVIEW_TTL_SECONDS,
            })
          : null;
        return {
          photoId: photo.id,
          mediaType: photo.mediaType,
          fileName: photo.fileName,
          width: photo.width,
          height: photo.height,
          displayOrder: photo.displayOrder,
          previewUrl: signed?.url ?? null,
          previewExpiresAt: signed ? signed.expiresAt.toISOString() : null,
          selected: gallery.isPrivate && photo.selected,
          paid,
          includedInPackage,
          reserved: gallery.isPrivate && !photo.paid && photo.orderId !== null,
        };
      }),
    );

    return getGalleryDetailsOutputSchema.parse({
      galleryId: gallery.id,
      title: gallery.title,
      type: gallery.type,
      status: gallery.status,
      isPrivate: gallery.isPrivate,
      includedPhotos: gallery.includedPhotos,
      remainingIncludedPhotos: gallery.isPrivate
        ? Math.max(0, gallery.includedPhotos - await this.deps.galleries.countIncludedPhotos(gallery.id))
        : 0,
      includedVideos: gallery.includedVideos,
      remainingIncludedVideos: gallery.isPrivate
        ? Math.max(0, gallery.includedVideos - await this.deps.galleries.countIncludedVideos(gallery.id))
        : 0,
      photoPriceCents: gallery.photoPrice.toCents(),
      videoPriceCents: gallery.videoPrice.toCents(),
      extraPhotoUnitPriceCents: gallery.photoPrice.toCents(),
      items,
      nextCursor: page.nextCursor,
    });
  }
}
