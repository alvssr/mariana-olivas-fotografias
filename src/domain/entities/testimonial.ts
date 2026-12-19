import { ValidationError } from "../errors/domain-error";
import {
  requireIntegerAtLeast,
  requireNonEmptyString,
  requireValidDate,
} from "./validation";

export const MIN_TESTIMONIAL_LENGTH = 10;

export interface TestimonialProps {
  id: string;
  clientName: string;
  content: string;
  rating?: number | null;
  imageUrl?: string | null;
  featured?: boolean;
  published?: boolean;
  sortOrder?: number;
  createdAt?: Date;
}

export interface TestimonialDetailsUpdate {
  clientName?: string;
  content?: string;
  rating?: number | null;
  imageUrl?: string | null;
  featured?: boolean;
  published?: boolean;
  sortOrder?: number;
}

function normalizeOptionalImage(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function validateRating(value: number | null | undefined): number | null {
  if (value === undefined || value === null) return null;
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    throw new ValidationError("Nota deve ser um inteiro de 1 a 5.");
  }
  return value;
}

/**
 * Depoimento de cliente com curadoria editorial: só é exibido quando
 * publicado (menor privilégio — Saltzer & Schroeder; ADR-0010).
 */
export class Testimonial {
  private readonly idValue: string;
  private clientNameValue: string;
  private contentValue: string;
  private ratingValue: number | null;
  private imageUrlValue: string | null;
  private featuredValue: boolean;
  private publishedValue: boolean;
  private sortOrderValue: number;
  private readonly createdAtValue: Date;

  private constructor(props: TestimonialProps) {
    this.idValue = requireNonEmptyString(props.id, "ID do depoimento");
    this.clientNameValue = requireNonEmptyString(
      props.clientName,
      "Nome do cliente",
    );
    this.contentValue = this.validateContent(props.content);
    this.ratingValue = validateRating(props.rating);
    this.imageUrlValue = normalizeOptionalImage(props.imageUrl);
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

  private validateContent(value: string): string {
    const content = requireNonEmptyString(value, "Depoimento");
    if (content.length < MIN_TESTIMONIAL_LENGTH) {
      throw new ValidationError(
        `Depoimento deve ter ao menos ${MIN_TESTIMONIAL_LENGTH} caracteres.`,
      );
    }
    return content;
  }

  static create(props: TestimonialProps): Testimonial {
    return new Testimonial(props);
  }

  get id(): string {
    return this.idValue;
  }

  get clientName(): string {
    return this.clientNameValue;
  }

  get content(): string {
    return this.contentValue;
  }

  get rating(): number | null {
    return this.ratingValue;
  }

  get imageUrl(): string | null {
    return this.imageUrlValue;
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

  updateDetails(changes: TestimonialDetailsUpdate): void {
    if (changes.clientName !== undefined) {
      this.clientNameValue = requireNonEmptyString(
        changes.clientName,
        "Nome do cliente",
      );
    }
    if (changes.content !== undefined) {
      this.contentValue = this.validateContent(changes.content);
    }
    if (changes.rating !== undefined) {
      this.ratingValue = validateRating(changes.rating);
    }
    if (changes.imageUrl !== undefined) {
      this.imageUrlValue = normalizeOptionalImage(changes.imageUrl);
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
}
