import {
  deletePortfolioItemInputSchema,
  type DeleteContentOutput,
} from "@/application/dtos/content";
import { NotFoundError } from "@/application/errors/application-error";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";

export interface DeletePortfolioItemDeps {
  portfolio: PortfolioRepository;
  logger: LoggerPort;
}

export class DeletePortfolioItemUseCase {
  constructor(private readonly deps: DeletePortfolioItemDeps) {}

  async execute(rawInput: unknown): Promise<DeleteContentOutput> {
    const input = deletePortfolioItemInputSchema.parse(rawInput);
    const item = await this.deps.portfolio.findById(input.itemId);
    if (!item) {
      throw new NotFoundError("Item do portfólio");
    }

    await this.deps.portfolio.delete(input.itemId);
    this.deps.logger.info(
      "admin.portfolio.deleted",
      sanitizeLogContext({ portfolioItemId: input.itemId }),
    );
    return { id: input.itemId };
  }
}
