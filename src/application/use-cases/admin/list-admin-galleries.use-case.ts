import {
  listAdminGalleriesOutputSchema,
  type ListAdminGalleriesOutput,
} from "@/application/dtos/admin";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";

export interface ListAdminGalleriesDeps {
  galleries: GalleryRepository;
  logger: LoggerPort;
}

export class ListAdminGalleriesUseCase {
  constructor(private readonly deps: ListAdminGalleriesDeps) {}

  async execute(): Promise<ListAdminGalleriesOutput> {
    try {
      const galleries = await this.deps.galleries.listAll();
      const items = await Promise.all(
        galleries
          .sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime() ||
              a.id.localeCompare(b.id),
          )
          .map(async (gallery) => ({
            id: gallery.id,
            title: gallery.title,
            type: gallery.type,
            status: gallery.status,
            isPrivate: gallery.isPrivate,
            includedPhotos: gallery.includedPhotos,
            includedVideos: gallery.includedVideos,
            discountMinQuantity: gallery.discountMinQuantity,
            discountPercent: gallery.discountPercent,
            photoPriceCents: gallery.photoPrice.toCents(),
            videoPriceCents: gallery.videoPrice.toCents(),
            coverPhotoId: gallery.coverPhotoId,
            extraPhotoUnitPriceCents: gallery.photoPrice.toCents(),
            photoCount: await this.deps.galleries.countPhotos(gallery.id),
            videoCount: await this.deps.galleries.countVideos(gallery.id),
            createdAt: gallery.createdAt.toISOString(),
          })),
      );
      return listAdminGalleriesOutputSchema.parse({ items });
    } catch (error) {
      this.deps.logger.error(
        "admin.gallery.list-failed",
        sanitizeLogContext({
          errorName: error instanceof Error ? error.name : "UnknownError",
        }),
      );
      throw error;
    }
  }
}
