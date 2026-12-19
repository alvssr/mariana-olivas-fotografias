import { ValidationError } from "../errors/domain-error";
import {
  requireIntegerAtLeast,
  requireNonEmptyString,
  requireValidDate,
} from "./validation";

export const MAX_PORTFOLIO_IMAGES = 30;

export interface PortfolioItemProps {
  id: string;
  title: string;
  category: string;
  imageUrl: string;
  images?: readonly string[];
  collectionId?: string | null;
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
  images?: readonly string[];
  collectionId?: string | null;
  description?: string;
  featured?: boolean;
  published?: boolean;
  sortOrder?: number;
}

function normalizeImages(images: readonly string[]): string[] {
  if (!Array.isArray(images) || images.length === 0) {
    throw new ValidationError("Informe ao menos uma imagem para o ensaio.");
  }
  if (images.length > MAX_PORTFOLIO_IMAGES) {
    throw new ValidationError(
      `O ensaio pode ter no máximo ${MAX_PORTFOLIO_IMAGES} imagens.`,
    );
  }
  const normalized: string[] = [];
  for (const image of images) {
    const value = requireNonEmptyString(image, "URL da imagem");
    if (!normalized.includes(value)) {
      normalized.push(value);
    }
  }
  return normalized;
}

function normalizeCollectionId(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Item do portfólio editorial com múltiplas imagens ordenadas e vínculo
 * opcional a uma coleção. Entidade pura (Clean Architecture — Martin).
 */
export class PortfolioItem {
  private readonly idValue: string;
  private titleValue: string;
  private categoryValue: string;
  private imageUrlValue: string;
  private imagesValue: string[];
  private collectionIdValue: string | null;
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
    const images =
      props.images !== undefined && props.images.length > 0
        ? normalizeImages(props.images)
        : [this.imageUrlValue];
    if (!images.includes(this.imageUrlValue)) {
      throw new ValidationError("A capa deve ser uma das imagens do ensaio.");
    }
    this.imagesValue = images;
    this.collectionIdValue = normalizeCollectionId(props.collectionId);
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

  /** URL da imagem de capa (primeiro item ou capa explícita). */
  get imageUrl(): string {
    return this.imageUrlValue;
  }

  get images(): string[] {
    return [...this.imagesValue];
  }

  get collectionId(): string | null {
    return this.collectionIdValue;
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
    const requestedCover =
      changes.imageUrl !== undefined ? changes.imageUrl : this.imageUrlValue;
    const cover = requireNonEmptyString(requestedCover, "URL da imagem");
    let nextImages: string[];
    if (changes.images !== undefined) {
      nextImages = normalizeImages(changes.images);
      if (!nextImages.includes(cover)) {
        if (changes.imageUrl !== undefined) {
          throw new ValidationError("A capa deve ser uma das imagens do ensaio.");
        }
        // Removeu a capa atual sem indicar outra: assume a primeira imagem.
        this.imageUrlValue = nextImages[0]!;
      } else {
        this.imageUrlValue = cover;
      }
    } else if (changes.imageUrl !== undefined) {
      nextImages = this.imagesValue.includes(cover)
        ? [...this.imagesValue]
        : [cover, ...this.imagesValue.filter((image) => image !== this.imageUrlValue)];
      this.imageUrlValue = cover;
    } else {
      nextImages = [...this.imagesValue];
    }
    this.titleValue = requireNonEmptyString(title, "Título");
    this.categoryValue = requireNonEmptyString(category, "Categoria");
    this.imagesValue = nextImages;
    if (changes.collectionId !== undefined) {
      this.collectionIdValue = normalizeCollectionId(changes.collectionId);
    }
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
