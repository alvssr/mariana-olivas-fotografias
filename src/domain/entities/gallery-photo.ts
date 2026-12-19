import { BusinessRuleError } from "../errors/domain-error";
import { GalleryMediaType } from "../enums/gallery-media-type";
import { requireIntegerAtLeast, requireNonEmptyString } from "./validation";

export interface GalleryPhotoProps {
  id: string;
  galleryId: string;
  fileName: string;
  originalKey: string;
  previewKey?: string;
  width: number;
  height: number;
  selected?: boolean;
  paid?: boolean;
  includedInPackage?: boolean;
  orderId?: string;
  displayOrder?: number;
  mediaType?: GalleryMediaType;
}

/**
 * Foto pertencente a uma galeria. Indica se foi selecionada pelo cliente
 * e se o original já foi pago — base para autorização de download
 * (least privilege; ADR-0006).
 */
export class GalleryPhoto {
  private readonly idValue: string;
  private readonly galleryIdValue: string;
  private readonly fileNameValue: string;
  private readonly originalKeyValue: string;
  private previewKeyValue: string | null;  private readonly widthValue: number;
  private readonly heightValue: number;
  private readonly displayOrderValue: number;
  private readonly mediaTypeValue: GalleryMediaType;
  private selectedValue: boolean;
  private paidValue: boolean;
  readonly includedInPackage: boolean;
  private orderIdValue: string | null;

  private constructor(props: GalleryPhotoProps) {
    this.idValue = requireNonEmptyString(props.id, "ID da foto");
    this.galleryIdValue = requireNonEmptyString(props.galleryId, "ID da galeria");
    this.fileNameValue = requireNonEmptyString(props.fileName, "Nome do arquivo");
    this.originalKeyValue = requireNonEmptyString(
      props.originalKey,
      "Chave do original",
    );
    this.previewKeyValue = props.previewKey
      ? requireNonEmptyString(props.previewKey, "Chave da prévia")
      : null;
    this.widthValue = requireIntegerAtLeast(props.width, 1, "Largura");
    this.heightValue = requireIntegerAtLeast(props.height, 1, "Altura");
    this.displayOrderValue = requireIntegerAtLeast(
      props.displayOrder ?? 0,
      0,
      "Ordem de exibição",
    );
    this.mediaTypeValue = props.mediaType ?? GalleryMediaType.PHOTO;
    this.selectedValue = props.selected ?? false;
    this.paidValue = props.paid ?? false;
    this.includedInPackage = props.includedInPackage ?? false;
    this.orderIdValue = props.orderId
      ? requireNonEmptyString(props.orderId, "ID do pedido")
      : null;

    if (this.paidValue && this.orderIdValue === null) {
      throw new BusinessRuleError("Foto paga deve estar vinculada a um pedido.");
    }
  }

  static create(props: GalleryPhotoProps): GalleryPhoto {
    return new GalleryPhoto(props);
  }

  get id(): string {
    return this.idValue;
  }

  get galleryId(): string {
    return this.galleryIdValue;
  }

  get fileName(): string {
    return this.fileNameValue;
  }

  get originalKey(): string {
    return this.originalKeyValue;
  }

  get previewKey(): string | null {
    return this.previewKeyValue;
  }

  get width(): number {
    return this.widthValue;
  }

  get height(): number {
    return this.heightValue;
  }

  get displayOrder(): number {
    return this.displayOrderValue;
  }

  get mediaType(): GalleryMediaType {
    return this.mediaTypeValue;
  }

  get selected(): boolean {
    return this.selectedValue;
  }

  get paid(): boolean {
    return this.paidValue;
  }

  get orderId(): string | null {
    return this.orderIdValue;
  }

  select(): void {
    this.selectedValue = true;
  }

  /** Associa a versão de pré-visualização com marca d'água (Sharp). */
  attachPreview(previewKey: string): void {
    this.previewKeyValue = requireNonEmptyString(previewKey, "Chave da prévia");
  }

  unselect(): void {
    this.selectedValue = false;
  }

  markPaid(orderId: string): void {
    const normalizedOrderId = requireNonEmptyString(orderId, "ID do pedido");
    if (this.paidValue && this.orderIdValue !== normalizedOrderId) {
      throw new BusinessRuleError("Foto já paga em outro pedido.");
    }
    this.paidValue = true;
    this.orderIdValue = normalizedOrderId;
  }
}
