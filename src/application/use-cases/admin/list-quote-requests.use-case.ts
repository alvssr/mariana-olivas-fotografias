import {
  listQuoteRequestsOutputSchema,
  type ListQuoteRequestsOutput,
} from "@/application/dtos/admin";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";

export interface ListQuoteRequestsDeps {
  quoteRequests: QuoteRequestRepository;
}

export class ListQuoteRequestsUseCase {
  constructor(private readonly deps: ListQuoteRequestsDeps) {}

  async execute(): Promise<ListQuoteRequestsOutput> {
    const quotes = await this.deps.quoteRequests.listAll();
    const items = [...quotes]
      .sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime() ||
          a.id.localeCompare(b.id),
      )
      .map((quote) => ({
        id: quote.id,
        clientName: quote.clientName,
        email: quote.email.value,
        phone: quote.phone.value,
        eventType: quote.eventType,
        eventDate: quote.eventDate.toISOString(),
        location: quote.location,
        message: quote.message,
        status: quote.status,
        linkedProposalId: quote.linkedProposalId,
        createdAt: quote.createdAt.toISOString(),
      }));

    return listQuoteRequestsOutputSchema.parse({ items });
  }
}
