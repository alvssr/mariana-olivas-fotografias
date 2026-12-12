import { PricingError } from "../errors/domain-error";
import { Money } from "../value-objects/money";
import { PhotoSelectionSummary } from "../value-objects/photo-selection-summary";

export interface PricingInput {
  packagePrice: Money;
  includedPhotos: number;
  selectedPhotos: number;
  extraPhotoUnitPrice: Money;
}

export interface PricingBreakdown {
  packagePrice: Money;
  extraPhotoUnitPrice: Money;
  includedPhotos: number;
  selectedPhotos: number;
  extraPhotos: number;
  extraPhotosTotal: Money;
  grandTotal: Money;
}

/**
 * Cálculo exato do pacote + fotos extras (upsell), sempre em centavos
 * inteiros. Nunca usa `float`, eliminando erro IEEE 754 (ADR-0005).
 */
export class PricingCalculator {
  static calculate(input: PricingInput): PricingBreakdown {
    if (input.packagePrice.isNegative()) {
      throw new PricingError("Preço do pacote não pode ser negativo.");
    }
    if (input.extraPhotoUnitPrice.isNegative()) {
      throw new PricingError("Preço da foto extra não pode ser negativo.");
    }

    const summary = PhotoSelectionSummary.create({
      includedPhotos: input.includedPhotos,
      selectedPhotos: input.selectedPhotos,
      extraPhotoUnitPrice: input.extraPhotoUnitPrice,
    });

    const extraPhotosTotal = summary.extraPhotosTotal;
    const grandTotal = input.packagePrice.add(extraPhotosTotal);

    return {
      packagePrice: input.packagePrice,
      extraPhotoUnitPrice: input.extraPhotoUnitPrice,
      includedPhotos: summary.includedPhotos,
      selectedPhotos: summary.selectedPhotos,
      extraPhotos: summary.extraPhotos,
      extraPhotosTotal,
      grandTotal,
    };
  }
}
