import { z } from "zod";
import { contentImageUrlSchema, paginationInputSchema } from "./common";

export const listPortfolioInputSchema = z
  .object({
    category: z
      .string()
      .trim()
      .min(1, "Categoria inválida.")
      .max(80, "Categoria inválida.")
      .optional(),
    collectionId: z
      .string()
      .trim()
      .min(1, "Coleção inválida.")
      .max(128, "Coleção inválida.")
      .optional(),
  })
  .merge(paginationInputSchema);

export type ListPortfolioInput = z.infer<typeof listPortfolioInputSchema>;

export const portfolioItemOutputSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  imageUrl: contentImageUrlSchema,
  images: z.array(contentImageUrlSchema),
  collectionId: z.string().nullable(),
  description: z.string(),
  featured: z.boolean(),
  createdAt: z.iso.datetime(),
});

export type PortfolioItemOutput = z.infer<typeof portfolioItemOutputSchema>;

export const portfolioCollectionOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  coverImageUrl: contentImageUrlSchema.nullable(),
  itemCount: z.number().int().nonnegative(),
  sortOrder: z.number().int().nonnegative(),
});

export type PortfolioCollectionOutput = z.infer<
  typeof portfolioCollectionOutputSchema
>;

export const listPortfolioCollectionsOutputSchema = z.object({
  items: z.array(portfolioCollectionOutputSchema),
  useCategoryFallback: z.boolean(),
});

export type ListPortfolioCollectionsOutput = z.infer<
  typeof listPortfolioCollectionsOutputSchema
>;

export const listPortfolioOutputSchema = z.object({
  items: z.array(portfolioItemOutputSchema),
  nextCursor: z.string().nullable(),
  collections: z.array(portfolioCollectionOutputSchema).default([]),
});

export type ListPortfolioOutput = z.infer<typeof listPortfolioOutputSchema>;
