import {
  updatePortfolioItemInputSchema,
  type AdminPortfolioItem,
} from "@/application/dtos/content";
import { NotFoundError } from "@/application/errors/application-error";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import { toAdminPortfolioItem } from "./content-mappers";

export interface UpdatePortfolioItemDeps {
  portfolio: PortfolioRepository;
  logger: LoggerPort;
}

export class UpdatePortfolioItemUseCase {
  constructor(private readonly deps: UpdatePortfolioItemDeps) {}

  async execute(rawInput: unknown): Promise<AdminPortfolioItem> {
    const input = updatePortfolioItemInputSchema.parse(rawInput);
    const item = await this.deps.portfolio.findById(input.itemId);
    if (!item) {
      throw new NotFoundError("Item do portfólio");
    }

    item.updateDetails({
      title: input.title,
      category: input.category,
      imageUrl: input.imageUrl,
      description: input.description,
      featured: input.featured,
      published: input.published,
      sortOrder: input.sortOrder,
    });
    await this.deps.portfolio.save(item);
    this.deps.logger.info(
      "admin.portfolio.updated",
      sanitizeLogContext({ portfolioItemId: item.id }),
    );
    return toAdminPortfolioItem(item);
  }
}
