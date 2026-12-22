import { Gallery } from "@/domain/entities/gallery";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Money } from "@/domain/value-objects/money";
import {
  createGalleryInputSchema,
  createGalleryOutputSchema,
  type CreateGalleryOutput,
} from "@/application/dtos/admin";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import type { HasherPort } from "@/application/ports/hasher.port";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import { generateId } from "@/application/shared/id";

export interface CreateGalleryDeps {
  galleries: GalleryRepository;
  hasher: HasherPort;
  logger: LoggerPort;
  idFactory?: () => string;
}

export class CreateGalleryUseCase {
  constructor(private readonly deps: CreateGalleryDeps) {}

  async execute(rawInput: unknown): Promise<CreateGalleryOutput> {
    const input = createGalleryInputSchema.parse(rawInput);
    const idFactory = this.deps.idFactory ?? generateId;
    const pinHash =
      input.type === GalleryType.PRIVATE && input.pin
        ? await this.deps.hasher.hash(input.pin)
        : undefined;
    const includedPhotos =
      input.type === GalleryType.PUBLIC_EVENT
        ? 0
        : (input.includedPhotos ?? 0);
    const includedVideos =
      input.type === GalleryType.PUBLIC_EVENT
        ? 0
        : (input.includedVideos ?? 0);
    const photoPriceCents = input.photoPriceCents ?? input.extraPhotoUnitPriceCents ?? 0;

    const gallery = Gallery.create({
      id: idFactory("gallery"),
      type: input.type,
      title: input.title,
      expiresAt: input.expiresAt ?? undefined,
      pinHash,
      includedPhotos,
      includedVideos,
      discountMinQuantity: input.discountMinQuantity ?? 0,
      discountPercent: input.discountPercent,
      photoPrice: Money.fromCents(photoPriceCents),
      videoPrice: Money.fromCents(input.videoPriceCents ?? 0),
    });

    await this.deps.galleries.save(gallery);

    this.deps.logger.info(
      "admin.gallery.created",
      sanitizeLogContext({
        galleryId: gallery.id,
        type: gallery.type,
      }),
    );

    return createGalleryOutputSchema.parse({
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
