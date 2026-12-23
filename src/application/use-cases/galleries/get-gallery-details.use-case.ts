import { GalleryStatus } from "@/domain/enums/gallery-status";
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
const PIN_GLOBAL_RATE_LIMIT = 50;
const PIN_RATE_WINDOW_SECONDS = 300;
const FALLBACK_CLIENT_KEY = "http";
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

  async execute(rawInput: unknown, clientKey = FALLBACK_CLIENT_KEY): Promise<GetGalleryDetailsOutput> {
    const input = getGalleryDetailsInputSchema.parse(rawInput);

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }
    const now = this.deps.now?.() ?? new Date();
    const closedAt = gallery.expiresAt;
    const delivery = gallery.isPrivate && gallery.isExpired(now) && closedAt ? { closedAt, now } : undefined;
    if (!delivery) gallery.assertNotExpired(now);
    if (!delivery && !VISIBLE_STATUSES.includes(gallery.status)) {
      throw new AccessDeniedError("Galeria indisponível.");
    }
    const pageOptions = { cursor: input.cursor ?? null, limit: input.limit, delivery };
    const deliveryPage = delivery ? await this.deps.galleries.listPhotos(gallery.id, pageOptions) : null;
    if (deliveryPage && !input.cursor && !deliveryPage.items.length) gallery.assertNotExpired(now);

    if (gallery.isPrivate) {
      const clientRateKey = `gallery-pin:${gallery.id}:${clientKey}`;
      const globalRateKey = `gallery-pin:${gallery.id}:global`;
      const [limit, globalLimit] = await Promise.all([
        this.deps.rateLimiter.consume({
          key: clientRateKey,
          limit: PIN_RATE_LIMIT,
          windowSeconds: PIN_RATE_WINDOW_SECONDS,
        }),
        clientKey === FALLBACK_CLIENT_KEY
          ? Promise.resolve(null)
          : this.deps.rateLimiter.consume({
              key: globalRateKey,
              limit: PIN_GLOBAL_RATE_LIMIT,
              windowSeconds: PIN_RATE_WINDOW_SECONDS,
            }),
      ]);
      if (!limit.allowed || (globalLimit !== null && !globalLimit.allowed)) {
        throw new RateLimitExceededError(
          Math.max(
            limit.allowed ? 0 : limit.retryAfterSeconds,
            globalLimit && !globalLimit.allowed ? globalLimit.retryAfterSeconds : 0,
          ),
        );
      }
      const valid = input.pin && gallery.pinHash &&
        await this.deps.hasher.verify(input.pin, gallery.pinHash);
      if (!valid) {
        this.deps.logger.warn(
          "gallery.details.pin_invalid",
          sanitizeLogContext({ galleryId: gallery.id }),
        );
        if (delivery) gallery.assertNotExpired(now);
        throw new AccessDeniedError("PIN inválido.");
      }
      await this.deps.rateLimiter.reset(clientRateKey);
    }

    const page = deliveryPage ?? await this.deps.galleries.listPhotos(gallery.id, pageOptions);

    const items = await Promise.all(
      page.items.map(async (photo) => {
        const paid = gallery.isPrivate && photo.paid;
        const includedInPackage = gallery.isPrivate && photo.includedInPackage;
        // A rota de detalhes serve apenas derivados/prévias; originais de vídeo
        // só são liberados pela autorização de download (ADR-0006).
        const previewKey = delivery ? null : photo.previewKey;
        const ttl = Math.min(PREVIEW_TTL_SECONDS, gallery.availableSeconds(this.deps.now?.() ?? new Date()));
        const signed = previewKey && ttl > 0
          ? await this.deps.storage.createDownloadUrl({
              key: previewKey,
              expiresInSeconds: ttl,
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
      deliveryOnly: delivery ? true : undefined,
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
      discountMinQuantity: gallery.discountMinQuantity,
      discountPercent: gallery.discountPercent,
      extraPhotoUnitPriceCents: gallery.photoPrice.toCents(),
      items,
      nextCursor: page.nextCursor,
    });
  }
}
