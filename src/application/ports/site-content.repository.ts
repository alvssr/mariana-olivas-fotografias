import type { SiteContent, SiteContentDetailsUpdate } from "@/domain/entities/site-content";

/**
 * Conteúdo editorial único da vitrine (Hero + Sobre). Retorna `null`
 * enquanto a fotógrafa ainda não personalizou, permitindo fallback.
 */
export interface SiteContentRepository {
  get(): Promise<SiteContent | null>;
  updateDetails(changes: SiteContentDetailsUpdate, updatedAt: Date): Promise<SiteContent>;
}
