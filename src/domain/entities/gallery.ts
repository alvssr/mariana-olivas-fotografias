import { GalleryStatus } from "../enums/gallery-status";
import { GalleryType } from "../enums/gallery-type";
import {
  GalleryExpiredError,
  InvalidStateTransitionError,
  ValidationError,
} from "../errors/domain-error";
import { Money } from "../value-objects/money";
import {
  requireIntegerAtLeast,
  requireNonEmptyString,
  requireValidDate,
} from "./validation";

export interface GalleryProps {
  id: string;
  type: GalleryType;
  title: string;
  status?: GalleryStatus;
  pinHash?: string;
  includedPhotos?: number;
  discountPercent?: number;
  extraPhotoUnitPrice?: Money;
  createdAt?: Date;
  deliveredAt?: Date;
  expiresAt?: Date;
}

/**
 * Galeria de fotos. TransiÃ§Ãµes de status sÃ£o determinÃ­sticas e fechadas
 * (mÃ¡quina de estados). Galeria privada exige hash de PIN â€” nenhum PIN
 * em texto plano no domÃ­nio (ADR-0006).
 */
const GALLERY_TRANSITIONS: Record<GalleryStatus, readonly GalleryStatus[]> = {
  [GalleryStatus.DRAFT]: [GalleryStatus.PROCESSING, GalleryStatus.ARCHIVED],
  [GalleryStatus.PROCESSING]: [GalleryStatus.READY, GalleryStatus.ARCHIVED],
  [GalleryStatus.READY]: [GalleryStatus.DELIVERED, GalleryStatus.ARCHIVED],
  [GalleryStatus.DELIVERED]: [GalleryStatus.ARCHIVED, GalleryStatus.EXPIRED],
  [GalleryStatus.ARCHIVED]: [],
  [GalleryStatus.EXPIRED]: [],
};

export interface GalleryDetailsUpdate {
  title?: string;
  type?: GalleryType;
  pinHash?: string | null;
  includedPhotos?: number;
  discountPercent?: number;
  extraPhotoUnitPrice?: Money;
}

export class Gallery {
  private readonly idValue: string;
  private typeValue: GalleryType;
  private titleValue: string;
  private pinHashValue: string | null;
  private includedPhotosValue: number;
  private discountPercentValue: number;
  private extraPhotoUnitPriceValue: Money;
  private readonly createdAtValue: Date;
  private readonly expiresAtValue: Date | null;
  private deliveredAtValue: Date | null;
  private statusValue: GalleryStatus;

  private constructor(props: GalleryProps) {
    const includedPhotos = props.includedPhotos ?? 0;
    this.idValue = requireNonEmptyString(props.id, "ID da galeria");
    this.typeValue = props.type;
    this.titleValue = requireNonEmptyString(props.title, "Título da galeria");
    this.statusValue = props.status ?? GalleryStatus.DRAFT;
    this.pinHashValue = props.pinHash
      ? requireNonEmptyString(props.pinHash, "Hash do PIN")
      : null;
    this.includedPhotosValue =
      this.typeValue === GalleryType.PUBLIC_EVENT ? 0 : includedPhotos;
    this.discountPercentValue = validateDiscount(props.discountPercent ?? 0);
    this.extraPhotoUnitPriceValue =
      props.extraPhotoUnitPrice ?? Money.zero();
    this.createdAtValue = requireValidDate(
      props.createdAt ?? new Date(),
      "Data de criação",
    );
    this.deliveredAtValue = props.deliveredAt
      ? requireValidDate(props.deliveredAt, "Data de entrega")
      : null;
    this.expiresAtValue = props.expiresAt
      ? requireValidDate(props.expiresAt, "Data de expiração")
      : null;

    if (!Number.isInteger(includedPhotos) || includedPhotos < 0) {
      throw new ValidationError("Fotos inclusas deve ser inteiro >= 0.");
    }
    if (this.extraPhotoUnitPriceValue.isNegative()) {
      throw new ValidationError("Preço da foto extra não pode ser negativo.");
    }
    if (this.typeValue === GalleryType.PRIVATE && this.pinHashValue === null) {
      throw new ValidationError("Galeria privada exige PIN cadastrado.");
    }
  }

  static create(props: GalleryProps): Gallery {
    return new Gallery(props);
  }

  /** Edita metadados e configurações preservando status e histórico. */
  updateDetails(changes: GalleryDetailsUpdate): void {
    const nextTitle = requireNonEmptyString(
      changes.title ?? this.titleValue,
      "Título da galeria",
    );
    const nextType = changes.type ?? this.typeValue;
    const nextPrice = changes.extraPhotoUnitPrice ?? this.extraPhotoUnitPriceValue;
    if (nextPrice.isNegative()) {
      throw new ValidationError("Preço da foto extra não pode ser negativo.");
    }
    const nextIncludedPhotos =
      nextType === GalleryType.PUBLIC_EVENT
        ? 0
        : requireIntegerAtLeast(
            changes.includedPhotos ?? this.includedPhotosValue,
            0,
            "Fotos inclusas",
          );
    let nextPinHash =
      changes.pinHash !== undefined ? changes.pinHash : this.pinHashValue;
    if (nextType === GalleryType.PUBLIC_EVENT) {
      nextPinHash = null;
    } else if (!nextPinHash) {
      throw new ValidationError("Galeria privada exige PIN cadastrado.");
    }

    this.discountPercentValue = validateDiscount(changes.discountPercent ?? this.discountPercentValue);
    this.titleValue = nextTitle;
    this.typeValue = nextType;
    this.includedPhotosValue = nextIncludedPhotos;
    this.extraPhotoUnitPriceValue = nextPrice;
    this.pinHashValue = nextPinHash;
  }

  get id(): string {
    return this.idValue;
  }

  get type(): GalleryType {
    return this.typeValue;
  }

  get title(): string {
    return this.titleValue;
  }

  get status(): GalleryStatus {
    return this.statusValue;
  }

  get pinHash(): string | null {
    return this.pinHashValue;
  }

  get includedPhotos(): number {
    return this.includedPhotosValue;
  }

  get discountPercent(): number {
    return this.discountPercentValue;
  }

  get saleUnitPrice(): Money {
    const cents = this.extraPhotoUnitPrice.toCents();
    return Money.fromCents(cents === 0 ? 0 : Math.max(1, Math.round(cents * (100 - this.discountPercent) / 100)));
  }

  get extraPhotoUnitPrice(): Money {
    return this.extraPhotoUnitPriceValue;
  }


  get createdAt(): Date {
    return new Date(this.createdAtValue.getTime());
  }

  get deliveredAt(): Date | null {
    return this.deliveredAtValue
      ? new Date(this.deliveredAtValue.getTime())
      : null;
  }

  get expiresAt(): Date | null {
    return this.expiresAtValue ? new Date(this.expiresAtValue.getTime()) : null;
  }

  get isPrivate(): boolean {
    return this.typeValue === GalleryType.PRIVATE;
  }

  get isDelivered(): boolean {
    return this.statusValue === GalleryStatus.DELIVERED;
  }

  isExpired(at: Date = new Date()): boolean {
    return this.statusValue === GalleryStatus.EXPIRED ||
      (this.expiresAtValue !== null && at.getTime() >= this.expiresAtValue.getTime());
  }

  assertNotExpired(at?: Date): void {
    if (this.isExpired(at)) throw new GalleryExpiredError();
  }

  private assertTransition(to: GalleryStatus): void {
    if (!GALLERY_TRANSITIONS[this.statusValue].includes(to)) {
      throw new InvalidStateTransitionError("Gallery", this.statusValue, to);
    }
  }

  startProcessing(): void {
    this.assertTransition(GalleryStatus.PROCESSING);
    this.statusValue = GalleryStatus.PROCESSING;
  }

  markReady(): void {
    this.assertTransition(GalleryStatus.READY);
    this.statusValue = GalleryStatus.READY;
  }

  deliver(at: Date = new Date()): void {
    const when = requireValidDate(at, "Data de entrega");
    this.assertTransition(GalleryStatus.DELIVERED);
    if (this.isExpired(when)) {
      throw new ValidationError("Galeria expirada não pode ser entregue.");
    }
    this.statusValue = GalleryStatus.DELIVERED;
    this.deliveredAtValue = when;
  }

  archive(): void {
    this.assertTransition(GalleryStatus.ARCHIVED);
    this.statusValue = GalleryStatus.ARCHIVED;
  }

  expire(): void {
    this.assertTransition(GalleryStatus.EXPIRED);
    this.statusValue = GalleryStatus.EXPIRED;
  }
}

function validateDiscount(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 99) {
    throw new ValidationError("Desconto deve estar entre 0 e 99%.");
  }
  return value;
}
