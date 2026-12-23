import { Email } from "@/domain/value-objects/email";
import { Phone } from "@/domain/value-objects/phone";
import { QuoteRequest } from "@/domain/entities/quote-request";
import {
  createQuoteRequestInputSchema,
  createQuoteRequestOutputSchema,
  type CreateQuoteRequestOutput,
} from "@/application/dtos/quotes";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";
import { generateId } from "@/application/shared/id";

export interface CreateQuoteRequestDeps {
  quoteRequests: QuoteRequestRepository;
  logger: LoggerPort;
  idFactory?: () => string;
  now?: () => Date;
}

export class CreateQuoteRequestUseCase {
  constructor(private readonly deps: CreateQuoteRequestDeps) {}

  async execute(rawInput: unknown): Promise<CreateQuoteRequestOutput> {
    const input = createQuoteRequestInputSchema.parse(rawInput);
    const now = this.deps.now?.() ?? new Date();
    const id = (this.deps.idFactory ?? (() => generateId("quote")))();

    const quote = QuoteRequest.create({
      id,
      clientName: input.clientName,
      email: Email.create(input.email),
      phone: Phone.create(input.phone),
      eventType: input.eventType,
      eventDate: input.eventDate,
      eventTime: input.eventTime,
      location: input.location,
      message: input.message,
      createdAt: now,
    });

    await this.deps.quoteRequests.save(quote);

    this.deps.logger.info(
      "quote.request.created",
      sanitizeLogContext({ quoteRequestId: id }),
    );

    return createQuoteRequestOutputSchema.parse({
      id: quote.id,
      status: quote.status,
      createdAt: quote.createdAt.toISOString(),
    });
  }
}
