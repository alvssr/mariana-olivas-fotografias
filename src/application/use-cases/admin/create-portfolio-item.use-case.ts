import {
  createPortfolioItemInputSchema,
  type AdminPortfolioItem,
} from "@/application/dtos/content";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";
import { generateId } from "@/application/shared/id";
import { PortfolioItem } from "@/domain/entities/portfolio-item";
import { toAdminPortfolioItem } from "./content-mappers";

export interface CreatePortfolioItemDeps {
  portfolio: PortfolioRepository;
  portfolioCollections?: PortfolioCollectionRepository;
  logger: LoggerPort;
  idFactory?: () => string;
}

export class CreatePortfolioItemUseCase {
  constructor(private readonly deps: CreatePortfolioItemDeps) {}

  async execute(rawInput: unknown): Promise<AdminPortfolioItem> {
    const input = createPortfolioItemInputSchema.parse(rawInput);
    const images = input.images ?? [input.imageUrl!];
    const cover = input.imageUrl ?? images[0]!;
    if (input.collectionId && this.deps.portfolioCollections) {
      const collection = await this.deps.portfolioCollections.findById(
        input.collectionId,
      );
      if (!collection) {
        throw new NotFoundError("Coleção");
      }
    }
    const idFactory = this.deps.idFactory ?? generateId;
    const item = PortfolioItem.create({
      id: idFactory("portfolio"),
      title: input.title,
      category: input.category,
      imageUrl: cover,
      images,
      collectionId: input.collectionId ?? null,
      description: input.description,
      featured: input.featured,
      published: input.published,
      sortOrder: input.sortOrder,
    });

    await this.deps.portfolio.save(item);
    this.deps.logger.info(
      "admin.portfolio.created",
      sanitizeLogContext({ portfolioItemId: item.id }),
    );
    return toAdminPortfolioItem(item);
  }
}
