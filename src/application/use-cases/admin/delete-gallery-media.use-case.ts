import {
  deleteGalleryMediaInputSchema,
  deleteGalleryMediaOutputSchema,
  type DeleteGalleryMediaOutput,
} from "@/application/dtos/admin";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { NotFoundError, PhotoReservationConflictError } from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { StoragePort } from "@/application/ports/storage.port";

export interface DeleteGalleryMediaDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
  logger: LoggerPort;
}

export class DeleteGalleryMediaUseCase {
  constructor(private readonly deps: DeleteGalleryMediaDeps) {}

  async execute(rawInput: unknown): Promise<DeleteGalleryMediaOutput> {
    const input = deleteGalleryMediaInputSchema.parse(rawInput);
    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) throw new NotFoundError("Galeria");

    const photos = await this.deps.galleries.findPhotosByGalleryId(
      gallery.id,
      input.photoIds,
    );
    if (photos.length !== input.photoIds.length) throw new NotFoundError("Mídia");
    if (photos.some((photo) => photo.paid || photo.includedInPackage || photo.orderId)) {
      throw new BusinessRuleError(
        "Mídias reservadas, inclusas no pacote ou já pagas não podem ser removidas.",
      );
    }

    await Promise.all(photos.flatMap((photo) => [
      this.deps.storage.deleteObject(photo.originalKey),
      ...(photo.previewKey ? [this.deps.storage.deleteObject(photo.previewKey)] : []),
    ]));

    if (!await this.deps.galleries.deletePhotos(gallery.id, input.photoIds)) {
      throw new PhotoReservationConflictError();
    }

    this.deps.logger.info(
      "admin.gallery-media.deleted",
      sanitizeLogContext({ galleryId: gallery.id, count: photos.length }),
    );

    return deleteGalleryMediaOutputSchema.parse({
      galleryId: gallery.id,
      removedCount: photos.length,
    });
  }
}
