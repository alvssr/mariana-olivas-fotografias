import {
  deleteGalleryInputSchema,
  deleteGalleryOutputSchema,
  type DeleteGalleryOutput,
} from "@/application/dtos/admin";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { StoragePort } from "@/application/ports/storage.port";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import {
  NotFoundError,
  PhotoReservationConflictError,
} from "@/application/errors/application-error";

export interface DeleteGalleryDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
  logger: LoggerPort;
}

export class DeleteGalleryUseCase {
  constructor(private readonly deps: DeleteGalleryDeps) {}

  async execute(rawInput: unknown): Promise<DeleteGalleryOutput> {
    const input = deleteGalleryInputSchema.parse(rawInput);
    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) throw new NotFoundError("Galeria");

    const photos = await this.deps.galleries.findPhotosByGalleryId(gallery.id);
    if (
      photos.some(
        (photo) => photo.paid || photo.includedInPackage || photo.orderId,
      )
    ) {
      throw new BusinessRuleError(
        "Galeria com mídias reservadas, inclusas no pacote ou já pagas não pode ser excluída.",
      );
    }

    await Promise.all(
      photos.flatMap((photo) => [
        this.deps.storage.deleteObject(photo.originalKey),
        ...(photo.previewKey
          ? [this.deps.storage.deleteObject(photo.previewKey)]
          : []),
      ]),
    );

    if (!(await this.deps.galleries.deleteGallery(gallery.id))) {
      throw new PhotoReservationConflictError();
    }

    this.deps.logger.info(
      "admin.gallery.deleted",
      sanitizeLogContext({ galleryId: gallery.id, photoCount: photos.length }),
    );

    return deleteGalleryOutputSchema.parse({
      id: gallery.id,
      title: gallery.title,
      removedPhotoCount: photos.length,
    });
  }
}
