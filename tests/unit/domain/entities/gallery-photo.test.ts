import { describe, expect, it } from "vitest";
import { GalleryPhoto } from "@/domain/entities/gallery-photo";
import {
  BusinessRuleError,
  ValidationError,
} from "@/domain/errors/domain-error";

const base = {
  id: "photo-1",
  galleryId: "gallery-1",
  fileName: "IMG_0001.jpg",
  originalKey: "originals/IMG_0001.jpg",
  previewKey: "previews/IMG_0001.jpg",
  width: 6000,
  height: 4000,
};

describe("GalleryPhoto", () => {
  it("cria foto com defaults", () => {
    const photo = GalleryPhoto.create(base);
    expect(photo.selected).toBe(false);
    expect(photo.paid).toBe(false);
    expect(photo.orderId).toBeNull();
    expect(photo.displayOrder).toBe(0);
  });

  it("seleciona e desmarca", () => {
    const photo = GalleryPhoto.create(base);
    photo.select();
    expect(photo.selected).toBe(true);
    photo.unselect();
    expect(photo.selected).toBe(false);
  });

  it("marca foto como paga em um pedido", () => {
    const photo = GalleryPhoto.create(base);
    photo.markPaid("order-1");
    expect(photo.paid).toBe(true);
    expect(photo.orderId).toBe("order-1");
  });

  it("é idempotente ao marcar o mesmo pedido", () => {
    const photo = GalleryPhoto.create(base);
    photo.markPaid("order-1");
    expect(() => photo.markPaid("order-1")).not.toThrow();
  });

  it("bloqueia pagamento em pedido diferente", () => {
    const photo = GalleryPhoto.create(base);
    photo.markPaid("order-1");
    expect(() => photo.markPaid("order-2")).toThrow(BusinessRuleError);
  });

  it("rejeita foto paga sem pedido", () => {
    expect(() =>
      GalleryPhoto.create({ ...base, paid: true }),
    ).toThrow(BusinessRuleError);
  });

  it("rejeita dimensões inválidas", () => {
    expect(() => GalleryPhoto.create({ ...base, width: 0 })).toThrow(
      ValidationError,
    );
    expect(() => GalleryPhoto.create({ ...base, height: 1.2 })).toThrow(
      ValidationError,
    );
  });

  it("rejeita chave do original vazia", () => {
    expect(() =>
      GalleryPhoto.create({ ...base, originalKey: " " }),
    ).toThrow(ValidationError);
  });

  it("rejeita ordem de exibição negativa", () => {
    expect(() =>
      GalleryPhoto.create({ ...base, displayOrder: -1 }),
    ).toThrow(ValidationError);
  });
});
