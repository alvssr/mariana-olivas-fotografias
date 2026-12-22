import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { StoragePort } from "@/application/ports/storage.port";

export async function cleanupDeletedGalleryMedia(
  deps: { galleries: GalleryRepository; storage: StoragePort; logger: LoggerPort },
  galleryId: string,
  now?: Date,
): Promise<number> {
  try {
    const keys = await deps.galleries.listPendingMediaCleanup(galleryId, now);
    const batchSize = 10;
    let failures = 0;
    for (let start = 0; start < keys.length; start += batchSize) {
      const batch = keys.slice(start, start + batchSize);
      const results = await Promise.allSettled(batch.map(async (key) => {
        await deps.storage.deleteObject(key);
        return key;
      }));
      const completed = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      failures += batch.length - completed.length;
      if (completed.length) await deps.galleries.acknowledgeMediaCleanup(galleryId, completed);
    }
    if (failures) {
      deps.logger.warn("admin.gallery-media.cleanup-pending", sanitizeLogContext({ galleryId, failures }));
    }
    return failures;
  } catch {
    deps.logger.warn("admin.gallery-media.cleanup-pending", sanitizeLogContext({ galleryId }));
    return 1;
  }
}
