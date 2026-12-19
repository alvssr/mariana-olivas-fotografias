import {
  adminPortfolioItemSchema,
  adminTestimonialSchema,
  type AdminPortfolioItem,
  type AdminTestimonial,
} from "@/application/dtos/content";
import type { PortfolioItem } from "@/domain/entities/portfolio-item";
import type { Testimonial } from "@/domain/entities/testimonial";

export function toAdminPortfolioItem(item: PortfolioItem): AdminPortfolioItem {
  return adminPortfolioItemSchema.parse({
    id: item.id,
    title: item.title,
    category: item.category,
    imageUrl: item.imageUrl,
    description: item.description,
    featured: item.featured,
    published: item.published,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt.toISOString(),
  });
}

export function toAdminTestimonial(item: Testimonial): AdminTestimonial {
  return adminTestimonialSchema.parse({
    id: item.id,
    clientName: item.clientName,
    content: item.content,
    rating: item.rating,
    featured: item.featured,
    published: item.published,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt.toISOString(),
  });
}
