import {
  deleteTestimonialInputSchema,
  type DeleteContentOutput,
} from "@/application/dtos/content";
import { NotFoundError } from "@/application/errors/application-error";
import type { TestimonialRepository } from "@/application/ports/testimonial.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";

export interface DeleteTestimonialDeps {
  testimonials: TestimonialRepository;
  logger: LoggerPort;
}

export class DeleteTestimonialUseCase {
  constructor(private readonly deps: DeleteTestimonialDeps) {}

  async execute(rawInput: unknown): Promise<DeleteContentOutput> {
    const input = deleteTestimonialInputSchema.parse(rawInput);
    const testimonial = await this.deps.testimonials.findById(
      input.testimonialId,
    );
    if (!testimonial) {
      throw new NotFoundError("Depoimento");
    }

    await this.deps.testimonials.delete(input.testimonialId);
    this.deps.logger.info(
      "admin.testimonial.deleted",
      sanitizeLogContext({ testimonialId: input.testimonialId }),
    );
    return { id: input.testimonialId };
  }
}
