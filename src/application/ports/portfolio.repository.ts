import type { PortfolioItem } from "@/domain/entities/portfolio-item";

export interface PortfolioListOptions {
  category?: string;
  collectionId?: string;
  cursor?: string | null;
  limit: number;
}

export interface PortfolioPage {
  items: PortfolioItem[];
  nextCursor: string | null;
}

export interface PortfolioRepository {
  findById(id: string): Promise<PortfolioItem | null>;
  listPublished(options: PortfolioListOptions): Promise<PortfolioPage>;
  /** Lista completa para o painel administrativo, incluindo rascunhos. */
  listAll(): Promise<PortfolioItem[]>;
  countPublishedByCollection(collectionId: string): Promise<number>;
  /** Remove o vínculo dos ensaios de uma coleção antes de excluí-la. */
  detachCollection(collectionId: string): Promise<void>;
  save(item: PortfolioItem): Promise<void>;
  delete(id: string): Promise<void>;
}
