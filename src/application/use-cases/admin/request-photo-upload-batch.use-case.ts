import { GalleryPhoto } from "@/domain/entities/gallery-photo";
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
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { StoragePort } from "@/application/ports/storage.port";
import { generateId } from "@/application/shared/id";

const UPLOAD_TTL_SECONDS = 600;
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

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
  storage: StoragePort;
  logger: LoggerPort;
  idFactory?: () => string;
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

    const photos: GalleryPhoto[] = [];
    const uploads: RequestPhotoUploadBatchOutput["uploads"] = [];

    for (const file of input.files) {
      if (!file.contentType.startsWith("image/")) {
        throw new InvalidUploadError(
          `Tipo de conteúdo inválido para ${file.fileName}.`,
        );
      }
      const fileName = safeFileName(file.fileName);
      if (!ALLOWED_EXTENSIONS.test(fileName)) {
        throw new InvalidUploadError(
          `Extensão não suportada para ${file.fileName}.`,
        );
      }

      const photoId = idFactory("photo");
      const key = `galleries/${gallery.id}/originals/${photoId}-${fileName}`;
      const photo = GalleryPhoto.create({
        id: photoId,
        galleryId: gallery.id,
        fileName,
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
        fileName,
        key,
        uploadUrl: signed.url,
        expiresAt: signed.expiresAt.toISOString(),
      });
    }

    await this.deps.galleries.savePhotos(photos);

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
