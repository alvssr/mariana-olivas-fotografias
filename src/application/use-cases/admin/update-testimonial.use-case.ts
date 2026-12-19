import {
  updateTestimonialInputSchema,
  type AdminTestimonial,
} from "@/application/dtos/content";
import { NotFoundError } from "@/application/errors/application-error";
import type { TestimonialRepository } from "@/application/ports/testimonial.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import { toAdminTestimonial } from "./content-mappers";

export interface UpdateTestimonialDeps {
  testimonials: TestimonialRepository;
  logger: LoggerPort;
}

export class UpdateTestimonialUseCase {
  constructor(private readonly deps: UpdateTestimonialDeps) {}

  async execute(rawInput: unknown): Promise<AdminTestimonial> {
    const input = updateTestimonialInputSchema.parse(rawInput);
    const testimonial = await this.deps.testimonials.findById(
      input.testimonialId,
    );
    if (!testimonial) {
      throw new NotFoundError("Depoimento");
    }

    testimonial.updateDetails({
      clientName: input.clientName,
      content: input.content,
      rating: input.rating,
      imageUrl: input.imageUrl,
      featured: input.featured,
      published: input.published,
      sortOrder: input.sortOrder,
    });
    await this.deps.testimonials.save(testimonial);
    this.deps.logger.info(
      "admin.testimonial.updated",
      sanitizeLogContext({ testimonialId: testimonial.id }),
    );
    return toAdminTestimonial(testimonial);
  }
}
