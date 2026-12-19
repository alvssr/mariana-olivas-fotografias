import { quotePhoneSchema } from "./quotes";
import { Phone } from "@/domain/value-objects/phone";
import { z } from "zod";
import {
  downloadTokenSchema,
  idSchema,
  idempotencyKeySchema,
  paginationInputSchema,
} from "./common";
import { paymentMethodSchema } from "./proposals";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";

export const listPublicGalleryPhotosInputSchema = z
  .object({ galleryId: idSchema })
  .merge(paginationInputSchema);

export type ListPublicGalleryPhotosInput = z.infer<
  typeof listPublicGalleryPhotosInputSchema
>;

export const publicGalleryPhotoSchema = z.object({
  photoId: z.string(),
  mediaType: z.enum(GalleryMediaType).default(GalleryMediaType.PHOTO),
  fileName: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  displayOrder: z.number().int(),
  previewUrl: z.url().nullable(),
  previewExpiresAt: z.iso.datetime().nullable(),
});

export type PublicGalleryPhoto = z.infer<typeof publicGalleryPhotoSchema>;

export const listPublicGalleryPhotosOutputSchema = z.object({
  galleryId: z.string(),
  galleryTitle: z.string(),
  items: z.array(publicGalleryPhotoSchema),
  nextCursor: z.string().nullable(),
});

export type ListPublicGalleryPhotosOutput = z.infer<
  typeof listPublicGalleryPhotosOutputSchema
>;

export const purchasePublicPhotosInputSchema = z.object({
  galleryId: idSchema,
  photoIds: z
    .array(idSchema)
    .min(1, "Selecione ao menos uma foto.")
    .max(500)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Não envie fotos duplicadas.",
    ),
  idempotencyKey: idempotencyKeySchema,
  downloadToken: downloadTokenSchema,
  paymentMethod: paymentMethodSchema,
  phone: quotePhoneSchema.transform((value) => Phone.create(value).value).optional(),
  cpfCnpj: z.string().regex(/^(?:\d{11}|\d{14})$/).optional(),
  clientEmail: z.email().optional(),
});

export type PurchasePublicPhotosInput = z.infer<
  typeof purchasePublicPhotosInputSchema
>;

export const purchasePublicPhotosOutputSchema = z.object({
  galleryId: z.string(),
  photoCount: z.number().int().positive(),
  amountCents: z.number().int().positive(),
  transactionId: z.string(),
  externalId: z.string(),
  checkoutUrl: z.string().optional(),
  duplicate: z.boolean(),
});

export type PurchasePublicPhotosOutput = z.infer<
  typeof purchasePublicPhotosOutputSchema
>;

export const publicGallerySummarySchema = z.object({
  isPrivate: z.literal(false).optional(),
  galleryId: z.string(),
  title: z.string(),
  status: z.string(),
  extraPhotoUnitPriceCents: z.number().int().nonnegative(),
  photoPriceCents: z.number().int().nonnegative().default(0),
  discountMinQuantity: z.number().int().nonnegative().default(0),
  discountPercent: z.number().int().min(0).max(99).default(0),
  createdAt: z.iso.datetime(),
  coverPreviewUrl: z.url().nullable(),
  coverPreviewExpiresAt: z.iso.datetime().nullable(),
});

export type PublicGallerySummary = z.infer<typeof publicGallerySummarySchema>;

const privateGalleryCardSchema = z.object({
  isPrivate: z.literal(true),
  galleryId: z.string(),
  title: z.string(),
  coverUrl: z.url().nullable(),
});

export const listPublicGalleriesOutputSchema = z.object({
  items: z.array(z.union([privateGalleryCardSchema, publicGallerySummarySchema])),
});

export type ListPublicGalleriesOutput = z.infer<
  typeof listPublicGalleriesOutputSchema
>;
