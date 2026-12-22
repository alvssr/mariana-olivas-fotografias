import { quotePhoneSchema } from "./quotes";
import { Phone } from "@/domain/value-objects/phone";
import { z } from "zod";
import {
  cursorSchema,
  downloadTokenSchema,
  idSchema,
  idempotencyKeySchema,
  optionalIdSchema,
} from "./common";
import { paymentMethodSchema } from "./proposals";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";

export const galleryPinSchema = z
  .string()
  .regex(/^(?:[0-9]{4,5}|[a-zA-Z0-9]{6,})$/, "Informe o PIN enviado pelo estúdio.");

export const unlockGalleryInputSchema = z.object({
  galleryId: idSchema,
  pin: galleryPinSchema,
  clientKey: z.string().trim().min(1).max(200),
});

export const unlockGalleryByEventInputSchema = unlockGalleryInputSchema
  .omit({ galleryId: true, clientKey: true })
  .extend({ eventName: idSchema });

export type UnlockGalleryInput = z.infer<typeof unlockGalleryInputSchema>;

export const unlockGalleryOutputSchema = z.object({
  galleryId: z.string(),
  unlocked: z.literal(true),
  remainingAttempts: z.number().int().nonnegative(),
});

export type UnlockGalleryOutput = z.infer<typeof unlockGalleryOutputSchema>;

export const getGalleryDetailsInputSchema = z.object({
  galleryId: idSchema,
  pin: galleryPinSchema.optional(),
  cursor: cursorSchema,
  limit: z.coerce.number().int().min(1).max(100).default(100),
});

export type GetGalleryDetailsInput = z.infer<
  typeof getGalleryDetailsInputSchema
>;

export const galleryDetailsPhotoSchema = z.object({
  photoId: z.string(),
  mediaType: z.enum(GalleryMediaType).default(GalleryMediaType.PHOTO),
  fileName: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  displayOrder: z.number().int(),
  previewUrl: z.url().nullable(),
  previewExpiresAt: z.iso.datetime().nullable(),
  selected: z.boolean(),
  paid: z.boolean(),
  includedInPackage: z.boolean(),
  reserved: z.boolean(),
});

export type GalleryDetailsPhoto = z.infer<typeof galleryDetailsPhotoSchema>;

export const getGalleryDetailsOutputSchema = z.object({
  galleryId: z.string(),
  title: z.string(),
  type: z.string(),
  status: z.string(),
  isPrivate: z.boolean(),
  deliveryOnly: z.boolean().optional(),
  includedPhotos: z.number().int().nonnegative(),
  remainingIncludedPhotos: z.number().int().nonnegative(),
  includedVideos: z.number().int().nonnegative().default(0),
  remainingIncludedVideos: z.number().int().nonnegative().default(0),
  photoPriceCents: z.number().int().nonnegative().default(0),
  videoPriceCents: z.number().int().nonnegative().default(0),
  discountMinQuantity: z.number().int().nonnegative().default(0),
  discountPercent: z.number().int().min(0).max(99).default(0),
  extraPhotoUnitPriceCents: z.number().int().nonnegative(),
  items: z.array(galleryDetailsPhotoSchema),
  nextCursor: z.string().nullable(),
});

export type GetGalleryDetailsOutput = z.infer<
  typeof getGalleryDetailsOutputSchema
>;

export const finalizeSelectionCheckoutInputSchema = z.object({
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
  paymentMethod: paymentMethodSchema,
  phone: quotePhoneSchema.transform((value) => Phone.create(value).value).optional(),
  cpfCnpj: z.string().regex(/^(?:\d{11}|\d{14})$/).optional(),
  clientEmail: z.email().optional(),
});

export type FinalizeSelectionCheckoutInput = z.infer<
  typeof finalizeSelectionCheckoutInputSchema
>;

export const finalizeSelectionCheckoutOutputSchema = z.object({
  galleryId: z.string(),
  selectedPhotos: z.number().int(),
  includedPhotos: z.number().int(),
  extraPhotos: z.number().int(),
  selectedVideos: z.number().int().default(0),
  includedVideos: z.number().int().default(0),
  extraVideos: z.number().int().default(0),
  amountCents: z.number().int(),
  requiresPayment: z.boolean(),
  orderId: z.string().nullable(),
  transactionId: z.string().nullable(),
  externalId: z.string().nullable(),
  checkoutUrl: z.string().optional(),
  duplicate: z.boolean(),
});

export type FinalizeSelectionCheckoutOutput = z.infer<
  typeof finalizeSelectionCheckoutOutputSchema
>;

export const requestOriginalDownloadInputSchema = z.object({
  galleryId: idSchema,
  photoId: idSchema,
  orderId: optionalIdSchema,
  downloadToken: downloadTokenSchema.optional(),
  pin: galleryPinSchema.optional(),
});

export type RequestOriginalDownloadInput = z.infer<
  typeof requestOriginalDownloadInputSchema
>;

export const requestOriginalDownloadOutputSchema = z.object({
  url: z.url(),
  fileName: z.string().optional(),
  expiresAt: z.iso.datetime(),
  expiresInSeconds: z.number().int().positive(),
});

export type RequestOriginalDownloadOutput = z.infer<
  typeof requestOriginalDownloadOutputSchema
>;
