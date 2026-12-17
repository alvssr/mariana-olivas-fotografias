const FALLBACK_IMAGES: Record<string, string> = {
  Casamento:
    "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80",
  "Casamentos Intimistas":
    "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1200&q=80",
  Gestante:
    "https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=1200&q=80",
  Gestantes:
    "https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=1200&q=80",
  Família:
    "https://images.unsplash.com/photo-1511895426328-dc8714191300?auto=format&fit=crop&w=1200&q=80",
  Retrato:
    "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=1200&q=80",
  "Retratos Autorais":
    "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=1200&q=80",
};

const DEFAULT_IMAGE =
  "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80";

export function resolvePortfolioImage(item: {
  imageUrl: string;
  category: string;
}): string {
  if (item.imageUrl) {
    try {
      const host = new URL(item.imageUrl).hostname;
      if (host !== "example.com") return item.imageUrl;
    } catch {
      // URL inválida: usa a imagem editorial de fallback.
    }
  }
  return FALLBACK_IMAGES[item.category] ?? DEFAULT_IMAGE;
}
