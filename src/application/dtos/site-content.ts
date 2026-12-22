import { z } from "zod";
import { SITE_CONTENT_LIMITS } from "@/domain/entities/site-content";
import { contentImageUrlSchema } from "./common";

const nullableImageUrlSchema = z
  .union([contentImageUrlSchema, z.literal(""), z.null()])
  .transform((value) => (value ? value : null));

const studioNameSchema = z
  .string()
  .trim()
  .max(SITE_CONTENT_LIMITS.studioName, "Nome do estúdio muito longo.");
const studioLocationSchema = z
  .string()
  .trim()
  .max(SITE_CONTENT_LIMITS.studioLocation, "Localização do estúdio muito longa.");
const studioEmailSchema = z
  .string()
  .trim()
  .max(SITE_CONTENT_LIMITS.studioEmail, "E-mail muito longo.")
  .pipe(z.union([z.literal(""), z.email()], { error: "Informe um e-mail válido." }));

const studioWhatsAppSchema = z.string().regex(
  /^(?:[1-9][0-9]{9,14})?$/,
  "Informe o WhatsApp com código do país e DDD.",
);

export const instagramHandleSchema = z
  .string()
  .trim()
  .regex(
    /^(?:@?[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)*)?$/,
    "Informe um usuário válido do Instagram.",
  )
  .transform((value) => value.replace(/^@/, ""))
  .pipe(z.string().max(SITE_CONTENT_LIMITS.instagramHandle, "Usuário do Instagram muito longo."));

export const studioDetailsSchema = z.object({
  studioName: studioNameSchema,
  studioLocation: studioLocationSchema,
  studioEmail: studioEmailSchema,
  instagramHandle: instagramHandleSchema,
});

/**
 * Conteúdo público resolvido da vitrine (com fallback aplicado) e também
 * usado no formulário administrativo para exibir os valores vigentes.
 */
export const siteImageFramingSchema = z.object({
  focusX: z.number().min(0).max(100),
  focusY: z.number().min(0).max(100),
  zoom: z.number().min(1).max(3),
  fitMode: z.enum(["cover", "contain"]),
});

export const siteContentSchema = z.object({
  hero: z.object({
    imageUrl: contentImageUrlSchema,
    imageAlt: z.string().max(SITE_CONTENT_LIMITS.imageAlt),
    framing: siteImageFramingSchema.optional(),
    kicker: z.string().max(SITE_CONTENT_LIMITS.heroKicker),
    title: z.string().max(SITE_CONTENT_LIMITS.heroTitle),
    description: z.string().max(SITE_CONTENT_LIMITS.heroDescription),
    primaryCtaLabel: z.string().max(SITE_CONTENT_LIMITS.ctaLabel),
    secondaryCtaLabel: z.string().max(SITE_CONTENT_LIMITS.ctaLabel),
  }),
  about: z.object({
    framing: siteImageFramingSchema.optional(),
    imageUrl: contentImageUrlSchema,
    imageAlt: z.string().max(SITE_CONTENT_LIMITS.imageAlt),
    description: z.string().max(SITE_CONTENT_LIMITS.aboutDescription),
  }),
  studio: z.object({
    name: studioNameSchema,
    location: studioLocationSchema,
    email: studioEmailSchema,
    whatsapp: studioWhatsAppSchema.optional(),
    instagramHandle: instagramHandleSchema,
  }),
  updatedAt: z.iso.datetime().nullable(),
});

export type SiteContentOutput = z.infer<typeof siteContentSchema>;

export const updateSiteContentInputSchema = z
  .object({
    ...studioDetailsSchema.partial().shape,
    studioWhatsApp: z.string().max(30)
      .transform((value) => value.trim().replace(/^\+/, "").replace(/[\s().-]/g, ""))
      .pipe(studioWhatsAppSchema)
      .optional(),
    heroImageUrl: nullableImageUrlSchema.optional(),
    heroImageFraming: siteImageFramingSchema.nullable().optional(),
    heroImageAlt: z
      .string()
      .trim()
      .max(SITE_CONTENT_LIMITS.imageAlt, "Texto alternativo muito longo.")
      .optional(),
    heroKicker: z
      .string()
      .trim()
      .max(SITE_CONTENT_LIMITS.heroKicker, "Localização muito longa.")
      .optional(),
    heroTitle: z
      .string()
      .trim()
      .max(SITE_CONTENT_LIMITS.heroTitle, "Título muito longo.")
      .optional(),
    heroDescription: z
      .string()
      .trim()
      .max(SITE_CONTENT_LIMITS.heroDescription, "Descrição muito longa.")
      .optional(),
    heroPrimaryCtaLabel: z
      .string()
      .trim()
      .max(SITE_CONTENT_LIMITS.ctaLabel, "Rótulo do CTA muito longo.")
      .optional(),
    heroSecondaryCtaLabel: z
      .string()
      .trim()
      .max(SITE_CONTENT_LIMITS.ctaLabel, "Rótulo do CTA muito longo.")
      .optional(),
    aboutImageUrl: nullableImageUrlSchema.optional(),
    aboutImageFraming: siteImageFramingSchema.nullable().optional(),
    aboutImageAlt: z
      .string()
      .trim()
      .max(SITE_CONTENT_LIMITS.imageAlt, "Texto alternativo muito longo.")
      .optional(),
    aboutDescription: z
      .string()
      .trim()
      .max(SITE_CONTENT_LIMITS.aboutDescription, "Descrição muito longa.")
      .optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdateSiteContentInput = z.infer<
  typeof updateSiteContentInputSchema
>;
