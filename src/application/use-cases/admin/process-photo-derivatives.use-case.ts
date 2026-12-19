import {
  processPhotoDerivativesInputSchema,
  processPhotoDerivativesOutputSchema,
  type ProcessPhotoDerivativesOutput,
} from "@/application/dtos/admin";
import { InvalidUploadError, NotFoundError } from "@/application/errors/application-error";
import { MAX_PHOTOS_PER_UPLOAD_BATCH } from "@/application/shared/photo-upload-limits";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { WatermarkPort } from "@/application/ports/watermark.port";

const DEFAULT_WATERMARK = "Mariana Olivas Fotografias";

export interface ProcessPhotoDerivativesDeps {
  galleries: GalleryRepository;
  watermark: WatermarkPort;
  logger: LoggerPort;
}

export class ProcessPhotoDerivativesUseCase {
  constructor(private readonly deps: ProcessPhotoDerivativesDeps) {}

  async execute(rawInput: unknown): Promise<ProcessPhotoDerivativesOutput> {
    const input = processPhotoDerivativesInputSchema.parse(rawInput);

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }

    const photos = input.photoIds
      ? await this.deps.galleries.findPhotosByGalleryId(gallery.id, input.photoIds)
      : (await this.deps.galleries.listPhotos(gallery.id, {
          limit: MAX_PHOTOS_PER_UPLOAD_BATCH + 1,
        })).items;
    if (input.photoIds && photos.length !== input.photoIds.length) {
      throw new NotFoundError("Foto");
    }
    if (photos.length > MAX_PHOTOS_PER_UPLOAD_BATCH) {
      throw new InvalidUploadError(`Informe os IDs de até ${MAX_PHOTOS_PER_UPLOAD_BATCH} fotos por lote de prévias.`);
    }

    let processed = 0;
    let skipped = 0;
    const failed: ProcessPhotoDerivativesOutput["failed"] = [];
    const updated = [];

    for (const photo of photos) {
      if (photo.mediaType === GalleryMediaType.VIDEO || photo.previewKey) {
        skipped += 1;
        continue;
      }
      try {
        const outputKey = `galleries/${gallery.id}/previews/${photo.id}.jpg`;
        await this.deps.watermark.applyWatermark({
          sourceKey: photo.originalKey,
          outputKey,
          text: input.watermarkText ?? DEFAULT_WATERMARK,
        });
        photo.attachPreview(outputKey);
        updated.push(photo);
        processed += 1;
      } catch (error) {
        failed.push({
          photoId: photo.id,
          reason: error instanceof InvalidUploadError
            ? error.message
            : "Não foi possível gerar a prévia.",
        });
      }
    }

    if (updated.length > 0) {
      await this.deps.galleries.savePhotos(updated);
    }

    this.deps.logger.info(
      "admin.photo-derivatives.processed",
      sanitizeLogContext({
        galleryId: gallery.id,
        processed,
        skipped,
        failed: failed.length,
      }),
    );

    return processPhotoDerivativesOutputSchema.parse({
      galleryId: gallery.id,
      processed,
      skipped,
      failed,
    });
  }
}
