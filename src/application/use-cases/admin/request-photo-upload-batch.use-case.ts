import { GalleryPhoto } from "@/domain/entities/gallery-photo";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryType } from "@/domain/enums/gallery-type";
import {
  requestPhotoUploadBatchInputSchema,
  requestPhotoUploadBatchOutputSchema,
  type RequestPhotoUploadBatchOutput,
} from "@/application/dtos/admin";
import {
  InvalidUploadError,
  NotFoundError,
} from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { StoragePort } from "@/application/ports/storage.port";
import { generateId } from "@/application/shared/id";

const UPLOAD_TTL_SECONDS = 600;
const PHOTO_EXTENSIONS = /\.(jpe?g|png|webp)$/i;
const VIDEO_EXTENSIONS = /\.(mp4|mov|webm)$/i;

function safeFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? raw;
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, "_");
  if (cleaned.length === 0 || cleaned.startsWith(".")) {
    throw new InvalidUploadError("Nome de arquivo inválido.");
  }
  return cleaned;
}

export interface RequestPhotoUploadBatchDeps {
  galleries: GalleryRepository;
  unitOfWork: UnitOfWorkPort;
  storage: StoragePort;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

export class RequestPhotoUploadBatchUseCase {
  constructor(private readonly deps: RequestPhotoUploadBatchDeps) {}

  async execute(rawInput: unknown): Promise<RequestPhotoUploadBatchOutput> {
    const input = requestPhotoUploadBatchInputSchema.parse(rawInput);
    const idFactory = this.deps.idFactory ?? generateId;

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }
    gallery.assertNotExpired(this.deps.now?.());

    const photos: GalleryPhoto[] = [];
    const uploads: RequestPhotoUploadBatchOutput["uploads"] = [];

    for (const file of input.files) {
      const mediaType = file.mediaType ?? (
        file.contentType.startsWith("video/")
          ? GalleryMediaType.VIDEO
          : GalleryMediaType.PHOTO
      );
      const fileName = safeFileName(file.fileName);
      const supportedPhoto = mediaType === GalleryMediaType.PHOTO &&
        ["image/jpeg", "image/png", "image/webp"].includes(file.contentType) &&
        PHOTO_EXTENSIONS.test(fileName);
      const supportedVideo = mediaType === GalleryMediaType.VIDEO &&
        gallery.type === GalleryType.PRIVATE &&
        ["video/mp4", "video/quicktime", "video/webm"].includes(file.contentType) &&
        VIDEO_EXTENSIONS.test(fileName);
      if (!supportedPhoto && !supportedVideo) {
        throw new InvalidUploadError(
          `Formato de mídia não suportado para ${file.fileName}.`,
        );
      }

      const photoId = idFactory("photo");
      const key = `galleries/${gallery.id}/originals/${photoId}-${fileName}`;
      // Only derivative processing attaches a preview and makes a public photo purchasable.
      const photo = GalleryPhoto.create({
        id: photoId,
        galleryId: gallery.id,
        fileName,
        mediaType,
        originalKey: key,
        width: file.width,
        height: file.height,
      });
      photos.push(photo);

      const signed = await this.deps.storage.createUploadUrl({
        key,
        contentType: file.contentType,
        expiresInSeconds: UPLOAD_TTL_SECONDS,
      });
      uploads.push({
        photoId,
        mediaType,
        fileName,
        key,
        uploadUrl: signed.url,
        expiresAt: signed.expiresAt.toISOString(),
      });
    }

    await this.deps.unitOfWork.run(async ({ galleries }) => {
      const current = await galleries.findById(gallery.id, "for-purchase");
      if (!current) throw new NotFoundError("Galeria");
      current.assertNotExpired(this.deps.now?.());
      if (current.type !== gallery.type) throw new InvalidUploadError("A configuração do álbum mudou.");
      const lastExpiration = new Date(Math.max(...uploads.map(({ expiresAt }) => Date.parse(expiresAt))));
      await galleries.savePhotos(photos, lastExpiration);
    });

    this.deps.logger.info(
      "admin.photo-upload.batch-requested",
      sanitizeLogContext({
        galleryId: gallery.id,
        count: photos.length,
      }),
    );

    return requestPhotoUploadBatchOutputSchema.parse({
      galleryId: gallery.id,
      uploads,
    });
  }
}
