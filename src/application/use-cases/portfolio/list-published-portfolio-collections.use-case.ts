import {
  listPortfolioCollectionsOutputSchema,
  type ListPortfolioCollectionsOutput,
} from "@/application/dtos/portfolio";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";
import { listPublishedCollectionOutputs } from "./published-collection-output";

export interface ListPublishedPortfolioCollectionsDeps {
  portfolioCollections: PortfolioCollectionRepository;
  portfolio: PortfolioRepository;
}

export class ListPublishedPortfolioCollectionsUseCase {
  constructor(private readonly deps: ListPublishedPortfolioCollectionsDeps) {}

  async execute(): Promise<ListPortfolioCollectionsOutput> {
    const items = await listPublishedCollectionOutputs(
      this.deps.portfolioCollections,
      this.deps.portfolio,
    );
    const useCategoryFallback = items.length === 0 &&
      (await this.deps.portfolioCollections.listAll()).length === 0;
    return listPortfolioCollectionsOutputSchema.parse({ items, useCategoryFallback });
  }
}
