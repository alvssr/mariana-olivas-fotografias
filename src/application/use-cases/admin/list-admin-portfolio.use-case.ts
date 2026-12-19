import {
  adminPortfolioListOutputSchema,
  type AdminPortfolioListOutput,
} from "@/application/dtos/content";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";
import { toAdminPortfolioItem } from "./content-mappers";

export interface ListAdminPortfolioDeps {
  portfolio: PortfolioRepository;
}

export class ListAdminPortfolioUseCase {
  constructor(private readonly deps: ListAdminPortfolioDeps) {}

  async execute(): Promise<AdminPortfolioListOutput> {
    const items = await this.deps.portfolio.listAll();
    return adminPortfolioListOutputSchema.parse({
      items: items.map(toAdminPortfolioItem),
    });
  }
}
