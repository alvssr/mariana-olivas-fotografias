import type { Gallery } from "@/domain/entities/gallery";
import type { GalleryPhoto } from "@/domain/entities/gallery-photo";

export interface PhotoCursorPageOptions {
  cursor?: string | null;
  limit: number;
}

export interface PhotoCursorPage {
  items: GalleryPhoto[];
  nextCursor: string | null;
}

export interface GalleryRepository {
  findById(id: string): Promise<Gallery | null>;
  listPublic(): Promise<Gallery[]>;
  listAll(): Promise<Gallery[]>;
  countPhotos(galleryId: string): Promise<number>;
  countVideos(galleryId: string): Promise<number>;
  findPhotoById(photoId: string): Promise<GalleryPhoto | null>;
  findPhotosByGalleryId(
    galleryId: string,
    photoIds?: readonly string[],
  ): Promise<GalleryPhoto[]>;
  listPhotos(
    galleryId: string,
    options: PhotoCursorPageOptions,
  ): Promise<PhotoCursorPage>;
  save(gallery: Gallery): Promise<void>;
  savePhotos(photos: readonly GalleryPhoto[]): Promise<void>;
  deletePhotos(galleryId: string, photoIds: readonly string[]): Promise<boolean>;
  deleteGallery(galleryId: string): Promise<boolean>;
  markPhotosSelected(galleryId: string, photoIds: readonly string[]): Promise<void>;
  countIncludedPhotos(galleryId: string): Promise<number>;
  countIncludedVideos(galleryId: string): Promise<number>;
  grantIncludedPhotos(galleryId: string, photoIds: readonly string[]): Promise<boolean>;
  reservePhotos(galleryId: string, photoIds: readonly string[], orderId: string): Promise<boolean>;
  confirmPhotoPurchase(galleryId: string | null, photoIds: readonly string[], orderId: string): Promise<boolean>;
  releaseOrderPhotos(orderId: string): Promise<void>;
}
