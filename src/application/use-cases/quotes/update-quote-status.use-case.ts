import {
  updateQuoteStatusInputSchema,
  updateQuoteStatusOutputSchema,
  type UpdateQuoteStatusOutput,
} from "@/application/dtos/quotes";
import { NotFoundError } from "@/application/errors/application-error";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";

export interface UpdateQuoteStatusDeps {
  quoteRequests: QuoteRequestRepository;
  logger: LoggerPort;
  now?: () => Date;
}

export class UpdateQuoteStatusUseCase {
  constructor(private readonly deps: UpdateQuoteStatusDeps) {}

  async execute(rawInput: unknown): Promise<UpdateQuoteStatusOutput> {
    const input = updateQuoteStatusInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();

    const quote = await this.deps.quoteRequests.findById(input.quoteRequestId);
    if (!quote) {
      throw new NotFoundError("Solicitação de orçamento");
    }

    quote.updateStatus(input.status);
    await this.deps.quoteRequests.save(quote);

    this.deps.logger.info(
      "quote.status.updated",
      sanitizeLogContext({
        quoteRequestId: quote.id,
        status: quote.status,
      }),
    );

    return updateQuoteStatusOutputSchema.parse({
      id: quote.id,
      status: quote.status,
      updatedAt: now.toISOString(),
    });
  }
}
