import {
  updatePortfolioItemInputSchema,
  type AdminPortfolioItem,
} from "@/application/dtos/content";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";
import { toAdminPortfolioItem } from "./content-mappers";

export interface UpdatePortfolioItemDeps {
  portfolio: PortfolioRepository;
  portfolioCollections?: PortfolioCollectionRepository;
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
    if (input.collectionId && this.deps.portfolioCollections) {
      const collection = await this.deps.portfolioCollections.findById(
        input.collectionId,
      );
      if (!collection) {
        throw new NotFoundError("Coleção");
      }
    }

    item.updateDetails({
      title: input.title,
      category: input.category,
      imageUrl: input.imageUrl,
      images: input.images,
      collectionId: input.collectionId,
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
