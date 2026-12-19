import {
  deleteGalleryMediaInputSchema,
  deleteGalleryMediaOutputSchema,
  type DeleteGalleryMediaOutput,
} from "@/application/dtos/admin";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { NotFoundError } from "@/application/errors/application-error";
import { cleanupDeletedGalleryMedia } from "./cleanup-deleted-gallery-media";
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
    const result = await this.deps.galleries.deletePhotos(input.galleryId, input.photoIds);
    if (result.status === "conflict") {
      throw new BusinessRuleError(
        "Mídias reservadas, inclusas no pacote ou já pagas não podem ser removidas.",
      );
    }

    await cleanupDeletedGalleryMedia(this.deps, input.galleryId);
    if (result.status === "gallery-not-found") throw new NotFoundError("Galeria");
    if (result.status !== "deleted") throw new NotFoundError("Mídia");

    this.deps.logger.info(
      "admin.gallery-media.deleted",
      sanitizeLogContext({ galleryId: input.galleryId, count: result.removedPhotoCount }),
    );

    return deleteGalleryMediaOutputSchema.parse({
      galleryId: input.galleryId,
      removedCount: result.removedPhotoCount,
    });
  }
}
