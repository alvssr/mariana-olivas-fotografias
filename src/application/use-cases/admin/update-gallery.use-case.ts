import {
  updateGalleryInputSchema,
  updateGalleryOutputSchema,
  type UpdateGalleryOutput,
} from "@/application/dtos/admin";
import { NotFoundError } from "@/application/errors/application-error";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Money } from "@/domain/value-objects/money";

export interface UpdateGalleryDeps {
  galleries: GalleryRepository;
  hasher: HasherPort;
  logger: LoggerPort;
}

export class UpdateGalleryUseCase {
  constructor(private readonly deps: UpdateGalleryDeps) {}

  async execute(rawInput: unknown): Promise<UpdateGalleryOutput> {
    const input = updateGalleryInputSchema.parse(rawInput);
    const gallery = await this.deps.galleries.findById(input.galleryId);
    if (!gallery) {
      throw new NotFoundError("Galeria");
    }

    const nextType = input.type ?? gallery.type;
    const pinHash =
      input.pin !== undefined && nextType === GalleryType.PRIVATE
        ? await this.deps.hasher.hash(input.pin)
        : undefined;

    gallery.updateDetails({
      title: input.title,
      type: input.type,
      pinHash,
      includedPhotos: input.includedPhotos,
      discountPercent: input.discountPercent,
      extraPhotoUnitPrice:
        input.extraPhotoUnitPriceCents !== undefined
          ? Money.fromCents(input.extraPhotoUnitPriceCents)
          : undefined,
    });
    await this.deps.galleries.save(gallery);

    this.deps.logger.info(
      "admin.gallery.updated",
      sanitizeLogContext({
        galleryId: gallery.id,
        type: gallery.type,
      }),
    );

    return updateGalleryOutputSchema.parse({
      id: gallery.id,
      title: gallery.title,
      type: gallery.type,
      status: gallery.status,
      isPrivate: gallery.isPrivate,
      includedPhotos: gallery.includedPhotos,
      discountPercent: gallery.discountPercent,
      extraPhotoUnitPriceCents: gallery.extraPhotoUnitPrice.toCents(),
      createdAt: gallery.createdAt.toISOString(),
    });
  }
}
