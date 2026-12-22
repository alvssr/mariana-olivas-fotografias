import { isDisplayableImageUrl } from "../ui/image-url";

export { isDisplayableImageUrl };

/**
 * Retorna a URL de imagem persistida e exibível, ou `null` quando ausente/inválida.
 * Não há fallback externo fixo: sem imagem no acervo, o componente exibe um placeholder.
 */
export function resolvePortfolioImage(item: {
  imageUrl: string;
}): string | null {
  return isDisplayableImageUrl(item.imageUrl) ? item.imageUrl.trim() : null;
}

export function resolvePortfolioItemImages(item: {
  imageUrl: string;
  images?: readonly string[];
}): string[] {
  const source =
    item.images && item.images.length > 0 ? item.images : [item.imageUrl];
  return source
    .map((imageUrl) => resolvePortfolioImage({ imageUrl }))
    .filter((image): image is string => image !== null);
}
