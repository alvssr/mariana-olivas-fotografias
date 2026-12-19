const FALLBACK_IMAGES: Record<string, string> = {
  Casamento:
    "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80",
  Casamentos:
    "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80",
  "Casamentos Intimistas":
    "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80",
  Gestante:
    "https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=1200&q=80",
  Gestantes:
    "https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=1200&q=80",
  Gestações:
    "https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=1200&q=80",
  Família:
    "https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=1200&q=80",
  Retrato:
    "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=1200&q=80",
  "Retratos Autorais":
    "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=1200&q=80",
  Editoriais:
    "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=1200&q=80",
  Gastronomia:
    "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=80",
};

const DEFAULT_IMAGE =
  "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80";

import { isDisplayableImageUrl } from "../ui/image-url";

export { isDisplayableImageUrl };

export function resolvePortfolioImage(item: {
  imageUrl: string;
  category: string;
}): string {
  if (isDisplayableImageUrl(item.imageUrl)) {
    return item.imageUrl.trim();
  }
  return FALLBACK_IMAGES[item.category] ?? DEFAULT_IMAGE;
}

export function resolvePortfolioItemImages(item: {
  imageUrl: string;
  images?: readonly string[];
  category: string;
}): string[] {
  const source =
    item.images && item.images.length > 0 ? item.images : [item.imageUrl];
  const resolved = source
    .map((image) => resolvePortfolioImage({ imageUrl: image, category: item.category }))
    .filter((image) => image.length > 0);
  return resolved.length > 0 ? resolved : [DEFAULT_IMAGE];
}
