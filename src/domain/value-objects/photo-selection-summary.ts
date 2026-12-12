import { PricingError } from "../errors/domain-error";
import { Money } from "./money";

export interface PhotoSelectionSummaryProps {
  includedPhotos: number;
  selectedPhotos: number;
  extraPhotoUnitPrice: Money;
}

/**
 * Resumo da seleção de fotos de uma galeria: quantas estão dentro do
 * pacote e quantas são extras. Cálculo puramente inteiro em centavos,
 * sem ponto flutuante (IEEE 754).
 */
export class PhotoSelectionSummary {
  private constructor(
    readonly includedPhotos: number,
    readonly selectedPhotos: number,
    readonly extraPhotoUnitPrice: Money,
  ) {}

  static create(props: PhotoSelectionSummaryProps): PhotoSelectionSummary {
    if (
      !Number.isInteger(props.includedPhotos) ||
      props.includedPhotos < 0
    ) {
      throw new PricingError("Quantidade de fotos inclusas deve ser inteira >= 0.");
    }
    if (!Number.isInteger(props.selectedPhotos) || props.selectedPhotos < 0) {
      throw new PricingError("Quantidade de fotos selecionadas deve ser inteira >= 0.");
    }
    if (props.extraPhotoUnitPrice.isNegative()) {
      throw new PricingError("Preço unitário de foto extra não pode ser negativo.");
    }
    return new PhotoSelectionSummary(
      props.includedPhotos,
      props.selectedPhotos,
      props.extraPhotoUnitPrice,
    );
  }

  get extraPhotos(): number {
    return Math.max(0, this.selectedPhotos - this.includedPhotos);
  }

  get remainingIncluded(): number {
    return Math.max(0, this.includedPhotos - this.selectedPhotos);
  }

  get isWithinIncluded(): boolean {
    return this.selectedPhotos <= this.includedPhotos;
  }

  get extraPhotosTotal(): Money {
    return this.extraPhotoUnitPrice.multiply(this.extraPhotos);
  }
}
