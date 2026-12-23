import {
  listAdminGalleryMediaInputSchema,
  listAdminGalleryMediaOutputSchema,
  type ListAdminGalleryMediaOutput,
} from "@/application/dtos/admin";
import { NotFoundError } from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { StoragePort } from "@/application/ports/storage.port";
import type { GalleryPhoto } from "@/domain/entities/gallery-photo";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";

const MEDIA_PREVIEW_TTL_SECONDS = 300;

export async function resolveAdminMediaPreview(storage: StoragePort, photo: GalleryPhoto): Promise<string | null> {
  const key = photo.mediaType === GalleryMediaType.VIDEO ? photo.originalKey : photo.previewKey;
  if (!key) return null;
  const signed = await storage.createDownloadUrl({ key, expiresInSeconds: MEDIA_PREVIEW_TTL_SECONDS });
  return signed.url;
}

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
    const items = await Promise.all(photos.items.map(async (photo) => ({
      photoId: photo.id,
      mediaType: photo.mediaType,
      fileName: photo.fileName,
      width: photo.width,
      height: photo.height,
      previewUrl: await resolveAdminMediaPreview(this.deps.storage, photo),
      isCover: gallery.coverPhotoId === photo.id,
      paid: photo.paid,
      includedInPackage: photo.includedInPackage,
      reserved: photo.orderId !== null,
    })));

    return listAdminGalleryMediaOutputSchema.parse({ galleryId, items });
  }
}
