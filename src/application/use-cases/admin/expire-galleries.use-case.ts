import { cleanupDeletedGalleryMedia } from "./cleanup-deleted-gallery-media";
import type { DeleteGalleryDeps } from "./delete-gallery.use-case";

/** Processa vencimentos e a fila pendente; o modo simulado faz apenas leituras. */
export class ExpireGalleriesUseCase {
  constructor(private readonly deps: DeleteGalleryDeps) {}

  async execute(dryRun: boolean) {
    const now = this.deps.now?.() ?? new Date();
    const ids = await this.deps.galleries.listGalleryCleanupIds(now);
    const totals = { dryRun, archived: 0, removedMedia: 0, retainedMedia: 0, failures: 0 };
    for (const galleryId of ids) {
      try {
        const result = await this.deps.galleries.archiveGallery(galleryId, { now, dryRun, expiredOnly: true });
        if (result.status === "archived") {
          totals.archived += Number(result.newlyArchived);
          totals.removedMedia += result.removedPhotoCount;
          totals.retainedMedia += result.retainedPhotoCount;
          if (result.newlyArchived || result.removedPhotoCount) {
            this.deps.logger.info("albums.expiration.archive", {
              galleryId, dryRun, linkedOrderCount: result.linkedOrderCount,
              removedMedia: result.removedPhotoCount, retainedMedia: result.retainedPhotoCount,
            });
          }
        }
        if (!dryRun) totals.failures += await cleanupDeletedGalleryMedia(this.deps, galleryId, now);
      } catch {
        totals.failures += 1;
        this.deps.logger.warn("albums.expiration.failed", { galleryId, dryRun });
      }
    }
    this.deps.logger.info("albums.expiration.completed", totals);
    return totals;
  }
}
