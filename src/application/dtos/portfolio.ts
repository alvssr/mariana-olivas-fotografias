import { z } from "zod";
import { paginationInputSchema } from "./common";

export const listPortfolioInputSchema = z
  .object({
    category: z
      .string()
      .trim()
      .min(1, "Categoria inválida.")
      .max(80, "Categoria inválida.")
      .optional(),
  })
  .merge(paginationInputSchema);

export type ListPortfolioInput = z.infer<typeof listPortfolioInputSchema>;

export const portfolioItemOutputSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.string(),
  imageUrl: z.url(),
  description: z.string(),
  featured: z.boolean(),
  createdAt: z.iso.datetime(),
});

export type PortfolioItemOutput = z.infer<typeof portfolioItemOutputSchema>;

export const listPortfolioOutputSchema = z.object({
  items: z.array(portfolioItemOutputSchema),
  nextCursor: z.string().nullable(),
});

export type ListPortfolioOutput = z.infer<typeof listPortfolioOutputSchema>;
