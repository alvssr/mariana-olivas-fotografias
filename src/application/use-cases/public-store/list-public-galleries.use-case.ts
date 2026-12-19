import {
  listPublicGalleriesOutputSchema,
  type ListPublicGalleriesOutput,
} from "@/application/dtos/public-store";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { StoragePort } from "@/application/ports/storage.port";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryStatus } from "@/domain/enums/gallery-status";

const PREVIEW_TTL_SECONDS = 300;

export interface ListPublicGalleriesDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
  now?: () => Date;
}

export class ListPublicGalleriesUseCase {
  constructor(private readonly deps: ListPublicGalleriesDeps) {}

  async execute(): Promise<ListPublicGalleriesOutput> {
    const now = this.deps.now?.() ?? new Date();
    const galleries = (await this.deps.galleries.listAll()).filter(
      (gallery) =>
        (gallery.status === GalleryStatus.READY || gallery.status === GalleryStatus.DELIVERED) &&
        !gallery.isExpired(now),
    );

    const items = await Promise.all(
      galleries.map(async (gallery) => {
        const selectedCover = gallery.coverPhotoId
          ? await this.deps.galleries.findPhotoById(gallery.coverPhotoId)
          : null;
        const validSelectedCover = selectedCover?.galleryId === gallery.id &&
          selectedCover.mediaType === GalleryMediaType.PHOTO && selectedCover.previewKey
          ? selectedCover
          : null;
        const cover = validSelectedCover ?? (gallery.isPrivate
          ? null
          : (await this.deps.galleries.listPhotos(gallery.id, { limit: 1 })).items
              .find((item) => item.mediaType === GalleryMediaType.PHOTO));
        const signed = cover?.previewKey
          ? await this.deps.storage.createDownloadUrl({
              key: cover.previewKey,
              expiresInSeconds: PREVIEW_TTL_SECONDS,
            })
          : null;
        if (gallery.isPrivate) {
          return {
            isPrivate: true,
            galleryId: gallery.id,
            title: gallery.title,
            coverUrl: signed?.url ?? null,
          };
        }

        return {
          galleryId: gallery.id,
          title: gallery.title,
          status: gallery.status,
          extraPhotoUnitPriceCents: gallery.photoPrice.toCents(),
          photoPriceCents: gallery.photoPrice.toCents(),
          discountMinQuantity: gallery.discountMinQuantity,
          discountPercent: gallery.discountPercent,
          createdAt: gallery.createdAt.toISOString(),
          coverPreviewUrl: signed?.url ?? null,
          coverPreviewExpiresAt: signed ? signed.expiresAt.toISOString() : null,
        };
      }),
    );

    return listPublicGalleriesOutputSchema.parse({ items });
  }
}
