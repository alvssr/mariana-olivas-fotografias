import {
  requireIntegerAtLeast,
  requireNonEmptyString,
  requireValidDate,
} from "./validation";

export interface PortfolioCollectionProps {
  id: string;
  name: string;
  description?: string;
  coverImageUrl?: string | null;
  sortOrder?: number;
  published?: boolean;
  createdAt?: Date;
}

export interface PortfolioCollectionDetailsUpdate {
  name?: string;
  description?: string;
  coverImageUrl?: string | null;
  sortOrder?: number;
  published?: boolean;
}

function normalizeOptionalImage(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Coleção editorial que agrupa ensaios do portfólio (ex.: Casamentos,
 * Gestações, Gastronomia, Editoriais) com capa própria opcional.
 */
export class PortfolioCollection {
  private readonly idValue: string;
  private nameValue: string;
  private descriptionValue: string;
  private coverImageUrlValue: string | null;
  private sortOrderValue: number;
  private publishedValue: boolean;
  private readonly createdAtValue: Date;

  private constructor(props: PortfolioCollectionProps) {
    this.idValue = requireNonEmptyString(props.id, "ID da coleção");
    this.nameValue = requireNonEmptyString(props.name, "Nome da coleção");
    this.descriptionValue = props.description?.trim() ?? "";
    this.coverImageUrlValue = normalizeOptionalImage(props.coverImageUrl);
    this.sortOrderValue = requireIntegerAtLeast(
      props.sortOrder ?? 0,
      0,
      "Ordem",
    );
    this.publishedValue = props.published ?? false;
    this.createdAtValue = requireValidDate(
      props.createdAt ?? new Date(),
      "Data de criação",
    );
  }

  static create(props: PortfolioCollectionProps): PortfolioCollection {
    return new PortfolioCollection(props);
  }

  get id(): string {
    return this.idValue;
  }

  get name(): string {
    return this.nameValue;
  }

  get description(): string {
    return this.descriptionValue;
  }

  get coverImageUrl(): string | null {
    return this.coverImageUrlValue;
  }

  get sortOrder(): number {
    return this.sortOrderValue;
  }

  get published(): boolean {
    return this.publishedValue;
  }

  get createdAt(): Date {
    return new Date(this.createdAtValue.getTime());
  }

  updateDetails(changes: PortfolioCollectionDetailsUpdate): void {
    if (changes.name !== undefined) {
      this.nameValue = requireNonEmptyString(changes.name, "Nome da coleção");
    }
    if (changes.description !== undefined) {
      this.descriptionValue = changes.description.trim();
    }
    if (changes.coverImageUrl !== undefined) {
      this.coverImageUrlValue = normalizeOptionalImage(changes.coverImageUrl);
    }
    if (changes.sortOrder !== undefined) {
      this.sortOrderValue = requireIntegerAtLeast(
        changes.sortOrder,
        0,
        "Ordem",
      );
    }
    if (changes.published !== undefined) {
      this.publishedValue = changes.published;
    }
  }

  publish(): void {
    this.publishedValue = true;
  }

  unpublish(): void {
    this.publishedValue = false;
  }
}
