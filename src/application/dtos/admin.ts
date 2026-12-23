import { z } from "zod";
import { MAX_PHOTOS_PER_UPLOAD_BATCH, MAX_PHOTO_UPLOAD_BYTES } from "@/application/shared/photo-upload-limits";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryMediaType } from "@/domain/enums/gallery-media-type";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import { dateInputSchema, eventTimeSchema, idSchema } from "./common";
import { GalleryPin } from "@/domain/value-objects/gallery-pin";

const newPinSchema = z.string().refine(GalleryPin.isValid, "Use 6 ou mais caracteres alfanuméricos, evitando repetições e sequências.");
import { quoteRequestStatusSchema } from "./quotes";

export const financialDashboardInputSchema = z
  .object({
    from: dateInputSchema.optional(),
    to: dateInputSchema.optional(),
    format: z.enum(["json", "csv"]).default("json"),
    status: z.enum(TransactionStatus).optional(),
    method: z.enum(PaymentMethod).optional(),
    origin: z.enum(OrderType).optional(),
  })
  .refine(
    (value) =>
      !value.from || !value.to || value.from.getTime() <= value.to.getTime(),
    { message: "Período inválido: data inicial após a final." },
  );

export type FinancialDashboardInput = z.infer<
  typeof financialDashboardInputSchema
>;

export const revenueByOriginSchema = z.object({
  origin: z.enum(OrderType),
  orders: z.number().int().nonnegative(),
  grossCents: z.number().int().nonnegative(),
});

export type RevenueByOrigin = z.infer<typeof revenueByOriginSchema>;

export const monthlyNetRevenueSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  netCents: z.number().int(),
  netFormatted: z.string(),
});

export type MonthlyNetRevenue = z.infer<typeof monthlyNetRevenueSchema>;

export const statementEntrySchema = z.object({
  id: z.string(),
  orderId: z.string(),
  createdAt: z.iso.datetime(),
  origin: z.enum(OrderType).nullable(),
  method: z.enum(PaymentMethod),
  status: z.enum(TransactionStatus),
  disputed: z.boolean(),
  canOverrideStatus: z.boolean(),
  amountCents: z.number().int(),
  amountFormatted: z.string(),
  gatewayNetFormatted: z.string().optional(),
});

export type StatementEntry = z.infer<typeof statementEntrySchema>;

export const financialDashboardSchema = z.object({
  period: z.object({
    from: z.iso.datetime().nullable(),
    to: z.iso.datetime().nullable(),
  }),
  grossRevenueCents: z.number().int(),
  grossRevenueFormatted: z.string(),
  refundedCents: z.number().int(),
  refundedFormatted: z.string(),
  netRevenueCents: z.number().int(),
  netRevenueFormatted: z.string(),
  availableBalanceCents: z.number().int(),
  availableBalanceFormatted: z.string(),
  asaasRevenue: z.object({
    grossFormatted: z.string(),
    feesFormatted: z.string(),
    netFormatted: z.string(),
    reportedPayments: z.number().int().nonnegative(),
    missingPayments: z.number().int().nonnegative(),
  }),
  receivableCents: z.number().int(),
  receivableFormatted: z.string(),
  averageTicketCents: z.number().int(),
  averageTicketFormatted: z.string(),
  paidOrders: z.number().int().nonnegative(),
  revenueByOrigin: z.array(revenueByOriginSchema),
  monthlyNetRevenue: z.array(monthlyNetRevenueSchema),
  statementLimit: z.number().int().positive(),
  statementTruncated: z.boolean(),
  statement: z.array(statementEntrySchema),
});

export type FinancialDashboard = z.infer<typeof financialDashboardSchema>;

export const financialDashboardOutputSchema = z.discriminatedUnion("format", [
  z.object({ format: z.literal("json"), dashboard: financialDashboardSchema }),
  z.object({
    format: z.literal("csv"),
    filename: z.string(),
    csv: z.string(),
    truncated: z.boolean(),
    limitReached: z.boolean(),
    limit: z.number().int().positive(),
  }),
]);

export type FinancialDashboardOutput = z.infer<
  typeof financialDashboardOutputSchema
>;

export const requestPhotoUploadBatchInputSchema = z.object({
  galleryId: idSchema,
  files: z
    .array(
      z.object({
        fileName: z.string().trim().min(1).max(255),
        contentType: z.string().trim().min(1).max(100),
        mediaType: z.enum(GalleryMediaType).optional(),
        sizeBytes: z.number().int().positive().max(MAX_PHOTO_UPLOAD_BYTES),
        width: z.number().int().positive().max(100000),
        height: z.number().int().positive().max(100000),
      }),
    )
    .min(1)
    .max(MAX_PHOTOS_PER_UPLOAD_BATCH),
});

export type RequestPhotoUploadBatchInput = z.infer<
  typeof requestPhotoUploadBatchInputSchema
>;

export const photoUploadTicketSchema = z.object({
  photoId: z.string(),
  mediaType: z.enum(GalleryMediaType),
  fileName: z.string(),
  key: z.string(),
  uploadUrl: z.url(),
  expiresAt: z.iso.datetime(),
});

export type PhotoUploadTicket = z.infer<typeof photoUploadTicketSchema>;

export const requestPhotoUploadBatchOutputSchema = z.object({
  galleryId: z.string(),
  uploads: z.array(photoUploadTicketSchema),
});

export type RequestPhotoUploadBatchOutput = z.infer<
  typeof requestPhotoUploadBatchOutputSchema
>;

export const processPhotoDerivativesInputSchema = z.object({
  galleryId: idSchema,
  photoIds: z.array(idSchema).max(MAX_PHOTOS_PER_UPLOAD_BATCH).optional(),
});

export type ProcessPhotoDerivativesInput = z.infer<
  typeof processPhotoDerivativesInputSchema
>;

export const processPhotoDerivativesOutputSchema = z.object({
  galleryId: z.string(),
  processed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  failed: z.array(z.object({ photoId: z.string(), reason: z.string() })),
});

export type ProcessPhotoDerivativesOutput = z.infer<
  typeof processPhotoDerivativesOutputSchema
>;

export const anonymizeCustomerDataInputSchema = z
  .object({
    quoteRequestId: idSchema.optional(),
    email: z.email().optional(),
  })
  .refine((value) => Boolean(value.quoteRequestId || value.email), {
    message: "Informe quoteRequestId ou email do titular.",
  });

export type AnonymizeCustomerDataInput = z.infer<
  typeof anonymizeCustomerDataInputSchema
>;

export const anonymizeCustomerDataOutputSchema = z.object({
  anonymizedQuoteRequests: z.number().int().nonnegative(),
  anonymizedOrders: z.number().int().nonnegative(),
});

export type AnonymizeCustomerDataOutput = z.infer<
  typeof anonymizeCustomerDataOutputSchema
>;

export const adminQuoteRequestSchema = z.object({
  id: z.string(),
  clientName: z.string(),
  email: z.string(),
  phone: z.string(),
  eventType: z.string(),
  eventDate: z.iso.datetime(),
  eventTime: eventTimeSchema.nullish(),
  location: z.string(),
  message: z.string(),
  status: quoteRequestStatusSchema,
  linkedProposalId: z.string().nullable(),
  linkedGalleryId: z.string().nullable().optional(),
  createdAt: z.iso.datetime(),
});

export type AdminQuoteRequest = z.infer<typeof adminQuoteRequestSchema>;

const crmPrivateAlbumSchema = z.object({
  id: idSchema,
  title: z.string(),
  status: z.enum(GalleryStatus),
  hasPin: z.boolean(),
});

export type CrmPrivateAlbum = z.infer<typeof crmPrivateAlbumSchema>;

export const listQuoteRequestsOutputSchema = z.object({
  items: z.array(adminQuoteRequestSchema),
  privateAlbums: z.array(crmPrivateAlbumSchema).default([]),
});

export const linkQuoteAlbumInputSchema = z.object({
  quoteRequestId: idSchema,
  galleryId: idSchema,
});

export type ListQuoteRequestsOutput = z.infer<
  typeof listQuoteRequestsOutputSchema
>;

export const createGalleryInputSchema = z
  .object({
    title: z.string().trim().min(2, "Título muito curto.").max(120),
    type: z.enum(GalleryType),
    includedPhotos: z.coerce.number().int().min(0).max(10000).optional(),
    includedVideos: z.coerce.number().int().min(0).max(10000).optional(),
    discountMinQuantity: z.number().int().min(0).max(10000).optional(),
    discountPercent: z.number().int().min(0).max(99).optional(),
    photoPriceCents: z.coerce.number().int().min(0).max(100_000_000).optional(),
    videoPriceCents: z.coerce.number().int().min(0).max(100_000_000).optional(),
    /** Alias recebido por clientes antigos do painel. */
    extraPhotoUnitPriceCents: z.coerce.number().int().min(0).max(100_000_000).optional(),
    pin: newPinSchema.optional(),
    expiresAt: dateInputSchema.nullable().optional(),
  })
  .refine(
    (value) => value.type !== GalleryType.PRIVATE || Boolean(value.pin),
    { message: "Galeria privada exige PIN de pelo menos 6 caracteres alfanuméricos.", path: ["pin"] },
  )
  .refine(
    (value) => value.type !== GalleryType.PRIVATE || value.includedPhotos !== undefined,
    {
      message: "Galeria privada exige fotos inclusas no pacote.",
      path: ["includedPhotos"],
    },
  )
  .refine(
    (value) => value.photoPriceCents !== undefined || value.extraPhotoUnitPriceCents !== undefined,
    { message: "Informe o preço da foto.", path: ["photoPriceCents"] },
  );

export type CreateGalleryInput = z.infer<typeof createGalleryInputSchema>;

export const createGalleryOutputSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(GalleryType),
  status: z.enum(GalleryStatus),
  isPrivate: z.boolean(),
  includedPhotos: z.number().int().nonnegative(),
  includedVideos: z.number().int().nonnegative().default(0),
  discountMinQuantity: z.number().int().nonnegative().default(0),
  discountPercent: z.number().int().default(0),
  photoPriceCents: z.number().int().nonnegative().default(0),
  videoPriceCents: z.number().int().nonnegative().default(0),
  coverPhotoId: z.string().nullable().default(null),
  /** Alias legada para o preço por foto. */
  extraPhotoUnitPriceCents: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable().optional(),
});

export type CreateGalleryOutput = z.infer<typeof createGalleryOutputSchema>;

export const updateGalleryInputSchema = z
  .object({
    galleryId: idSchema,
    title: z.string().trim().min(2, "Título muito curto.").max(120).optional(),
    type: z.enum(GalleryType).optional(),
    includedPhotos: z.coerce.number().int().min(0).max(10000).optional(),
    includedVideos: z.coerce.number().int().min(0).max(10000).optional(),
    discountMinQuantity: z.number().int().min(0).max(10000).optional(),
    discountPercent: z.number().int().min(0).max(99).optional(),
    photoPriceCents: z.coerce.number().int().min(0).max(100_000_000).optional(),
    videoPriceCents: z.coerce.number().int().min(0).max(100_000_000).optional(),
    /** Alias recebido por clientes antigos do painel. */
    extraPhotoUnitPriceCents: z.coerce.number().int().min(0).max(100_000_000).optional(),
    coverPhotoId: idSchema.nullable().optional(),
    expiresAt: dateInputSchema.nullable().optional(),
    pin: z.preprocess((value) => value === "" ? undefined : value, newPinSchema.optional()),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.type !== undefined ||
      value.includedPhotos !== undefined ||
      value.includedVideos !== undefined ||
      value.discountMinQuantity !== undefined ||
      value.photoPriceCents !== undefined ||
      value.videoPriceCents !== undefined ||
      value.coverPhotoId !== undefined ||
      value.extraPhotoUnitPriceCents !== undefined ||
      value.discountPercent !== undefined ||
      value.expiresAt !== undefined ||
      value.pin !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdateGalleryInput = z.infer<typeof updateGalleryInputSchema>;

export const updateGalleryOutputSchema = createGalleryOutputSchema;

export type UpdateGalleryOutput = z.infer<typeof updateGalleryOutputSchema>;

export const adminGallerySummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.enum(GalleryType),
  status: z.enum(GalleryStatus),
  isPrivate: z.boolean(),
  includedPhotos: z.number().int().nonnegative(),
  includedVideos: z.number().int().nonnegative().default(0),
  discountMinQuantity: z.number().int().nonnegative().default(0),
  discountPercent: z.number().int().default(0),
  photoPriceCents: z.number().int().nonnegative().default(0),
  videoPriceCents: z.number().int().nonnegative().default(0),
  coverPhotoId: z.string().nullable().default(null),
  extraPhotoUnitPriceCents: z.number().int().nonnegative(),
  photoCount: z.number().int().nonnegative(),
  videoCount: z.number().int().nonnegative().default(0),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable().optional(),
});

export type AdminGallerySummary = z.infer<typeof adminGallerySummarySchema>;

export const listAdminGalleriesOutputSchema = z.object({
  items: z.array(adminGallerySummarySchema),
});

export type ListAdminGalleriesOutput = z.infer<
  typeof listAdminGalleriesOutputSchema
>;

export const listAdminGalleryMediaInputSchema = z.object({ galleryId: idSchema });

export const adminGalleryMediaItemSchema = z.object({
  photoId: idSchema,
  mediaType: z.enum(GalleryMediaType),
  fileName: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  previewUrl: z.url().nullable(),
  isCover: z.boolean(),
  paid: z.boolean(),
  includedInPackage: z.boolean(),
  reserved: z.boolean(),
});

export const listAdminGalleryMediaOutputSchema = z.object({
  galleryId: idSchema,
  items: z.array(adminGalleryMediaItemSchema),
});

export type ListAdminGalleryMediaOutput = z.infer<
  typeof listAdminGalleryMediaOutputSchema
>;

export const deleteGalleryMediaInputSchema = z.object({
  galleryId: idSchema,
  photoIds: z.array(idSchema).min(2).max(500).refine(
    (ids) => new Set(ids).size === ids.length,
    "Não envie mídias duplicadas.",
  ),
});

export const deleteGalleryMediaOutputSchema = z.object({
  galleryId: idSchema,
  removedCount: z.number().int().nonnegative(),
});

export type DeleteGalleryMediaInput = z.infer<typeof deleteGalleryMediaInputSchema>;
export type DeleteGalleryMediaOutput = z.infer<typeof deleteGalleryMediaOutputSchema>;

export const deleteGalleryInputSchema = z.object({
  galleryId: idSchema,
  confirmedOrderCount: z.number().int().nonnegative().optional(),
});

export const deleteGalleryOutputSchema = z.object({
  id: z.string(),
  title: z.string(),
  removedPhotoCount: z.number().int().nonnegative(),
  retainedPhotoCount: z.number().int().nonnegative(),
  linkedOrderCount: z.number().int().nonnegative(),
});

export type DeleteGalleryInput = z.infer<typeof deleteGalleryInputSchema>;
export type DeleteGalleryOutput = z.infer<typeof deleteGalleryOutputSchema>;

export const updateGalleryStatusInputSchema = z.object({
  galleryId: idSchema,
  status: z.enum([
    GalleryStatus.PROCESSING,
    GalleryStatus.READY,
    GalleryStatus.DELIVERED,
  ]),
});

export type UpdateGalleryStatusInput = z.infer<
  typeof updateGalleryStatusInputSchema
>;

export const updateGalleryStatusOutputSchema = z.object({
  id: z.string(),
  status: z.enum(GalleryStatus),
  deliveredAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});

export type UpdateGalleryStatusOutput = z.infer<
  typeof updateGalleryStatusOutputSchema
>;
