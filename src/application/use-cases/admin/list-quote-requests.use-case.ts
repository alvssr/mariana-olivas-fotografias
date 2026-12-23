import {
  listQuoteRequestsOutputSchema,
  type ListQuoteRequestsOutput,
} from "@/application/dtos/admin";
import type { QuoteRequestRepository } from "@/application/ports/quote-request.repository";
import type { GalleryRepository } from "@/application/ports/gallery.repository";
import { GalleryType } from "@/domain/enums/gallery-type";

export interface ListQuoteRequestsDeps {
  quoteRequests: QuoteRequestRepository;
  galleries: GalleryRepository;
}

export class ListQuoteRequestsUseCase {
  constructor(private readonly deps: ListQuoteRequestsDeps) {}

  async execute(): Promise<ListQuoteRequestsOutput> {
    const [quotes, galleries] = await Promise.all([
      this.deps.quoteRequests.listAll(),
      this.deps.galleries.listAll(),
    ]);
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
        eventTime: quote.eventTime,
        location: quote.location,
        message: quote.message,
        status: quote.status,
        linkedProposalId: quote.linkedProposalId,
        linkedGalleryId: quote.linkedGalleryId,
        createdAt: quote.createdAt.toISOString(),
      }));

    const privateAlbums = galleries
      .filter((gallery) => gallery.type === GalleryType.PRIVATE)
      .map((gallery) => ({
        id: gallery.id,
        title: gallery.title,
        status: gallery.status,
        hasPin: Boolean(gallery.pinHash),
      }));
    return listQuoteRequestsOutputSchema.parse({ items, privateAlbums });
  }
}
