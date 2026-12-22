import type { GalleryRepository } from "@/application/ports/gallery.repository";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { BusinessRuleError } from "@/domain/errors/domain-error";

/** Allows public purchases only after the derivative worker has published the preview. */
export async function loadPurchasablePublicPhotos(
  galleries: GalleryRepository,
  galleryId: string,
  photoIds: readonly string[],
) {
  const photos = await galleries.findPhotosByGalleryId(galleryId, photoIds);
  if (photos.length !== photoIds.length || photos.some((photo) => photo.mediaType !== GalleryMediaType.PHOTO)) {
    throw new BusinessRuleError("Uma ou mais fotos não pertencem ao álbum informado.");
  }
  if (photos.some((photo) => !photo.previewKey)) {
    throw new BusinessRuleError("Uma ou mais fotos ainda estão sendo processadas e não podem ser compradas.");
  }
  return photos;
}
