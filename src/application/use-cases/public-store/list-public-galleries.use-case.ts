import {
  listPublicGalleriesOutputSchema,
  type ListPublicGalleriesOutput,
} from "@/application/dtos/public-store";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import type { StoragePort } from "@/application/ports/storage.port";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";

const PREVIEW_TTL_SECONDS = 300;

export interface ListPublicGalleriesDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
  now?: () => Date;
  sendOrderRecoveryMail?: SendOrderRecoveryMail;
}

export class ListPublicGalleriesUseCase {
  constructor(private readonly deps: ListPublicGalleriesDeps) {}

  async execute(): Promise<ListPublicGalleriesOutput> {
    const now = this.deps.now?.() ?? new Date();
    const repository = this.deps.galleries;
    const [galleries, hasPublishedPrivateAlbums] = await Promise.all([
      repository.listPublic(now),
      repository.hasPublishedPrivateAlbums(now),
    ]);
    const coverIds = galleries.flatMap(({ coverPhotoId }) => coverPhotoId ? [coverPhotoId] : []);
    const [selectedPhotos, firstPhotos] = await Promise.all([
      repository.findPhotosByIds(coverIds),
      repository.findFirstPhotosByGalleryIds(galleries.map(({ id }) => id)),
    ]);
    const selectedCovers = new Map(
      selectedPhotos.map((photo) => [photo.id, photo] as const),
    );
    const fallbackCovers = new Map(firstPhotos
      .filter(({ mediaType }) => mediaType === GalleryMediaType.PHOTO)
      .map((photo) => [photo.galleryId, photo] as const));

    const items = await Promise.all(
      galleries.map(async (gallery) => {
        const selectedCover = gallery.coverPhotoId
          ? selectedCovers.get(gallery.coverPhotoId)
          : null;
        const validSelectedCover =
          selectedCover?.galleryId === gallery.id &&
          selectedCover.mediaType === GalleryMediaType.PHOTO &&
          selectedCover.previewKey &&
          selectedCover.previewKey !== selectedCover.originalKey
            ? selectedCover
            : null;
        const cover = validSelectedCover ?? fallbackCovers.get(gallery.id);
        const ttl = Math.min(PREVIEW_TTL_SECONDS, gallery.availableSeconds(this.deps.now?.() ?? new Date()));
        const signed = cover?.previewKey && cover.previewKey !== cover.originalKey && ttl > 0
          ? await this.deps.storage.createDownloadUrl({
              key: cover.previewKey,
              expiresInSeconds: ttl,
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

    return listPublicGalleriesOutputSchema.parse({
      items,
      hasPublishedPrivateAlbums,
      orderEmailAvailable: !!this.deps.sendOrderRecoveryMail,
    });
  }
}
