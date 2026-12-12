import { describe, expect, it } from "vitest";
import { PricingError } from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";
import { PhotoSelectionSummary } from "@/domain/value-objects/photo-selection-summary";

describe("PhotoSelectionSummary", () => {
  it("calcula fotos dentro do pacote", () => {
    const summary = PhotoSelectionSummary.create({
      includedPhotos: 20,
      selectedPhotos: 15,
      extraPhotoUnitPrice: Money.fromCents(2500),
    });
    expect(summary.extraPhotos).toBe(0);
    expect(summary.remainingIncluded).toBe(5);
    expect(summary.isWithinIncluded).toBe(true);
    expect(summary.extraPhotosTotal.toCents()).toBe(0);
  });

  it("calcula fotos extras e total exato", () => {
    const summary = PhotoSelectionSummary.create({
      includedPhotos: 20,
      selectedPhotos: 23,
      extraPhotoUnitPrice: Money.fromCents(2500),
    });
    expect(summary.extraPhotos).toBe(3);
    expect(summary.remainingIncluded).toBe(0);
    expect(summary.isWithinIncluded).toBe(false);
    expect(summary.extraPhotosTotal.toCents()).toBe(7500);
  });

  it("aceita pacote com zero fotos inclusas", () => {
    const summary = PhotoSelectionSummary.create({
      includedPhotos: 0,
      selectedPhotos: 2,
      extraPhotoUnitPrice: Money.fromCents(1000),
    });
    expect(summary.extraPhotos).toBe(2);
    expect(summary.extraPhotosTotal.toCents()).toBe(2000);
  });

  it("rejeita quantidades negativas ou fracionárias", () => {
    expect(() =>
      PhotoSelectionSummary.create({
        includedPhotos: -1,
        selectedPhotos: 2,
        extraPhotoUnitPrice: Money.zero(),
      }),
    ).toThrow(PricingError);
    expect(() =>
      PhotoSelectionSummary.create({
        includedPhotos: 2,
        selectedPhotos: 1.5,
        extraPhotoUnitPrice: Money.zero(),
      }),
    ).toThrow(PricingError);
  });

  it("rejeita preço unitário negativo", () => {
    expect(() =>
      PhotoSelectionSummary.create({
        includedPhotos: 2,
        selectedPhotos: 3,
        extraPhotoUnitPrice: Money.fromCents(-100),
      }),
    ).toThrow(PricingError);
  });
});
