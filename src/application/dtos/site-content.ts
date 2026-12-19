import { z } from "zod";
import { SITE_CONTENT_LIMITS } from "@/domain/entities/site-content";
import { contentImageUrlSchema } from "./common";

const nullableImageUrlSchema = z
  .union([contentImageUrlSchema, z.literal(""), z.null()])
  .transform((value) => (value ? value : null));

/**
 * Conteúdo público resolvido da vitrine (com fallback aplicado) e também
 * usado no formulário administrativo para exibir os valores vigentes.
 */
export const siteContentSchema = z.object({
  hero: z.object({
    imageUrl: contentImageUrlSchema,
    imageAlt: z.string().max(SITE_CONTENT_LIMITS.imageAlt),
    kicker: z.string().max(SITE_CONTENT_LIMITS.heroKicker),
    title: z.string().max(SITE_CONTENT_LIMITS.heroTitle),
    description: z.string().max(SITE_CONTENT_LIMITS.heroDescription),
    primaryCtaLabel: z.string().max(SITE_CONTENT_LIMITS.ctaLabel),
    secondaryCtaLabel: z.string().max(SITE_CONTENT_LIMITS.ctaLabel),
  }),
  about: z.object({
    imageUrl: contentImageUrlSchema,
    imageAlt: z.string().max(SITE_CONTENT_LIMITS.imageAlt),
    description: z.string().max(SITE_CONTENT_LIMITS.aboutDescription),
  }),
  updatedAt: z.iso.datetime().nullable(),
});

export type SiteContentOutput = z.infer<typeof siteContentSchema>;

export const updateSiteContentInputSchema = z
  .object({
    heroImageUrl: nullableImageUrlSchema.optional(),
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
    (value) =>
      value.heroImageUrl !== undefined ||
      value.heroImageAlt !== undefined ||
      value.heroKicker !== undefined ||
      value.heroTitle !== undefined ||
      value.heroDescription !== undefined ||
      value.heroPrimaryCtaLabel !== undefined ||
      value.heroSecondaryCtaLabel !== undefined ||
      value.aboutImageUrl !== undefined ||
      value.aboutImageAlt !== undefined ||
      value.aboutDescription !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdateSiteContentInput = z.infer<
  typeof updateSiteContentInputSchema
>;
