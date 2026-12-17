import {
  listPortfolioInputSchema,
  listPortfolioOutputSchema,
  type ListPortfolioOutput,
} from "@/application/dtos/portfolio";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";

export interface ListPublishedPortfolioDeps {
  portfolio: PortfolioRepository;
}

/**
 * Lista os ensaios publicados do portfólio, com filtro opcional por
 * categoria e paginação por cursor. Somente conteúdo publicado é exposto
 * na vitrine pública (menor privilégio — Saltzer & Schroeder).
 */
export class ListPublishedPortfolioUseCase {
  constructor(private readonly deps: ListPublishedPortfolioDeps) {}

  async execute(rawInput: unknown): Promise<ListPortfolioOutput> {
    const input = listPortfolioInputSchema.parse(rawInput);

    const page = await this.deps.portfolio.listPublished({
      category: input.category,
      cursor: input.cursor ?? null,
      limit: input.limit,
    });

    return listPortfolioOutputSchema.parse({
      items: page.items.map((item) => ({
        id: item.id,
        title: item.title,
        category: item.category,
        imageUrl: item.imageUrl,
        description: item.description,
        featured: item.featured,
        createdAt: item.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    });
  }
}
