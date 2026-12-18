import { AccessDeniedError } from "@/domain/errors/domain-error";
import { MediaAccessPolicy } from "@/domain/services/media-access-policy";
import {
  requestOriginalDownloadInputSchema,
  requestOriginalDownloadOutputSchema,
  type RequestOriginalDownloadOutput,
} from "@/application/dtos/galleries";
import { NotFoundError } from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type { Order } from "@/domain/entities/order";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";
import type { StoragePort } from "@/application/ports/storage.port";
import { UnlockGalleryByPinUseCase } from "./unlock-gallery-by-pin.use-case";

const DOWNLOAD_TTL_SECONDS = 120;

export interface RequestOriginalDownloadDeps {
  galleries: GalleryRepository;
  unitOfWork: UnitOfWorkPort;
  storage: StoragePort;
  hasher: HasherPort;
  rateLimiter: RateLimiterPort;
  logger: LoggerPort;
  now?: () => Date;
}

export class RequestOriginalDownloadUseCase {
  constructor(private readonly deps: RequestOriginalDownloadDeps) {}

  async execute(rawInput: unknown): Promise<RequestOriginalDownloadOutput> {
    const input = requestOriginalDownloadInputSchema.parse(rawInput);

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }

    gallery.assertNotExpired(this.deps.now?.());

    const hasValidPin = gallery.isPrivate && input.pin
      ? (await new UnlockGalleryByPinUseCase(this.deps).execute({
          galleryId: gallery.id,
          pin: input.pin,
          clientKey: "http",
        })).unlocked
      : false;

    const photo = await this.deps.galleries.findPhotoById(input.photoId);
    if (!photo || photo.galleryId !== gallery.id) {
      // Negação uniforme evita enumeração de recursos (OWASP API1 — IDOR).
      throw new AccessDeniedError("Recurso de mídia indisponível.");
    }

    const includedInPackage = gallery.isPrivate && photo.includedInPackage;
    const authorizeAndSign = (order?: Order) => {
      gallery.assertNotExpired(this.deps.now?.());
      MediaAccessPolicy.assertCanAccess({
        galleryType: gallery.type,
        galleryStatus: gallery.status,
        hasValidPin,
        includedInPackage,
        photoBelongsToOrder: !!order,
        orderStatus: order?.status,
      });
      return this.deps.storage.createDownloadUrl({
        key: photo.originalKey,
        expiresInSeconds: DOWNLOAD_TTL_SECONDS,
      });
    };
    const signed = includedInPackage
      ? await authorizeAndSign()
      : await this.deps.unitOfWork.run(async (tx) => {
          const orderId = gallery.isPrivate
            ? input.orderId ?? photo.orderId
            : input.downloadToken && (await tx.orders.findByDownloadToken(input.downloadToken))?.id;
          if (!orderId || orderId !== photo.orderId) {
            throw new AccessDeniedError("Recurso de mídia indisponível.");
          }
          // Assinatura local serializada com o estorno do mesmo pedido.
          const order = await tx.orders.findByIdForUpdate(orderId);
          if (!order || order.galleryId !== gallery.id) {
            throw new AccessDeniedError("Recurso de mídia indisponível.");
          }
          return authorizeAndSign(order);
        });

    this.deps.logger.info(
      "media.download.authorized",
      sanitizeLogContext({
        galleryId: gallery.id,
        photoId: photo.id,
      }),
    );

    return requestOriginalDownloadOutputSchema.parse({
      url: signed.url,
      expiresAt: signed.expiresAt.toISOString(),
      expiresInSeconds: DOWNLOAD_TTL_SECONDS,
    });
  }
}
