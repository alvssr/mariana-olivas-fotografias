import {
  listPublicGalleriesOutputSchema,
  type ListPublicGalleriesOutput,
} from "@/application/dtos/public-store";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { SendOrderRecoveryMail } from "@/application/ports/order-recovery-mail.port";
import type { StoragePort } from "@/application/ports/storage.port";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryStatus } from "@/domain/enums/gallery-status";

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
    // A vitrine só recebe um indicador agregado de disponibilidade privada.
    const published = (await this.deps.galleries.listAll()).filter(
      (gallery) =>
        (gallery.status === GalleryStatus.READY ||
          gallery.status === GalleryStatus.DELIVERED) &&
        !gallery.isExpired(now),
    );
    const galleries = published.filter((gallery) => !gallery.isPrivate);

    const items = await Promise.all(
      galleries.map(async (gallery) => {
        const selectedCover = gallery.coverPhotoId
          ? await this.deps.galleries.findPhotoById(gallery.coverPhotoId)
          : null;
        const validSelectedCover =
          selectedCover?.galleryId === gallery.id &&
          selectedCover.mediaType === GalleryMediaType.PHOTO &&
          selectedCover.previewKey &&
          selectedCover.previewKey !== selectedCover.originalKey
            ? selectedCover
            : null;
        const cover =
          validSelectedCover ??
          (await this.deps.galleries.listPhotos(gallery.id, { limit: 1 })).items.find(
            (item) => item.mediaType === GalleryMediaType.PHOTO,
          );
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
      hasPublishedPrivateAlbums: published.some((gallery) => gallery.isPrivate),
      orderEmailAvailable: !!this.deps.sendOrderRecoveryMail,
    });
  }
}
