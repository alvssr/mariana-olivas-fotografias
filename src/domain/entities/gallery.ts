import { GalleryStatus } from "../enums/gallery-status";
import { GalleryType } from "../enums/gallery-type";
import {
  GalleryExpiredError,
  InvalidStateTransitionError,
  ValidationError,
} from "../errors/domain-error";
import { Money } from "../value-objects/money";
import { requireNonEmptyString, requireValidDate } from "./validation";

export interface GalleryProps {
  id: string;
  type: GalleryType;
  title: string;
  status?: GalleryStatus;
  pinHash?: string;
  includedPhotos?: number;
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

export class Gallery {
  private readonly idValue: string;
  private readonly typeValue: GalleryType;
  private readonly titleValue: string;
  private readonly pinHashValue: string | null;
  private readonly includedPhotosValue: number;
  private readonly extraPhotoUnitPriceValue: Money;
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
