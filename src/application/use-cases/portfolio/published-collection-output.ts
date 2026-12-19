import type { PortfolioCollectionOutput } from "@/application/dtos/portfolio";
import type { PortfolioCollectionRepository } from "@/application/ports/portfolio-collection.repository";
import type { PortfolioRepository } from "@/application/ports/portfolio.repository";

/**
 * Monta a vitrine pública das coleções: capa explícita ou, na ausência,
 * a capa do primeiro ensaio publicado da coleção.
 */
export async function listPublishedCollectionOutputs(
  collections: PortfolioCollectionRepository,
  portfolio: PortfolioRepository,
): Promise<PortfolioCollectionOutput[]> {
  const published = await collections.listPublished();
  return Promise.all(
    published.map(async (collection) => {
      const itemCount = await portfolio.countPublishedByCollection(collection.id);
      let coverImageUrl = collection.coverImageUrl;
      if (!coverImageUrl) {
        const firstPage = await portfolio.listPublished({
          collectionId: collection.id,
          cursor: null,
          limit: 1,
        });
        coverImageUrl = firstPage.items[0]?.imageUrl ?? null;
      }
      return {
        id: collection.id,
        name: collection.name,
        description: collection.description,
        coverImageUrl,
        itemCount,
        sortOrder: collection.sortOrder,
      };
    }),
  );
}
