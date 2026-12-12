import { z } from "zod";
import { OrderType } from "@/domain/enums/order-type";
import { dateInputSchema, idSchema } from "./common";

export const financialDashboardInputSchema = z
  .object({
    from: dateInputSchema.optional(),
    to: dateInputSchema.optional(),
    format: z.enum(["json", "csv"]).default("json"),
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
  receivableCents: z.number().int(),
  receivableFormatted: z.string(),
  averageTicketCents: z.number().int(),
  averageTicketFormatted: z.string(),
  paidOrders: z.number().int().nonnegative(),
  revenueByOrigin: z.array(revenueByOriginSchema),
});

export type FinancialDashboard = z.infer<typeof financialDashboardSchema>;

export const financialDashboardOutputSchema = z.discriminatedUnion("format", [
  z.object({ format: z.literal("json"), dashboard: financialDashboardSchema }),
  z.object({
    format: z.literal("csv"),
    filename: z.string(),
    csv: z.string(),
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
        sizeBytes: z.number().int().positive().max(50 * 1024 * 1024),
        width: z.number().int().positive().max(100000),
        height: z.number().int().positive().max(100000),
      }),
    )
    .min(1)
    .max(50),
});

export type RequestPhotoUploadBatchInput = z.infer<
  typeof requestPhotoUploadBatchInputSchema
>;

export const photoUploadTicketSchema = z.object({
  photoId: z.string(),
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
  photoIds: z.array(idSchema).max(500).optional(),
  watermarkText: z.string().trim().min(1).max(120).optional(),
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
