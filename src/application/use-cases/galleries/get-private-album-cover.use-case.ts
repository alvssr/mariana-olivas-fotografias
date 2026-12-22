import { idSchema } from "@/application/dtos/common";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { StoragePort } from "@/application/ports/storage.port";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryStatus } from "@/domain/enums/gallery-status";

const COVER_TTL_SECONDS = 300;

/** Libera somente a capa derivada do álbum privado apontado pelo link de acesso. */
export class GetPrivateAlbumCoverUseCase {
  constructor(private readonly deps: {
    galleries: GalleryRepository;
    storage: StoragePort;
    now?: () => Date;
  }) {}

  async execute(rawGalleryId: unknown): Promise<string | null> {
    const galleryId = idSchema.safeParse(rawGalleryId);
    if (!galleryId.success) return null;

    const gallery = await this.deps.galleries.findById(galleryId.data);
    if (!gallery?.isPrivate || !gallery.pinHash || !gallery.coverPhotoId ||
        (gallery.status !== GalleryStatus.READY && gallery.status !== GalleryStatus.DELIVERED)) {
      return null;
    }
    const cover = await this.deps.galleries.findPhotoById(gallery.coverPhotoId);
    if (!cover?.previewKey || cover.galleryId !== gallery.id ||
        cover.mediaType !== GalleryMediaType.PHOTO || cover.previewKey === cover.originalKey) {
      return null;
    }

    const expiresInSeconds = Math.min(COVER_TTL_SECONDS, gallery.availableSeconds(this.deps.now?.() ?? new Date()));
    if (expiresInSeconds <= 0) return null;
    const signed = await this.deps.storage.createDownloadUrl({ key: cover.previewKey, expiresInSeconds });
    return signed.url;
  }
}
