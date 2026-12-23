import type { Gallery } from "@/domain/entities/gallery";
import type { GalleryPhoto } from "@/domain/entities/gallery-photo";

export interface PhotoCursorPageOptions {
  cursor?: string | null;
  limit: number;
  /** Pesquisa somente mídias pagas com entrega vigente em álbum privado encerrado. */
  delivery?: { closedAt: Date; now: Date };
}

export interface PhotoCursorPage {
  items: GalleryPhoto[];
  nextCursor: string | null;
}

export type GalleryDeletionResult =
  | { status: "deleted"; title: string; removedPhotoCount: number }
  | { status: "gallery-not-found" | "media-not-found" | "conflict" };

export type GalleryArchiveOptions = {
  now: Date;
  dryRun: boolean;
  expiredOnly?: boolean;
  confirmedOrderCount?: number;
};

export type GalleryArchiveResult =
  | { status: "archived"; title: string; linkedOrderCount: number; removedPhotoCount: number; retainedPhotoCount: number; newlyArchived: boolean }
  | { status: "gallery-not-found" | "confirmation-required" | "not-expired" };

export interface GalleryRepository {
  findById(id: string, lock?: "for-purchase"): Promise<Gallery | null>;
  listPublic(now: Date): Promise<Gallery[]>;
  hasPublishedPrivateAlbums(now: Date): Promise<boolean>;
  findFirstPhotosByGalleryIds(galleryIds: readonly string[]): Promise<GalleryPhoto[]>;
  listAll(): Promise<Gallery[]>;
  countPhotos(galleryId: string): Promise<number>;
  countVideos(galleryId: string): Promise<number>;
  findPhotoById(photoId: string): Promise<GalleryPhoto | null>;
  findPhotosByIds(photoIds: readonly string[]): Promise<GalleryPhoto[]>;
  findPhotosByGalleryId(
    galleryId: string,
    photoIds?: readonly string[],
  ): Promise<GalleryPhoto[]>;
  listPhotos(
    galleryId: string,
    options: PhotoCursorPageOptions,
  ): Promise<PhotoCursorPage>;
  save(gallery: Gallery): Promise<void>;
  savePhotos(photos: readonly GalleryPhoto[], uploadExpiresAt?: Date): Promise<void>;
  savePhotoPreviews(
    galleryId: string,
    previews: readonly { id: string; originalKey: string; previewKey: string }[],
    now: Date,
  ): Promise<number>;
  // Both operations enqueue object keys in the same transaction as the deletion.
  deletePhotos(galleryId: string, photoIds: readonly string[]): Promise<GalleryDeletionResult>;
  archiveGallery(galleryId: string, options: GalleryArchiveOptions): Promise<GalleryArchiveResult>;
  listGalleryCleanupIds(now: Date): Promise<string[]>;
  listPendingMediaCleanup(galleryId: string, now?: Date): Promise<string[]>;
  acknowledgeMediaCleanup(galleryId: string, keys: readonly string[]): Promise<void>;
  markPhotosSelected(galleryId: string, photoIds: readonly string[]): Promise<void>;
  countIncludedPhotos(galleryId: string): Promise<number>;
  countIncludedVideos(galleryId: string): Promise<number>;
  grantIncludedPhotos(galleryId: string, photoIds: readonly string[]): Promise<boolean>;
  reservePhotos(galleryId: string, photoIds: readonly string[], orderId: string): Promise<boolean>;
  /** Sem álbum único, confirma apenas as mídias reservadas pelo próprio pedido. */
  confirmPhotoPurchase(galleryId: string | null, photoIds: readonly string[], orderId: string): Promise<boolean>;
  releaseOrderPhotos(orderId: string): Promise<void>;
}
