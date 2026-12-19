import {
  requireIntegerAtLeast,
  requireNonEmptyString,
  requireValidDate,
} from "./validation";

export interface PortfolioItemProps {
  id: string;
  title: string;
  category: string;
  imageUrl: string;
  description?: string;
  featured?: boolean;
  published?: boolean;
  sortOrder?: number;
  createdAt?: Date;
}

export interface PortfolioItemDetailsUpdate {
  title?: string;
  category?: string;
  imageUrl?: string;
  description?: string;
  featured?: boolean;
  published?: boolean;
  sortOrder?: number;
}

/**
 * Item do portfólio editorial. Entidade simples com invariantes de
 * publicação explícitas (SRP — Martin, Clean Architecture).
 */
export class PortfolioItem {
  private readonly idValue: string;
  private titleValue: string;
  private categoryValue: string;
  private imageUrlValue: string;
  private descriptionValue: string;
  private readonly createdAtValue: Date;
  private featuredValue: boolean;
  private publishedValue: boolean;
  private sortOrderValue: number;

  private constructor(props: PortfolioItemProps) {
    this.idValue = requireNonEmptyString(props.id, "ID do item");
    this.titleValue = requireNonEmptyString(props.title, "Título");
    this.categoryValue = requireNonEmptyString(props.category, "Categoria");
    this.imageUrlValue = requireNonEmptyString(props.imageUrl, "URL da imagem");
    this.descriptionValue = props.description?.trim() ?? "";
    this.featuredValue = props.featured ?? false;
    this.publishedValue = props.published ?? false;
    this.sortOrderValue = requireIntegerAtLeast(
      props.sortOrder ?? 0,
      0,
      "Ordem",
    );
    this.createdAtValue = requireValidDate(
      props.createdAt ?? new Date(),
      "Data de criação",
    );
  }

  static create(props: PortfolioItemProps): PortfolioItem {
    return new PortfolioItem(props);
  }

  get id(): string {
    return this.idValue;
  }

  get title(): string {
    return this.titleValue;
  }

  get category(): string {
    return this.categoryValue;
  }

  get imageUrl(): string {
    return this.imageUrlValue;
  }

  get description(): string {
    return this.descriptionValue;
  }

  get featured(): boolean {
    return this.featuredValue;
  }

  get published(): boolean {
    return this.publishedValue;
  }

  get sortOrder(): number {
    return this.sortOrderValue;
  }

  get createdAt(): Date {
    return new Date(this.createdAtValue.getTime());
  }

  /** Edita metadados curatoriais preservando identidade e histórico. */
  updateDetails(changes: PortfolioItemDetailsUpdate): void {
    const title =
      changes.title !== undefined ? changes.title : this.titleValue;
    const category =
      changes.category !== undefined ? changes.category : this.categoryValue;
    const imageUrl =
      changes.imageUrl !== undefined ? changes.imageUrl : this.imageUrlValue;
    this.titleValue = requireNonEmptyString(title, "Título");
    this.categoryValue = requireNonEmptyString(category, "Categoria");
    this.imageUrlValue = requireNonEmptyString(imageUrl, "URL da imagem");
    if (changes.description !== undefined) {
      this.descriptionValue = changes.description.trim();
    }
    if (changes.featured !== undefined) {
      this.featuredValue = changes.featured;
    }
    if (changes.published !== undefined) {
      this.publishedValue = changes.published;
    }
    if (changes.sortOrder !== undefined) {
      this.sortOrderValue = requireIntegerAtLeast(
        changes.sortOrder,
        0,
        "Ordem",
      );
    }
  }

  publish(): void {
    this.publishedValue = true;
  }

  unpublish(): void {
    this.publishedValue = false;
  }

  markFeatured(): void {
    this.featuredValue = true;
  }

  unmarkFeatured(): void {
    this.featuredValue = false;
  }
}
