import type { Testimonial } from "@/domain/entities/testimonial";

export interface TestimonialRepository {
  findById(id: string): Promise<Testimonial | null>;
  /** Lista completa para o painel administrativo, incluindo rascunhos. */
  listAll(): Promise<Testimonial[]>;
  listPublished(): Promise<Testimonial[]>;
  save(item: Testimonial): Promise<void>;
  delete(id: string): Promise<void>;
}
