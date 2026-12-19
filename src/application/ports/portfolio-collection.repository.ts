import type { PortfolioCollection } from "@/domain/entities/portfolio-collection";

export interface PortfolioCollectionRepository {
  findById(id: string): Promise<PortfolioCollection | null>;
  /** Lista completa para o painel administrativo, incluindo rascunhos. */
  listAll(): Promise<PortfolioCollection[]>;
  listPublished(): Promise<PortfolioCollection[]>;
  save(collection: PortfolioCollection): Promise<void>;
  delete(id: string): Promise<void>;
}
