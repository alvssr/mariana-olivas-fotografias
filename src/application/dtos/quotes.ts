import { z } from "zod";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { dateInputSchema, idSchema } from "./common";

export const quoteRequestStatusSchema = z.enum(QuoteRequestStatus);

export const createQuoteRequestInputSchema = z.object({
  clientName: z.string().trim().min(2, "Nome muito curto.").max(120),
  email: z.email("E-mail inválido."),
  phone: z.string().trim().min(10, "Telefone inválido.").max(20),
  eventType: z.string().trim().min(2, "Tipo de evento obrigatório.").max(80),
  eventDate: dateInputSchema,
  location: z.string().trim().min(2, "Local obrigatório.").max(200),
  message: z.string().trim().max(2000).optional(),
  privacyConsent: z
    .boolean()
    .refine((value) => value === true, {
      message: "Consentimento LGPD é obrigatório.",
    }),
});

export type CreateQuoteRequestInput = z.infer<
  typeof createQuoteRequestInputSchema
>;

export const createQuoteRequestOutputSchema = z.object({
  id: z.string(),
  status: quoteRequestStatusSchema,
  createdAt: z.iso.datetime(),
});

export type CreateQuoteRequestOutput = z.infer<
  typeof createQuoteRequestOutputSchema
>;

export const updateQuoteStatusInputSchema = z.object({
  quoteRequestId: idSchema,
  status: quoteRequestStatusSchema,
});

export type UpdateQuoteStatusInput = z.infer<
  typeof updateQuoteStatusInputSchema
>;

export const updateQuoteStatusOutputSchema = z.object({
  id: z.string(),
  status: quoteRequestStatusSchema,
  updatedAt: z.iso.datetime(),
});

export type UpdateQuoteStatusOutput = z.infer<
  typeof updateQuoteStatusOutputSchema
>;
