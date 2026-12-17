export interface PortfolioItemDto {
  id: string;
  title: string;
  category: string;
  imageUrl: string;
  description: string;
  featured: boolean;
  createdAt: string;
}

export interface PortfolioListResponse {
  items: PortfolioItemDto[];
  nextCursor: string | null;
}
