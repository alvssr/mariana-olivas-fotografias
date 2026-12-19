import {
  listPublishedTestimonialsInputSchema,
  listPublishedTestimonialsOutputSchema,
  type ListPublishedTestimonialsOutput,
} from "@/application/dtos/testimonials";
import type { TestimonialRepository } from "@/application/ports/testimonial.repository";

export interface ListPublishedTestimonialsDeps {
  testimonials: TestimonialRepository;
}

export class ListPublishedTestimonialsUseCase {
  constructor(private readonly deps: ListPublishedTestimonialsDeps) {}

  async execute(rawInput: unknown = {}): Promise<ListPublishedTestimonialsOutput> {
    const input = listPublishedTestimonialsInputSchema.parse(rawInput);
    const published = await this.deps.testimonials.listPublished();
    return listPublishedTestimonialsOutputSchema.parse({
      items: published.slice(0, input.limit).map((item) => ({
        id: item.id,
        clientName: item.clientName,
        content: item.content,
        rating: item.rating,
        imageUrl: item.imageUrl,
        featured: item.featured,
        createdAt: item.createdAt.toISOString(),
      })),
    });
  }
}
