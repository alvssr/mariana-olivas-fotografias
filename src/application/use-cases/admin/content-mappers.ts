import {
  adminPortfolioCollectionSchema,
  adminPortfolioItemSchema,
  adminTestimonialSchema,
  type AdminPortfolioCollection,
  type AdminPortfolioItem,
  type AdminTestimonial,
} from "@/application/dtos/content";
import type { PortfolioCollection } from "@/domain/entities/portfolio-collection";
import type { PortfolioItem } from "@/domain/entities/portfolio-item";
import type { Testimonial } from "@/domain/entities/testimonial";

export function toAdminPortfolioItem(item: PortfolioItem): AdminPortfolioItem {
  return adminPortfolioItemSchema.parse({
    id: item.id,
    title: item.title,
    category: item.category,
    imageUrl: item.imageUrl,
    images: item.images,
    collectionId: item.collectionId,
    description: item.description,
    featured: item.featured,
    published: item.published,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt.toISOString(),
  });
}

export function toAdminPortfolioCollection(
  collection: PortfolioCollection,
): AdminPortfolioCollection {
  return adminPortfolioCollectionSchema.parse({
    id: collection.id,
    name: collection.name,
    description: collection.description,
    coverImageUrl: collection.coverImageUrl,
    sortOrder: collection.sortOrder,
    published: collection.published,
    createdAt: collection.createdAt.toISOString(),
  });
}

export function toAdminTestimonial(item: Testimonial): AdminTestimonial {
  return adminTestimonialSchema.parse({
    id: item.id,
    clientName: item.clientName,
    content: item.content,
    rating: item.rating,
    imageUrl: item.imageUrl,
    featured: item.featured,
    published: item.published,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt.toISOString(),
  });
}
