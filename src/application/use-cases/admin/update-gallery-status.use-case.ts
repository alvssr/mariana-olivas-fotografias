import {
  updateGalleryStatusInputSchema,
  updateGalleryStatusOutputSchema,
  type UpdateGalleryStatusOutput,
} from "@/application/dtos/admin";
import { NotFoundError } from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import type { Gallery } from "@/domain/entities/gallery";

export interface UpdateGalleryStatusDeps {
  galleries: GalleryRepository;
  logger: LoggerPort;
  now?: () => Date;
}

export class UpdateGalleryStatusUseCase {
  constructor(private readonly deps: UpdateGalleryStatusDeps) {}

  async execute(rawInput: unknown): Promise<UpdateGalleryStatusOutput> {
    const input = updateGalleryStatusInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();

    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }

    if (gallery.status !== input.status) {
      this.advanceTo(gallery, input.status, now);
      await this.deps.galleries.save(gallery);
    }

    this.deps.logger.info(
      "admin.gallery.status-updated",
      sanitizeLogContext({
        galleryId: gallery.id,
        status: gallery.status,
      }),
    );

    return updateGalleryStatusOutputSchema.parse({
      id: gallery.id,
      status: gallery.status,
      deliveredAt: gallery.deliveredAt?.toISOString() ?? null,
      updatedAt: now.toISOString(),
    });
  }

  private advanceTo(gallery: Gallery, target: GalleryStatus, now: Date): void {
    if (target === GalleryStatus.PROCESSING) {
      gallery.startProcessing();
      return;
    }

    if (target === GalleryStatus.READY) {
      if (gallery.status === GalleryStatus.DRAFT) {
        gallery.startProcessing();
      }
      gallery.markReady();
      return;
    }

    if (gallery.status === GalleryStatus.DRAFT) {
      gallery.startProcessing();
    }
    if (gallery.status === GalleryStatus.PROCESSING) {
      gallery.markReady();
    }
    gallery.deliver(now);
  }
}
