import {
  deletePortfolioCollectionInputSchema,
  type DeleteContentOutput,
} from "@/application/dtos/content";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";

export interface DeletePortfolioCollectionDeps {
  portfolioCollections: PortfolioCollectionRepository;
  portfolio: PortfolioRepository;
  logger: LoggerPort;
}

export class DeletePortfolioCollectionUseCase {
  constructor(private readonly deps: DeletePortfolioCollectionDeps) {}

  async execute(rawInput: unknown): Promise<DeleteContentOutput> {
    const input = deletePortfolioCollectionInputSchema.parse(rawInput);
    const collection = await this.deps.portfolioCollections.findById(
      input.collectionId,
    );
    if (!collection) {
      throw new NotFoundError("Coleção");
    }

    await this.deps.portfolio.detachCollection(input.collectionId);
    await this.deps.portfolioCollections.delete(input.collectionId);
    this.deps.logger.info(
      "admin.portfolio-collection.deleted",
      sanitizeLogContext({ portfolioCollectionId: input.collectionId }),
    );
    return { id: input.collectionId };
  }
}
