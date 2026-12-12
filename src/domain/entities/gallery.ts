import { GalleryStatus } from "../enums/gallery-status";
import { GalleryType } from "../enums/gallery-type";
import {
  InvalidStateTransitionError,
  ValidationError,
} from "../errors/domain-error";
import { requireNonEmptyString, requireValidDate } from "./validation";

export interface GalleryProps {
  id: string;
  type: GalleryType;
  title: string;
  status?: GalleryStatus;
  pinHash?: string;
  includedPhotos?: number;
  createdAt?: Date;
  deliveredAt?: Date;
  expiresAt?: Date;
}

/**
 * Galeria de fotos. Transições de status são determinísticas e fechadas
 * (máquina de estados). Galeria privada exige hash de PIN — nenhum PIN
 * em texto plano no domínio (ADR-0006).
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
  private readonly createdAtValue: Date;
  private readonly expiresAtValue: Date | null;
  private deliveredAtValue: Date | null;
  private statusValue: GalleryStatus;

  private constructor(props: GalleryProps) {
    this.idValue = requireNonEmptyString(props.id, "ID da galeria");
    this.typeValue = props.type;
    this.titleValue = requireNonEmptyString(props.title, "Título da galeria");
    this.statusValue = props.status ?? GalleryStatus.DRAFT;
    this.pinHashValue = props.pinHash
      ? requireNonEmptyString(props.pinHash, "Hash do PIN")
      : null;
    this.includedPhotosValue = props.includedPhotos ?? 0;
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

    if (
      !Number.isInteger(this.includedPhotosValue) ||
      this.includedPhotosValue < 0
    ) {
      throw new ValidationError("Fotos inclusas deve ser inteiro >= 0.");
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
    if (
      this.expiresAtValue !== null &&
      when.getTime() > this.expiresAtValue.getTime()
    ) {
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
