import {
  createTestimonialInputSchema,
  type AdminTestimonial,
} from "@/application/dtos/content";
import type { TestimonialRepository } from "@/application/ports/testimonial.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import { generateId } from "@/application/shared/id";
import { Testimonial } from "@/domain/entities/testimonial";
import { toAdminTestimonial } from "./content-mappers";

export interface CreateTestimonialDeps {
  testimonials: TestimonialRepository;
  logger: LoggerPort;
  idFactory?: () => string;
}

export class CreateTestimonialUseCase {
  constructor(private readonly deps: CreateTestimonialDeps) {}

  async execute(rawInput: unknown): Promise<AdminTestimonial> {
    const input = createTestimonialInputSchema.parse(rawInput);
    const idFactory = this.deps.idFactory ?? generateId;
    const testimonial = Testimonial.create({
      id: idFactory("testimonial"),
      clientName: input.clientName,
      content: input.content,
      rating: input.rating,
      imageUrl: input.imageUrl ?? null,
      featured: input.featured,
      published: input.published,
      sortOrder: input.sortOrder,
    });

    await this.deps.testimonials.save(testimonial);
    this.deps.logger.info(
      "admin.testimonial.created",
      sanitizeLogContext({ testimonialId: testimonial.id }),
    );
    return toAdminTestimonial(testimonial);
  }
}
