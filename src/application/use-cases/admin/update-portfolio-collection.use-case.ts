import {
  updatePortfolioCollectionInputSchema,
  type AdminPortfolioCollection,
} from "@/application/dtos/content";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import { toAdminPortfolioCollection } from "./content-mappers";

export interface UpdatePortfolioCollectionDeps {
  portfolioCollections: PortfolioCollectionRepository;
  logger: LoggerPort;
}

export class UpdatePortfolioCollectionUseCase {
  constructor(private readonly deps: UpdatePortfolioCollectionDeps) {}

  async execute(rawInput: unknown): Promise<AdminPortfolioCollection> {
    const input = updatePortfolioCollectionInputSchema.parse(rawInput);
    const collection = await this.deps.portfolioCollections.findById(
      input.collectionId,
    );
    if (!collection) {
      throw new NotFoundError("Coleção");
    }

    collection.updateDetails({
      name: input.name,
      description: input.description,
      coverImageUrl: input.coverImageUrl,
      sortOrder: input.sortOrder,
      published: input.published,
    });
    await this.deps.portfolioCollections.save(collection);
    this.deps.logger.info(
      "admin.portfolio-collection.updated",
      sanitizeLogContext({ portfolioCollectionId: collection.id }),
    );
    return toAdminPortfolioCollection(collection);
  }
}
