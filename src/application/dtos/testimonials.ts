import { z } from "zod";
import { contentImageUrlSchema } from "./common";

export const listPublishedTestimonialsInputSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export type ListPublishedTestimonialsInput = z.infer<
  typeof listPublishedTestimonialsInputSchema
>;

export const publicTestimonialOutputSchema = z.object({
  id: z.string(),
  clientName: z.string(),
  content: z.string(),
  rating: z.number().int().min(1).max(5).nullable(),
  imageUrl: contentImageUrlSchema.nullable(),
  featured: z.boolean(),
  createdAt: z.iso.datetime(),
});

export type PublicTestimonialOutput = z.infer<
  typeof publicTestimonialOutputSchema
>;

export const listPublishedTestimonialsOutputSchema = z.object({
  items: z.array(publicTestimonialOutputSchema),
});

export type ListPublishedTestimonialsOutput = z.infer<
  typeof listPublishedTestimonialsOutputSchema
>;
