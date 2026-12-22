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
  now?: () => Date;
}

export class DeleteGalleryUseCase {
  constructor(private readonly deps: DeleteGalleryDeps) {}

  /** O mesmo plano é usado na prévia e na confirmação, com revalidação na escrita. */
  async execute(rawInput: unknown, dryRun = false): Promise<DeleteGalleryOutput> {
    const input = deleteGalleryInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const result = await this.deps.galleries.archiveGallery(input.galleryId, {
      dryRun, confirmedOrderCount: input.confirmedOrderCount, now,
    });
    if (result.status === "confirmation-required") {
      throw new BusinessRuleError(
        "Confira o histórico atualizado e confirme o arquivamento do álbum.",
      );
    }

    if (!dryRun) await cleanupDeletedGalleryMedia(this.deps, input.galleryId, now);
    if (result.status !== "archived") throw new NotFoundError("Galeria");

    if (!dryRun && (result.newlyArchived || result.removedPhotoCount)) {
      this.deps.logger.info("admin.gallery.archived", sanitizeLogContext({
        galleryId: input.galleryId, removedPhotoCount: result.removedPhotoCount,
        linkedOrderCount: result.linkedOrderCount, retainedPhotoCount: result.retainedPhotoCount,
      }));
    }

    return deleteGalleryOutputSchema.parse({
      id: input.galleryId,
      title: result.title,
      removedPhotoCount: result.removedPhotoCount,
      retainedPhotoCount: result.retainedPhotoCount,
      linkedOrderCount: result.linkedOrderCount,
    });
  }
}
