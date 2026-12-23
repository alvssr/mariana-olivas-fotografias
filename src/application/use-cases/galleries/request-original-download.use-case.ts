import { AccessDeniedError, GalleryExpiredError } from "@/domain/errors/domain-error";
import { albumDeliveryDeadline } from "@/domain/services/album-delivery";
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
import { OrderType } from "@/domain/enums/order-type";
import type { RateLimiterPort } from "@/application/ports/rate-limiter.port";
import type { StoragePort } from "@/application/ports/storage.port";
import { UnlockGalleryByPinUseCase } from "./unlock-gallery-by-pin.use-case";
import { findOrderByDeliveryLink } from "../billing/order-delivery-link";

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

  async execute(rawInput: unknown, clientKey = "http"): Promise<RequestOriginalDownloadOutput> {
    const input = requestOriginalDownloadInputSchema.parse(rawInput);

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }

    const hasValidPin = gallery.isPrivate && input.pin
      ? (await new UnlockGalleryByPinUseCase(this.deps).execute({
          galleryId: gallery.id,
          pin: input.pin,
          clientKey,
        })).unlocked
      : false;

    const signed = await this.deps.unitOfWork.run(async (tx) => {
      // O arquivamento e a emissão de originais compartilham o bloqueio do álbum.
      const current = await tx.galleries.findById(gallery.id, "for-purchase");
      if (!current || current.type !== gallery.type || current.pinHash !== gallery.pinHash) {
        throw new AccessDeniedError("Recurso de mídia indisponível.");
      }
      const now = this.deps.now?.() ?? new Date();
      const expired = current.isExpired(now);
      const closedAt = current.expiresAt;
      if (expired && (!closedAt || (!current.isPrivate && !input.downloadToken))) throw new GalleryExpiredError();
      const photo = await tx.galleries.findPhotoById(input.photoId);
      if (!photo || photo.galleryId !== current.id) throw new AccessDeniedError("Recurso de mídia indisponível.");

      const includedInPackage = !input.downloadToken && !expired && current.isPrivate && photo.includedInPackage;
      let order: Order | null = null;
      let tokenDeadline = Infinity;
      if (!includedInPackage) {
        if (input.downloadToken) {
          order = await tx.orders.findByDownloadTokenForUpdate(input.downloadToken);
          if (!order) {
            const delivery = await findOrderByDeliveryLink(tx, input.downloadToken, now, true);
            order = delivery?.order ?? null;
            tokenDeadline = delivery?.expiresAt ?? Infinity;
          }
          if (!order?.photoIds.includes(photo.id) ||
              (current.isPrivate ? photo.orderId !== order.id : order.type !== OrderType.ALBUM)) {
            throw new AccessDeniedError("Recurso de mídia indisponível.");
          }
        } else if (current.isPrivate) {
          const orderId = input.orderId ?? photo.orderId;
          if (!orderId || orderId !== photo.orderId) throw new AccessDeniedError("Recurso de mídia indisponível.");
          order = await tx.orders.findByIdForUpdate(orderId);
        }
        if (!order || (order.isAlbumCart ? !order.photoIds.includes(photo.id) : order.galleryId !== current.id)) {
          throw new AccessDeniedError("Recurso de mídia indisponível.");
        }
      }
      const deadline = expired && closedAt && order ? albumDeliveryDeadline(order, closedAt)
        : closedAt?.getTime() ?? Infinity;
      const expiresInSeconds = Math.min(DOWNLOAD_TTL_SECONDS, Math.floor((Math.min(deadline, tokenDeadline) - now.getTime()) / 1000));
      if (expiresInSeconds < 1) throw new GalleryExpiredError();
      MediaAccessPolicy.assertCanAccess({
        galleryType: current.type,
        galleryStatus: current.status,
        hasValidPin,
        includedInPackage,
        photoBelongsToOrder: !!order,
        orderStatus: order?.status,
        orderDisputed: order?.isDisputed ?? false,
        paidDeliveryOnly: expired,
      });
      const url = await this.deps.storage.createDownloadUrl({
        key: photo.originalKey,
        expiresInSeconds,
        noStore: true,
      });
      return { ...url, expiresInSeconds, fileName: photo.fileName };
    });

    this.deps.logger.info(
      "media.download.authorized",
      sanitizeLogContext({
        galleryId: gallery.id,
        photoId: input.photoId,
      }),
    );

    return requestOriginalDownloadOutputSchema.parse({
      url: signed.url,
      expiresAt: signed.expiresAt.toISOString(),
      expiresInSeconds: signed.expiresInSeconds,
      fileName: signed.fileName,
    });
  }
}
