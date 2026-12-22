import {
  updateGalleryInputSchema,
  updateGalleryOutputSchema,
  type UpdateGalleryOutput,
} from "@/application/dtos/admin";
import { NotFoundError } from "@/application/errors/application-error";
import { BusinessRuleError } from "@/domain/errors/domain-error";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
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

    if (typeof input.coverPhotoId === "string") {
      const cover = await this.deps.galleries.findPhotoById(input.coverPhotoId);
      if (
        !cover ||
        cover.galleryId !== gallery.id ||
        cover.mediaType !== GalleryMediaType.PHOTO
      ) {
        throw new BusinessRuleError("A capa deve ser uma foto desta galeria.");
      }
    }

    gallery.updateDetails({
      title: input.title,
      type: input.type,
      pinHash,
      includedPhotos: input.includedPhotos,
      includedVideos: input.includedVideos,
      discountMinQuantity: input.discountMinQuantity,
      discountPercent: input.discountPercent,
      photoPrice:
        input.photoPriceCents !== undefined || input.extraPhotoUnitPriceCents !== undefined
          ? Money.fromCents(input.photoPriceCents ?? input.extraPhotoUnitPriceCents!)
          : undefined,
      videoPrice:
        input.videoPriceCents !== undefined
          ? Money.fromCents(input.videoPriceCents)
          : undefined,
      coverPhotoId: input.coverPhotoId,
      expiresAt: input.expiresAt,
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
      includedVideos: gallery.includedVideos,
      discountMinQuantity: gallery.discountMinQuantity,
      discountPercent: gallery.discountPercent,
      photoPriceCents: gallery.photoPrice.toCents(),
      videoPriceCents: gallery.videoPrice.toCents(),
      coverPhotoId: gallery.coverPhotoId,
      extraPhotoUnitPriceCents: gallery.photoPrice.toCents(),
      createdAt: gallery.createdAt.toISOString(),
      expiresAt: gallery.expiresAt?.toISOString() ?? null,
    });
  }
}
