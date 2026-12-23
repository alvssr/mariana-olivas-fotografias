import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import {
  listPublicGalleryPhotosInputSchema,
  listPublicGalleryPhotosOutputSchema,
  type ListPublicGalleryPhotosOutput,
} from "@/application/dtos/public-store";
import { NotFoundError } from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { StoragePort } from "@/application/ports/storage.port";

const PREVIEW_TTL_SECONDS = 300;
const PUBLISHED_STATUSES: readonly GalleryStatus[] = [
  GalleryStatus.READY,
  GalleryStatus.DELIVERED,
];

export interface ListPublicGalleryPhotosDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
  now?: () => Date;
}

export class ListPublicGalleryPhotosUseCase {
  constructor(private readonly deps: ListPublicGalleryPhotosDeps) {}

  async execute(rawInput: unknown): Promise<ListPublicGalleryPhotosOutput> {
    const input = listPublicGalleryPhotosInputSchema.parse(rawInput);

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }
    gallery.assertNotExpired(this.deps.now?.());
    if (gallery.type !== GalleryType.PUBLIC_EVENT) {
      throw new BusinessRuleError("Galeria não é uma loja pública.");
    }
    if (!PUBLISHED_STATUSES.includes(gallery.status)) {
      throw new BusinessRuleError("Galeria pública ainda não está disponível.");
    }

    const page = await this.deps.galleries.listPhotos(gallery.id, {
      cursor: input.cursor ?? null,
      limit: input.limit,
    });

    const items = await Promise.all(
      page.items.map(async (photo) => {
        const ttl = Math.min(PREVIEW_TTL_SECONDS, gallery.availableSeconds(this.deps.now?.() ?? new Date()));
        const signed = photo.previewKey && photo.previewKey !== photo.originalKey && ttl > 0
          ? await this.deps.storage.createDownloadUrl({
              key: photo.previewKey,
              expiresInSeconds: ttl,
            })
          : null;
        return {
          photoId: photo.id,
          mediaType: photo.mediaType,
          fileName: photo.fileName,
          width: photo.width,
          height: photo.height,
          displayOrder: photo.displayOrder,
          previewUrl: signed?.url ?? null,
          previewExpiresAt: signed ? signed.expiresAt.toISOString() : null,
        };
      }),
    );

    return listPublicGalleryPhotosOutputSchema.parse({
      galleryId: gallery.id,
      galleryTitle: gallery.title,
      items,
      nextCursor: page.nextCursor,
    });
  }
}
