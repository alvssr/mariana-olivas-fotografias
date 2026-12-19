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
import { NotFoundError } from "@/application/errors/application-error";
import { cleanupDeletedGalleryMedia } from "./cleanup-deleted-gallery-media";

export interface DeleteGalleryDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
  logger: LoggerPort;
}

export class DeleteGalleryUseCase {
  constructor(private readonly deps: DeleteGalleryDeps) {}

  async execute(rawInput: unknown): Promise<DeleteGalleryOutput> {
    const input = deleteGalleryInputSchema.parse(rawInput);
    const result = await this.deps.galleries.deleteGallery(input.galleryId);
    if (result.status === "conflict") {
      throw new BusinessRuleError(
        "Galeria com mídias reservadas, inclusas no pacote ou já pagas não pode ser excluída.",
      );
    }

    await cleanupDeletedGalleryMedia(this.deps, input.galleryId);
    if (result.status !== "deleted") throw new NotFoundError("Galeria");

    this.deps.logger.info(
      "admin.gallery.deleted",
      sanitizeLogContext({ galleryId: input.galleryId, photoCount: result.removedPhotoCount }),
    );

    return deleteGalleryOutputSchema.parse({
      id: input.galleryId,
      title: result.title,
      removedPhotoCount: result.removedPhotoCount,
    });
  }
}
