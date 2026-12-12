import type { PortfolioItem } from "@/domain/entities/portfolio-item";

export interface PortfolioListOptions {
  category?: string;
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
  save(item: PortfolioItem): Promise<void>;
  delete(id: string): Promise<void>;
}
