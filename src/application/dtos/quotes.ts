import { z } from "zod";
import { QuoteRequestStatus } from "@/domain/enums/quote-request-status";
import { Email } from "@/domain/value-objects/email";
import { Phone } from "@/domain/value-objects/phone";
import { dateInputSchema, eventTimeSchema, idSchema } from "./common";

export const quoteRequestStatusSchema = z.enum(QuoteRequestStatus);

function domainErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export const quoteEmailSchema = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    if (value.length === 0) {
      ctx.addIssue({ code: "custom", message: "Informe seu e-mail." });
      return;
    }
    try {
      Email.create(value);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        message: domainErrorMessage(error, "E-mail inválido."),
      });
    }
  });

export const quotePhoneSchema = z
  .string()
  .trim()
  .max(20, "Telefone deve ter no máximo 20 caracteres.")
  .superRefine((value, ctx) => {
    if (value.length === 0) {
      ctx.addIssue({ code: "custom", message: "Informe um telefone com DDD." });
      return;
    }
    try {
      Phone.create(value);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        message: domainErrorMessage(error, "Telefone inválido."),
      });
    }
  });

export const createQuoteRequestInputSchema = z.object({
  clientName: z.string().trim().min(2, "Nome muito curto.").max(120),
  email: quoteEmailSchema,
  phone: quotePhoneSchema,
  eventType: z.string().trim().min(2, "Tipo de evento obrigatório.").max(80),
  eventDate: dateInputSchema,
  eventTime: eventTimeSchema.optional(),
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
  expectedStatus: quoteRequestStatusSchema.optional(),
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
