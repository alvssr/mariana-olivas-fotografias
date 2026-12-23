import {
  processPhotoDerivativesInputSchema,
  processPhotoDerivativesOutputSchema,
  type ProcessPhotoDerivativesInput,
  type ProcessPhotoDerivativesOutput,
} from "@/application/dtos/admin";
import { InvalidUploadError, NotFoundError } from "@/application/errors/application-error";
import { MAX_PHOTOS_PER_UPLOAD_BATCH } from "@/application/shared/photo-upload-limits";
import { generateId } from "@/application/shared/id";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { WatermarkPort } from "@/application/ports/watermark.port";

// shortcut: processing runs within one HTTP request; use a background job if batches outgrow the route timeout.
const DERIVATIVE_BATCH_SIZE = 5;

export interface ProcessPhotoDerivativesDeps {
  unitOfWork: UnitOfWorkPort;
  watermark: WatermarkPort;
  logger: LoggerPort;
  now?: () => Date;
}

export class ProcessPhotoDerivativesUseCase {
  constructor(private readonly deps: ProcessPhotoDerivativesDeps) {}

  async execute(rawInput: unknown): Promise<ProcessPhotoDerivativesOutput> {
    const input = processPhotoDerivativesInputSchema.parse(rawInput);
    const { gallery, photos } = await this.load(input);

    let processed = 0;
    let skipped = 0;
    const failed: ProcessPhotoDerivativesOutput["failed"] = [];

    for (let start = 0; start < photos.length; start += DERIVATIVE_BATCH_SIZE) {
      const batch = photos.slice(start, start + DERIVATIVE_BATCH_SIZE);
      const previews: { id: string; originalKey: string; previewKey: string }[] = [];
      for (const photo of batch) {
        if (photo.mediaType === GalleryMediaType.VIDEO || photo.previewKey) {
          skipped += 1;
          continue;
        }
        try {
          const outputKey = `galleries/${gallery.id}/previews/${photo.id}-${generateId()}.jpg`;
          await this.deps.watermark.applyWatermark({
            sourceKey: photo.originalKey,
            outputKey,
          });
          previews.push({ id: photo.id, originalKey: photo.originalKey, previewKey: outputKey });
        } catch (error) {
          failed.push({
            photoId: photo.id,
            reason: error instanceof InvalidUploadError
              ? error.message
              : "Não foi possível gerar a prévia.",
          });
        }
      }
      if (previews.length > 0) {
        const saved = await this.deps.unitOfWork.run(({ galleries }) =>
          galleries.savePhotoPreviews(gallery.id, previews, this.deps.now?.() ?? new Date()),
        );
        processed += saved;
        skipped += previews.length - saved;
      }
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

  private async load(input: ProcessPhotoDerivativesInput) {
    return this.deps.unitOfWork.run(async ({ galleries }) => {
      const gallery = await galleries.findById(input.galleryId, "for-purchase");
      if (!gallery) {
        throw new NotFoundError("Galeria");
      }
      gallery.assertNotExpired(this.deps.now?.());

      const photos = input.photoIds
        ? await galleries.findPhotosByGalleryId(gallery.id, input.photoIds)
        : (await galleries.listPhotos(gallery.id, {
            limit: MAX_PHOTOS_PER_UPLOAD_BATCH + 1,
          })).items;
      if (input.photoIds && photos.length !== input.photoIds.length) {
        throw new NotFoundError("Foto");
      }
      if (photos.length > MAX_PHOTOS_PER_UPLOAD_BATCH) {
        throw new InvalidUploadError(`Informe os IDs de até ${MAX_PHOTOS_PER_UPLOAD_BATCH} fotos por lote de prévias.`);
      }
      return { gallery, photos };
    });
  }
}
