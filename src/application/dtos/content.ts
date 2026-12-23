import { z } from "zod";
import {
  MAX_CONTENT_IMAGES_PER_UPLOAD,
  MAX_CONTENT_IMAGE_BYTES,
} from "@/application/shared/content-upload-limits";
import { MAX_PORTFOLIO_IMAGES } from "@/domain/entities/portfolio-item";
import {
  contentImageUrlSchema,
  idSchema,
  MAX_CONTENT_IMAGE_URL_LENGTH,
} from "./common";

export const sortOrderSchema = z.coerce.number().int().min(0).max(100_000);
// Six bytes per escaped code unit, including the optional duplicate cover; allow room for metadata.
export const PORTFOLIO_ITEM_JSON_MAX_BYTES = (MAX_PORTFOLIO_IMAGES + 1) * MAX_CONTENT_IMAGE_URL_LENGTH * 6 + 16 * 1024;
const ratingSchema = z.number().int().min(1).max(5).nullable();

const collectionIdFieldSchema = z
  .union([idSchema, z.literal(""), z.null()])
  .transform((value) => (value ? value : null));

const nullableImageUrlSchema = z
  .union([contentImageUrlSchema, z.literal(""), z.null()])
  .transform((value) => (value ? value : null));

// ---------------------------------------------------------------------------
// Portfólio (admin)
// ---------------------------------------------------------------------------

export const adminPortfolioItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  imageUrl: contentImageUrlSchema,
  images: z.array(contentImageUrlSchema),
  collectionId: z.string().nullable(),
  description: z.string(),
  featured: z.boolean(),
  published: z.boolean(),
  sortOrder: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
});

export type AdminPortfolioItem = z.infer<typeof adminPortfolioItemSchema>;

export const adminPortfolioListOutputSchema = z.object({
  items: z.array(adminPortfolioItemSchema),
});

export type AdminPortfolioListOutput = z.infer<
  typeof adminPortfolioListOutputSchema
>;

export const createPortfolioItemInputSchema = z
  .object({
    title: z.string().trim().min(2, "Título muito curto.").max(120),
    category: z.string().trim().min(2, "Categoria muito curta.").max(80),
    imageUrl: contentImageUrlSchema.optional(),
    images: z
      .array(contentImageUrlSchema)
      .min(1, "Informe ao menos uma imagem.")
      .max(MAX_PORTFOLIO_IMAGES)
      .optional(),
    collectionId: collectionIdFieldSchema.optional(),
    description: z.string().trim().max(2000).default(""),
    featured: z.boolean().default(false),
    published: z.boolean().default(false),
    sortOrder: sortOrderSchema.default(0),
  })
  .superRefine((value, ctx) => {
    const images = value.images ?? (value.imageUrl ? [value.imageUrl] : []);
    if (images.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["images"],
        message: "Informe ao menos uma imagem para o ensaio.",
      });
      return;
    }
    const cover = value.imageUrl ?? images[0];
    if (!cover || !images.includes(cover)) {
      ctx.addIssue({
        code: "custom",
        path: ["imageUrl"],
        message: "A capa deve ser uma das imagens do ensaio.",
      });
    }
  });

export type CreatePortfolioItemInput = z.infer<
  typeof createPortfolioItemInputSchema
>;

export const updatePortfolioItemInputSchema = z
  .object({
    itemId: idSchema,
    title: z.string().trim().min(2, "Título muito curto.").max(120).optional(),
    category: z.string().trim().min(2, "Categoria muito curta.").max(80).optional(),
    imageUrl: contentImageUrlSchema.optional(),
    images: z
      .array(contentImageUrlSchema)
      .min(1, "Informe ao menos uma imagem.")
      .max(MAX_PORTFOLIO_IMAGES)
      .optional(),
    collectionId: collectionIdFieldSchema.optional(),
    description: z.string().trim().max(2000).optional(),
    featured: z.boolean().optional(),
    published: z.boolean().optional(),
    sortOrder: sortOrderSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.images !== undefined && value.imageUrl !== undefined) {
      if (!value.images.includes(value.imageUrl)) {
        ctx.addIssue({
          code: "custom",
          path: ["imageUrl"],
          message: "A capa deve ser uma das imagens do ensaio.",
        });
      }
    }
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.category !== undefined ||
      value.imageUrl !== undefined ||
      value.images !== undefined ||
      value.collectionId !== undefined ||
      value.description !== undefined ||
      value.featured !== undefined ||
      value.published !== undefined ||
      value.sortOrder !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdatePortfolioItemInput = z.infer<
  typeof updatePortfolioItemInputSchema
>;

export const deletePortfolioItemInputSchema = z.object({ itemId: idSchema });

export type DeletePortfolioItemInput = z.infer<
  typeof deletePortfolioItemInputSchema
>;

export const deleteContentOutputSchema = z.object({ id: z.string() });

export type DeleteContentOutput = z.infer<typeof deleteContentOutputSchema>;

// ---------------------------------------------------------------------------
// Coleções do portfólio (admin)
// ---------------------------------------------------------------------------

export const adminPortfolioCollectionSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  coverImageUrl: contentImageUrlSchema.nullable(),
  sortOrder: z.number().int().nonnegative(),
  published: z.boolean(),
  createdAt: z.iso.datetime(),
});

export type AdminPortfolioCollection = z.infer<
  typeof adminPortfolioCollectionSchema
>;

export const adminPortfolioCollectionListOutputSchema = z.object({
  items: z.array(adminPortfolioCollectionSchema),
});

export type AdminPortfolioCollectionListOutput = z.infer<
  typeof adminPortfolioCollectionListOutputSchema
>;

export const createPortfolioCollectionInputSchema = z.object({
  name: z.string().trim().min(2, "Nome da coleção muito curto.").max(120),
  description: z.string().trim().max(2000).default(""),
  coverImageUrl: nullableImageUrlSchema.optional(),
  sortOrder: sortOrderSchema.default(0),
  published: z.boolean().default(false),
});

export type CreatePortfolioCollectionInput = z.infer<
  typeof createPortfolioCollectionInputSchema
>;

export const updatePortfolioCollectionInputSchema = z
  .object({
    collectionId: idSchema,
    name: z.string().trim().min(2, "Nome da coleção muito curto.").max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    coverImageUrl: nullableImageUrlSchema.optional(),
    sortOrder: sortOrderSchema.optional(),
    published: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.coverImageUrl !== undefined ||
      value.sortOrder !== undefined ||
      value.published !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdatePortfolioCollectionInput = z.infer<
  typeof updatePortfolioCollectionInputSchema
>;

export const deletePortfolioCollectionInputSchema = z.object({
  collectionId: idSchema,
});

export type DeletePortfolioCollectionInput = z.infer<
  typeof deletePortfolioCollectionInputSchema
>;

// ---------------------------------------------------------------------------
// Upload de imagens editoriais (portfólio, coleções e depoimentos)
// ---------------------------------------------------------------------------

export const contentImageUploadScopeSchema = z.enum([
  "portfolio",
  "collection",
  "testimonial",
  "hero",
  "about",
]);

export type ContentImageUploadScope = z.infer<
  typeof contentImageUploadScopeSchema
>;

export const requestContentImageUploadInputSchema = z.object({
  scope: contentImageUploadScopeSchema,
  files: z
    .array(
      z.object({
        fileName: z.string().trim().min(1).max(255),
        contentType: z.string().trim().min(1).max(100),
        sizeBytes: z
          .number()
          .int()
          .positive()
          .max(MAX_CONTENT_IMAGE_BYTES)
          .optional(),
      }),
    )
    .min(1)
    .max(MAX_CONTENT_IMAGES_PER_UPLOAD),
}).refine(
  ({ scope, files }) => (scope !== "hero" && scope !== "about") || files.length === 1,
  { path: ["files"], message: "Selecione uma única imagem por seção." },
);

export type RequestContentImageUploadInput = z.infer<
  typeof requestContentImageUploadInputSchema
>;

export const contentImageUploadTicketSchema = z.object({
  id: z.string(),
  key: z.string(),
  fileName: z.string(),
  uploadUrl: z.url(),
  publicUrl: z.string().min(1),
  expiresAt: z.iso.datetime(),
});

export const requestContentImageUploadOutputSchema = z.object({
  uploads: z.array(contentImageUploadTicketSchema),
});

export type RequestContentImageUploadOutput = z.infer<
  typeof requestContentImageUploadOutputSchema
>;

// ---------------------------------------------------------------------------
// Depoimentos (admin)
// ---------------------------------------------------------------------------

export const adminTestimonialSchema = z.object({
  id: z.string(),
  clientName: z.string(),
  content: z.string(),
  rating: ratingSchema,
  imageUrl: contentImageUrlSchema.nullable(),
  featured: z.boolean(),
  published: z.boolean(),
  sortOrder: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
});

export type AdminTestimonial = z.infer<typeof adminTestimonialSchema>;

export const adminTestimonialListOutputSchema = z.object({
  items: z.array(adminTestimonialSchema),
});

export type AdminTestimonialListOutput = z.infer<
  typeof adminTestimonialListOutputSchema
>;

export const createTestimonialInputSchema = z.object({
  clientName: z.string().trim().min(2, "Nome do cliente muito curto.").max(120),
  content: z.string().trim().min(10, "Depoimento muito curto.").max(2000),
  rating: ratingSchema.optional().default(null),
  imageUrl: nullableImageUrlSchema.optional(),
  featured: z.boolean().default(false),
  published: z.boolean().default(false),
  sortOrder: sortOrderSchema.default(0),
});

export type CreateTestimonialInput = z.infer<
  typeof createTestimonialInputSchema
>;

export const updateTestimonialInputSchema = z
  .object({
    testimonialId: idSchema,
    clientName: z
      .string()
      .trim()
      .min(2, "Nome do cliente muito curto.")
      .max(120)
      .optional(),
    content: z.string().trim().min(10, "Depoimento muito curto.").max(2000).optional(),
    rating: ratingSchema.optional(),
    imageUrl: nullableImageUrlSchema.optional(),
    featured: z.boolean().optional(),
    published: z.boolean().optional(),
    sortOrder: sortOrderSchema.optional(),
  })
  .refine(
    (value) =>
      value.clientName !== undefined ||
      value.content !== undefined ||
      value.rating !== undefined ||
      value.imageUrl !== undefined ||
      value.featured !== undefined ||
      value.published !== undefined ||
      value.sortOrder !== undefined,
    { message: "Informe ao menos um campo para atualizar." },
  );

export type UpdateTestimonialInput = z.infer<
  typeof updateTestimonialInputSchema
>;

export const deleteTestimonialInputSchema = z.object({
  testimonialId: idSchema,
});

export type DeleteTestimonialInput = z.infer<
  typeof deleteTestimonialInputSchema
>;
