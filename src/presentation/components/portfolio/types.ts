export interface PortfolioItemDto {
  id: string;
  title: string;
  category: string;
  imageUrl: string;
  images: string[];
  collectionId: string | null;
  description: string;
  featured: boolean;
  createdAt: string;
}

export interface PortfolioCollectionDto {
  id: string;
  name: string;
  description: string;
  coverImageUrl: string | null;
  itemCount: number;
  sortOrder: number;
}

export interface PortfolioListResponse {
  items: PortfolioItemDto[];
  nextCursor: string | null;
  collections?: PortfolioCollectionDto[];
}
