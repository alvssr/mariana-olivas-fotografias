import { z } from "zod";
import { idSchema } from "./common";

const sortOrderSchema = z.coerce.number().int().min(0).max(100_000);
const ratingSchema = z.number().int().min(1).max(5).nullable();

// ---------------------------------------------------------------------------
// Portfólio (admin)
// ---------------------------------------------------------------------------

export const adminPortfolioItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  imageUrl: z.url(),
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

export const createPortfolioItemInputSchema = z.object({
  title: z.string().trim().min(2, "Título muito curto.").max(120),
  category: z.string().trim().min(2, "Categoria muito curta.").max(80),
  imageUrl: z.url("Informe uma URL de imagem válida (http/https)."),
  description: z.string().trim().max(2000).default(""),
  featured: z.boolean().default(false),
  published: z.boolean().default(false),
  sortOrder: sortOrderSchema.default(0),
});

export type CreatePortfolioItemInput = z.infer<
  typeof createPortfolioItemInputSchema
>;

export const updatePortfolioItemInputSchema = z
  .object({
    itemId: idSchema,
    title: z.string().trim().min(2, "Título muito curto.").max(120).optional(),
    category: z.string().trim().min(2, "Categoria muito curta.").max(80).optional(),
    imageUrl: z.url("Informe uma URL de imagem válida (http/https).").optional(),
    description: z.string().trim().max(2000).optional(),
    featured: z.boolean().optional(),
    published: z.boolean().optional(),
    sortOrder: sortOrderSchema.optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined ||
      value.category !== undefined ||
      value.imageUrl !== undefined ||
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
// Depoimentos (admin)
// ---------------------------------------------------------------------------

export const adminTestimonialSchema = z.object({
  id: z.string(),
  clientName: z.string(),
  content: z.string(),
  rating: ratingSchema,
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
    featured: z.boolean().optional(),
    published: z.boolean().optional(),
    sortOrder: sortOrderSchema.optional(),
  })
  .refine(
    (value) =>
      value.clientName !== undefined ||
      value.content !== undefined ||
      value.rating !== undefined ||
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
