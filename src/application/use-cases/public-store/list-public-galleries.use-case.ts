import {
  listPublicGalleriesOutputSchema,
  type ListPublicGalleriesOutput,
} from "@/application/dtos/public-store";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { StoragePort } from "@/application/ports/storage.port";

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
        const cover = page.items[0];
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
          extraPhotoUnitPriceCents: gallery.extraPhotoUnitPrice.toCents(),
          createdAt: gallery.createdAt.toISOString(),
          coverPreviewUrl: signed?.url ?? null,
          coverPreviewExpiresAt: signed ? signed.expiresAt.toISOString() : null,
        };
      }),
    );

    return listPublicGalleriesOutputSchema.parse({ items });
  }
}
