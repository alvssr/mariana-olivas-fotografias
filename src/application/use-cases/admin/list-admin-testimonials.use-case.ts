import {
  adminTestimonialListOutputSchema,
  type AdminTestimonialListOutput,
} from "@/application/dtos/content";
import type { TestimonialRepository } from "@/application/ports/testimonial.repository";
import { toAdminTestimonial } from "./content-mappers";

export interface ListAdminTestimonialsDeps {
  testimonials: TestimonialRepository;
}

export class ListAdminTestimonialsUseCase {
  constructor(private readonly deps: ListAdminTestimonialsDeps) {}

  async execute(): Promise<AdminTestimonialListOutput> {
    const items = await this.deps.testimonials.listAll();
    return adminTestimonialListOutputSchema.parse({
      items: items.map(toAdminTestimonial),
    });
  }
}
