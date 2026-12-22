import { Money } from "../value-objects/money";

export interface AlbumPricingInput {
  photoCount: number;
  photoPriceCents: number;
  discountMinQuantity: number;
  discountPercent: number;
  videoCount?: number;
  videoPriceCents?: number;
}

/** Cota já deduzida; o desconto é arredondado por foto e nunca incide em vídeos. */
export function priceAlbum(input: AlbumPricingInput) {
  const { photoCount, photoPriceCents, discountMinQuantity, discountPercent } = input;
  const discountApplies = discountMinQuantity > 0 && photoCount >= discountMinQuantity;
  const photoUnitPriceCents = discountApplies && photoPriceCents > 0
    ? Math.max(1, Math.round(photoPriceCents * (100 - discountPercent) / 100))
    : photoPriceCents;
  const videos = Money.fromCents(input.videoPriceCents ?? 0).multiply(input.videoCount ?? 0);
  const subtotal = Money.fromCents(photoPriceCents).multiply(photoCount).add(videos);
  const total = Money.fromCents(photoUnitPriceCents).multiply(photoCount).add(videos);
  return {
    photoUnitPriceCents,
    subtotalCents: subtotal.toCents(),
    discountCents: subtotal.subtract(total).toCents(),
    totalCents: total.toCents(),
  };
}
