import {
  listPublicGalleriesOutputSchema,
  type ListPublicGalleriesOutput,
} from "@/application/dtos/public-store";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { StoragePort } from "@/application/ports/storage.port";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";

const PREVIEW_TTL_SECONDS = 300;

export interface ListPublicGalleriesDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
  now?: () => Date;
}

/**
 * Lista os álbuns públicos publicados e assina a capa de cada um para a
 * vitrine da loja. Nenhum dado sensível (PIN, pedidos) é exposto.
 */
export class ListPublicGalleriesUseCase {
  constructor(private readonly deps: ListPublicGalleriesDeps) {}

  async execute(): Promise<ListPublicGalleriesOutput> {
    const now = this.deps.now?.() ?? new Date();
    const galleries = (await this.deps.galleries.listPublic()).filter((gallery) => !gallery.isExpired(now));

    const items = await Promise.all(
      galleries.map(async (gallery) => {
        const page = await this.deps.galleries.listPhotos(gallery.id, {
          limit: 1,
        });
        const selectedCover = gallery.coverPhotoId
          ? await this.deps.galleries.findPhotoById(gallery.coverPhotoId)
          : null;
        const cover = selectedCover?.galleryId === gallery.id &&
          selectedCover.mediaType === GalleryMediaType.PHOTO && selectedCover.previewKey
          ? selectedCover
          : page.items.find((item) => item.mediaType === GalleryMediaType.PHOTO);
        const signed = cover?.previewKey
          ? await this.deps.storage.createDownloadUrl({
              key: cover.previewKey,
              expiresInSeconds: PREVIEW_TTL_SECONDS,
            })
          : null;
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
