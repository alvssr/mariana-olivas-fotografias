import { GalleryStatus } from "../enums/gallery-status";
import { GalleryType } from "../enums/gallery-type";
import {
  GalleryExpiredError,
  InvalidStateTransitionError,
  ValidationError,
} from "../errors/domain-error";
import { Money } from "../value-objects/money";
import { priceAlbum } from "../services/album-pricing";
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
  includedVideos?: number;
  discountMinQuantity?: number;
  discountPercent?: number;
  photoPrice?: Money;
  videoPrice?: Money;
  /** Compatibilidade com reconstituição e callers antigos. */
  extraPhotoUnitPrice?: Money;
  coverPhotoId?: string | null;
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
  [GalleryStatus.EXPIRED]: [GalleryStatus.ARCHIVED],
};

export interface GalleryDetailsUpdate {
  title?: string;
  type?: GalleryType;
  pinHash?: string | null;
  includedPhotos?: number;
  includedVideos?: number;
  discountMinQuantity?: number;
  discountPercent?: number;
  photoPrice?: Money;
  videoPrice?: Money;
  /** Compatibilidade com reconstituição e callers antigos. */
  extraPhotoUnitPrice?: Money;
  coverPhotoId?: string | null;
  expiresAt?: Date | null;
}

export class Gallery {
  private readonly idValue: string;
  private typeValue: GalleryType;
  private titleValue: string;
  private pinHashValue: string | null;
  private includedPhotosValue: number;
  private includedVideosValue: number;
  private discountMinQuantityValue: number;
  private discountPercentValue: number;
  private photoPriceValue: Money;
  private videoPriceValue: Money;
  private coverPhotoIdValue: string | null;
  private readonly createdAtValue: Date;
  private expiresAtValue: Date | null;
  private deliveredAtValue: Date | null;
  private statusValue: GalleryStatus;

  private constructor(props: GalleryProps) {
    const includedPhotos = props.includedPhotos ?? 0;
    const includedVideos = props.includedVideos ?? 0;
    this.idValue = requireNonEmptyString(props.id, "ID da galeria");
    this.typeValue = props.type;
    this.titleValue = requireNonEmptyString(props.title, "Título da galeria");
    this.statusValue = props.status ?? GalleryStatus.DRAFT;
    this.pinHashValue = props.pinHash
      ? requireNonEmptyString(props.pinHash, "Hash do PIN")
      : null;
    this.includedPhotosValue =
      this.typeValue === GalleryType.PUBLIC_EVENT ? 0 : includedPhotos;
    this.includedVideosValue =
      this.typeValue === GalleryType.PUBLIC_EVENT ? 0 : includedVideos;
    this.discountMinQuantityValue = requireIntegerAtLeast(
      props.discountMinQuantity ?? 0,
      0,
      "Quantidade mínima para desconto",
    );
    this.discountPercentValue = validateDiscount(props.discountPercent ?? 0);
    this.photoPriceValue = props.photoPrice ?? props.extraPhotoUnitPrice ?? Money.zero();
    this.videoPriceValue = props.videoPrice ?? Money.zero();
    this.coverPhotoIdValue = props.coverPhotoId
      ? requireNonEmptyString(props.coverPhotoId, "ID da foto de capa")
      : null;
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
    if (!Number.isInteger(includedVideos) || includedVideos < 0) {
      throw new ValidationError("Vídeos inclusos deve ser inteiro >= 0.");
    }
    if (this.photoPriceValue.isNegative()) {
      throw new ValidationError("Preço da foto não pode ser negativo.");
    }
    if (this.videoPriceValue.isNegative()) {
      throw new ValidationError("Preço do vídeo não pode ser negativo.");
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
    if (this.statusValue === GalleryStatus.ARCHIVED) {
      throw new ValidationError("Álbum arquivado não pode ser alterado.");
    }
    const nextExpiresAt = changes.expiresAt === undefined ? this.expiresAtValue
      : changes.expiresAt && requireValidDate(changes.expiresAt, "Data de expiração");
    const nextTitle = requireNonEmptyString(
      changes.title ?? this.titleValue,
      "Título da galeria",
    );
    const nextType = changes.type ?? this.typeValue;
    const nextPhotoPrice = changes.photoPrice ?? changes.extraPhotoUnitPrice ?? this.photoPriceValue;
    const nextVideoPrice = changes.videoPrice ?? this.videoPriceValue;
    if (nextPhotoPrice.isNegative()) {
      throw new ValidationError("Preço da foto não pode ser negativo.");
    }
    if (nextVideoPrice.isNegative()) {
      throw new ValidationError("Preço do vídeo não pode ser negativo.");
    }
    const nextIncludedPhotos =
      nextType === GalleryType.PUBLIC_EVENT
        ? 0
        : requireIntegerAtLeast(
            changes.includedPhotos ?? this.includedPhotosValue,
            0,
            "Fotos inclusas",
          );
    const nextIncludedVideos =
      nextType === GalleryType.PUBLIC_EVENT
        ? 0
        : requireIntegerAtLeast(
            changes.includedVideos ?? this.includedVideosValue,
            0,
            "Vídeos inclusos",
          );
    const nextDiscountMinQuantity = requireIntegerAtLeast(
      changes.discountMinQuantity ?? this.discountMinQuantityValue,
      0,
      "Quantidade mínima para desconto",
    );
    const nextCoverPhotoId = changes.coverPhotoId === undefined
      ? this.coverPhotoIdValue
      : changes.coverPhotoId
        ? requireNonEmptyString(changes.coverPhotoId, "ID da foto de capa")
        : null;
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
    this.includedVideosValue = nextIncludedVideos;
    this.discountMinQuantityValue = nextDiscountMinQuantity;
    this.photoPriceValue = nextPhotoPrice;
    this.videoPriceValue = nextVideoPrice;
    this.coverPhotoIdValue = nextCoverPhotoId;
    this.pinHashValue = nextPinHash;
    this.expiresAtValue = nextExpiresAt;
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

  get includedVideos(): number {
    return this.includedVideosValue;
  }

  get discountMinQuantity(): number {
    return this.discountMinQuantityValue;
  }

  get discountPercent(): number {
    return this.discountPercentValue;
  }

  get photoPrice(): Money {
    return this.photoPriceValue;
  }

  get videoPrice(): Money {
    return this.videoPriceValue;
  }

  get coverPhotoId(): string | null {
    return this.coverPhotoIdValue;
  }

  /** Alias legada para callers que ainda exibem preço de foto extra. */
  get saleUnitPrice(): Money {
    return this.photoPriceValue;
  }

  get extraPhotoUnitPrice(): Money {
    return this.photoPriceValue;
  }

  publicPhotoUnitPrice(quantity: number): Money {
    return this.typeValue === GalleryType.PUBLIC_EVENT
      ? Money.fromCents(this.priceSelection(quantity).photoUnitPriceCents)
      : this.photoPriceValue;
  }

  /** Precifica somente a parcela cobrada da seleção. */
  priceSelection(photoCount: number, videoCount = 0) {
    return priceAlbum({
      photoCount: requireIntegerAtLeast(photoCount, 0, "Quantidade de fotos"),
      videoCount,
      photoPriceCents: this.photoPrice.toCents(),
      videoPriceCents: this.videoPrice.toCents(),
      discountMinQuantity: this.discountMinQuantity,
      discountPercent: this.discountPercent,
    });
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
    return this.statusValue === GalleryStatus.EXPIRED || this.statusValue === GalleryStatus.ARCHIVED ||
      (this.expiresAtValue !== null && at.getTime() >= this.expiresAtValue.getTime());
  }

  assertNotExpired(at?: Date): void {
    if (this.isExpired(at)) throw new GalleryExpiredError();
  }

  /** Limita uma autorização temporária à janela pública do álbum. */
  availableSeconds(at: Date): number {
    if (this.isExpired(at)) return 0;
    return this.expiresAtValue ? Math.floor((this.expiresAtValue.getTime() - at.getTime()) / 1000) : Infinity;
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
