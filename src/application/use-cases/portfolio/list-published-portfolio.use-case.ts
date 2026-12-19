import {
  listPortfolioInputSchema,
  listPortfolioOutputSchema,
  type ListPortfolioOutput,
} from "@/application/dtos/portfolio";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";
import { listPublishedCollectionOutputs } from "./published-collection-output";

export interface ListPublishedPortfolioDeps {
  portfolio: PortfolioRepository;
  portfolioCollections?: PortfolioCollectionRepository;
}

/**
 * Lista os ensaios publicados do portfólio, com filtro opcional por
 * categoria/coleção e paginação por cursor. Somente conteúdo publicado é
 * exposto na vitrine pública (menor privilégio — Saltzer & Schroeder).
 */
export class ListPublishedPortfolioUseCase {
  constructor(private readonly deps: ListPublishedPortfolioDeps) {}

  async execute(rawInput: unknown): Promise<ListPortfolioOutput> {
    const input = listPortfolioInputSchema.parse(rawInput);

    const page = await this.deps.portfolio.listPublished({
      category: input.category,
      collectionId: input.collectionId,
      cursor: input.cursor ?? null,
      limit: input.limit,
    });
    const collections = this.deps.portfolioCollections
      ? await listPublishedCollectionOutputs(
          this.deps.portfolioCollections,
          this.deps.portfolio,
        )
      : [];

    return listPortfolioOutputSchema.parse({
      items: page.items.map((item) => ({
        id: item.id,
        title: item.title,
        category: item.category,
        imageUrl: item.imageUrl,
        images: item.images,
        collectionId: item.collectionId,
        description: item.description,
        featured: item.featured,
        createdAt: item.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
      collections,
    });
  }
}
