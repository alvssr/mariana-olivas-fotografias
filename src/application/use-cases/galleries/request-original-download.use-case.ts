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
import type { OrderRepository } from "@/application/ports/order.repository";
import type { StoragePort } from "@/application/ports/storage.port";

const DOWNLOAD_TTL_SECONDS = 120;

export interface RequestOriginalDownloadDeps {
  galleries: GalleryRepository;
  orders: OrderRepository;
  storage: StoragePort;
  hasher: HasherPort;
  logger: LoggerPort;
}

export class RequestOriginalDownloadUseCase {
  constructor(private readonly deps: RequestOriginalDownloadDeps) {}

  async execute(rawInput: unknown): Promise<RequestOriginalDownloadOutput> {
    const input = requestOriginalDownloadInputSchema.parse(rawInput);

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }

    const photo = await this.deps.galleries.findPhotoById(input.photoId);
    if (!photo || photo.galleryId !== gallery.id) {
      // Negação uniforme evita enumeração de recursos (OWASP API1 — IDOR).
      throw new AccessDeniedError("Recurso de mídia indisponível.");
    }

    let hasValidPin = false;
    if (gallery.isPrivate) {
      if (input.pin && gallery.pinHash) {
        hasValidPin = await this.deps.hasher.verify(input.pin, gallery.pinHash);
      }
    }

    const orderId = input.orderId ?? (gallery.isPrivate ? photo.orderId : null);
    const order = orderId ? await this.deps.orders.findById(orderId) : null;
    if (!order || photo.orderId !== order.id) {
      throw new AccessDeniedError("Recurso de mídia indisponível.");
    }
    if (order.galleryId !== gallery.id) {
      throw new AccessDeniedError("Recurso de mídia indisponível.");
    }

    MediaAccessPolicy.assertCanAccess({
      galleryType: gallery.type,
      galleryStatus: gallery.status,
      hasValidPin,
      // O marcador da foto pode sobreviver a um estorno (OWASP API1).
      photoIsPaid: false,
      photoBelongsToOrder: photo.orderId === order.id,
      orderStatus: order.status,
    });

    const signed = await this.deps.storage.createDownloadUrl({
      key: photo.originalKey,
      expiresInSeconds: DOWNLOAD_TTL_SECONDS,
    });

    this.deps.logger.info(
      "media.download.authorized",
      sanitizeLogContext({
        galleryId: gallery.id,
        photoId: photo.id,
        orderId: order.id,
      }),
    );

    return requestOriginalDownloadOutputSchema.parse({
      url: signed.url,
      expiresAt: signed.expiresAt.toISOString(),
      expiresInSeconds: DOWNLOAD_TTL_SECONDS,
    });
  }
}
