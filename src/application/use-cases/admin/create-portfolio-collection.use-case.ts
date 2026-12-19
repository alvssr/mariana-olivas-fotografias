import {
  createPortfolioCollectionInputSchema,
  type AdminPortfolioCollection,
} from "@/application/dtos/content";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import { generateId } from "@/application/shared/id";
import { PortfolioCollection } from "@/domain/entities/portfolio-collection";
import { toAdminPortfolioCollection } from "./content-mappers";

export interface CreatePortfolioCollectionDeps {
  portfolioCollections: PortfolioCollectionRepository;
  logger: LoggerPort;
  idFactory?: () => string;
}

export class CreatePortfolioCollectionUseCase {
  constructor(private readonly deps: CreatePortfolioCollectionDeps) {}

  async execute(rawInput: unknown): Promise<AdminPortfolioCollection> {
    const input = createPortfolioCollectionInputSchema.parse(rawInput);
    const idFactory = this.deps.idFactory ?? generateId;
    const collection = PortfolioCollection.create({
      id: idFactory("collection"),
      name: input.name,
      description: input.description,
      coverImageUrl: input.coverImageUrl ?? null,
      sortOrder: input.sortOrder,
      published: input.published,
    });

    await this.deps.portfolioCollections.save(collection);
    this.deps.logger.info(
      "admin.portfolio-collection.created",
      sanitizeLogContext({ portfolioCollectionId: collection.id }),
    );
    return toAdminPortfolioCollection(collection);
  }
}
