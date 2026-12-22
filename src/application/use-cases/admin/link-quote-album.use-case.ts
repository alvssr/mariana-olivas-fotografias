import { linkQuoteAlbumInputSchema } from "@/application/dtos/admin";
import { NotFoundError } from "@/application/errors/application-error";
import type { UnitOfWorkPort } from "@/application/ports/unit-of-work.port";
import { GalleryType } from "@/domain/enums/gallery-type";
import { isWonQuoteStatus } from "@/domain/enums/quote-request-status";
import { BusinessRuleError } from "@/domain/errors/domain-error";

/** Vincula um álbum privado existente a um orçamento já fechado. */
export class LinkQuoteAlbumUseCase {
  constructor(private readonly deps: { unitOfWork: UnitOfWorkPort }) {}

  async execute(rawInput: unknown) {
    const { quoteRequestId, galleryId } = linkQuoteAlbumInputSchema.parse(rawInput);
    return this.deps.unitOfWork.run(async (tx) => {
      const quote = await tx.quoteRequests.findById(quoteRequestId, "for-update");
      if (!quote) throw new NotFoundError("Solicitação de orçamento");
      if (!isWonQuoteStatus(quote.status)) {
        throw new BusinessRuleError("Vincule álbuns apenas a orçamentos ganhos.");
      }
      const gallery = await tx.galleries.findById(galleryId, "for-purchase");
      if (!gallery || gallery.type !== GalleryType.PRIVATE) {
        throw new NotFoundError("Álbum privado");
      }
      quote.linkGallery(gallery.id);
      await tx.quoteRequests.saveGalleryLink(quote);
      return { id: quote.id, linkedGalleryId: gallery.id };
    });
  }
}
