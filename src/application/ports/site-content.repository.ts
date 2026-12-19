import type { SiteContent, SiteContentDetailsUpdate } from "@/domain/entities/site-content";

/**
 * Conteúdo editorial único da vitrine e dados públicos do estúdio. Retorna `null`
 * enquanto a fotógrafa ainda não personalizou, permitindo fallback.
 */
export interface SiteContentRepository {
  get(): Promise<SiteContent | null>;
  updateDetails(changes: SiteContentDetailsUpdate, updatedAt: Date): Promise<SiteContent>;
}
