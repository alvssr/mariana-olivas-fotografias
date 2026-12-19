import {
  listAdminGalleryMediaInputSchema,
  listAdminGalleryMediaOutputSchema,
  type ListAdminGalleryMediaOutput,
} from "@/application/dtos/admin";
import { NotFoundError } from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { StoragePort } from "@/application/ports/storage.port";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";

const MEDIA_PREVIEW_TTL_SECONDS = 300;

export interface ListAdminGalleryMediaDeps {
  galleries: GalleryRepository;
  storage: StoragePort;
}

export class ListAdminGalleryMediaUseCase {
  constructor(private readonly deps: ListAdminGalleryMediaDeps) {}

  async execute(rawInput: unknown): Promise<ListAdminGalleryMediaOutput> {
    const { galleryId } = listAdminGalleryMediaInputSchema.parse(rawInput);
    const gallery = await this.deps.galleries.findById(galleryId);
    if (!gallery) throw new NotFoundError("Galeria");

    const photos = await this.deps.galleries.listPhotos(gallery.id, { limit: 5000 });
    const items = await Promise.all(photos.items.map(async (photo) => {
      const previewKey = photo.mediaType === GalleryMediaType.VIDEO
        ? photo.originalKey
        : photo.previewKey;
      const signed = previewKey
        ? await this.deps.storage.createDownloadUrl({
            key: previewKey,
            expiresInSeconds: MEDIA_PREVIEW_TTL_SECONDS,
          })
        : null;
      return {
        photoId: photo.id,
        mediaType: photo.mediaType,
        fileName: photo.fileName,
        width: photo.width,
        height: photo.height,
        previewUrl: signed?.url ?? null,
        isCover: gallery.coverPhotoId === photo.id,
        paid: photo.paid,
        includedInPackage: photo.includedInPackage,
        reserved: photo.orderId !== null,
      };
    }));

    return listAdminGalleryMediaOutputSchema.parse({ galleryId, items });
  }
}
