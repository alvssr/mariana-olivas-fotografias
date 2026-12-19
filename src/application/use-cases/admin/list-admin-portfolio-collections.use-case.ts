import {
  adminPortfolioCollectionListOutputSchema,
  type AdminPortfolioCollectionListOutput,
} from "@/application/dtos/content";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import { toAdminPortfolioCollection } from "./content-mappers";

export interface ListAdminPortfolioCollectionsDeps {
  portfolioCollections: PortfolioCollectionRepository;
}

export class ListAdminPortfolioCollectionsUseCase {
  constructor(private readonly deps: ListAdminPortfolioCollectionsDeps) {}

  async execute(): Promise<AdminPortfolioCollectionListOutput> {
    const items = await this.deps.portfolioCollections.listAll();
    return adminPortfolioCollectionListOutputSchema.parse({
      items: items.map(toAdminPortfolioCollection),
    });
  }
}
