import { describe, expect, it } from "vitest";
import { PricingError } from "@/domain/errors/domain-error";
import { PricingCalculator } from "@/domain/services/pricing-calculator";
import { Money } from "@/domain/value-objects/money";

describe("PricingCalculator", () => {
  it("cobra apenas o pacote quando seleção está dentro do incluso", () => {
    const breakdown = PricingCalculator.calculate({
      packagePrice: Money.fromCents(100000),
      includedPhotos: 20,
      selectedPhotos: 15,
      extraPhotoUnitPrice: Money.fromCents(2500),
    });
    expect(breakdown.extraPhotos).toBe(0);
    expect(breakdown.extraPhotosTotal.toCents()).toBe(0);
    expect(breakdown.grandTotal.toCents()).toBe(100000);
  });

  it("cobra fotos extras com precisão de centavos", () => {
    const breakdown = PricingCalculator.calculate({
      packagePrice: Money.fromCents(100000),
      includedPhotos: 20,
      selectedPhotos: 23,
      extraPhotoUnitPrice: Money.fromCents(2550),
    });
    expect(breakdown.extraPhotos).toBe(3);
    expect(breakdown.extraPhotosTotal.toCents()).toBe(7650);
    expect(breakdown.grandTotal.toCents()).toBe(107650);
  });

  it("soma exata sem acumular erro de float", () => {
    const breakdown = PricingCalculator.calculate({
      packagePrice: Money.fromCents(1),
      includedPhotos: 0,
      selectedPhotos: 3,
      extraPhotoUnitPrice: Money.fromCents(10),
    });
    expect(breakdown.grandTotal.toCents()).toBe(31);
  });

  it("permite pacote gratuito e cobra apenas extras", () => {
    const breakdown = PricingCalculator.calculate({
      packagePrice: Money.zero(),
      includedPhotos: 0,
      selectedPhotos: 2,
      extraPhotoUnitPrice: Money.fromCents(500),
    });
    expect(breakdown.grandTotal.toCents()).toBe(1000);
  });

  it("rejeita preço de pacote negativo", () => {
    expect(() =>
      PricingCalculator.calculate({
        packagePrice: Money.fromCents(-1),
        includedPhotos: 0,
        selectedPhotos: 0,
        extraPhotoUnitPrice: Money.zero(),
      }),
    ).toThrow(PricingError);
  });

  it("rejeita quantidade não inteira de fotos selecionadas", () => {
    expect(() =>
      PricingCalculator.calculate({
        packagePrice: Money.zero(),
        includedPhotos: 10,
        selectedPhotos: 10.5,
        extraPhotoUnitPrice: Money.fromCents(100),
      }),
    ).toThrow(PricingError);
  });
});
