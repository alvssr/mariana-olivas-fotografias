import { describe, expect, it } from "vitest";
import { InvalidGalleryPinError } from "@/domain/errors/domain-error";
import { GalleryPin } from "@/domain/value-objects/gallery-pin";

describe("GalleryPin", () => {
  it("aceita PIN alfanumérico", () => {
    expect(GalleryPin.create("Ab1948").length).toBe(6);
    expect(GalleryPin.create(" 194827 ").value).toBe("194827");
  });

  it("mascara o valor em toString para não vazar em logs", () => {
    const pin = GalleryPin.create("Ab1948");
    expect(pin.toString()).toBe("••••••");
    expect(pin.value).toBe("Ab1948");
  });

  it("rejeita tamanho fora do intervalo", () => {
    expect(() => GalleryPin.create("123")).toThrow(InvalidGalleryPinError);
    expect(() => GalleryPin.create("1234567")).toThrow(InvalidGalleryPinError);
  });

  it("rejeita caracteres não numéricos", () => {
    expect(() => GalleryPin.create("12a4")).toThrow(InvalidGalleryPinError);
  });

  it("rejeita dígitos repetidos", () => {
    expect(() => GalleryPin.create("1111")).toThrow(InvalidGalleryPinError);
  });

  it("rejeita sequências ascendentes e descendentes", () => {
    expect(() => GalleryPin.create("1234")).toThrow(InvalidGalleryPinError);
    expect(() => GalleryPin.create("4321")).toThrow(InvalidGalleryPinError);
  });

  it("compara por valor", () => {
    expect(GalleryPin.create("Ab1948").equals(GalleryPin.create("Ab1948"))).toBe(true);
    expect(GalleryPin.create("Ab1948").equals(GalleryPin.create("Ab1949"))).toBe(false);
  });
});
