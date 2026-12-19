import { describe, expect, it } from "vitest";
import { Money } from "@/domain/value-objects/money";
import { Gallery } from "@/domain/entities/gallery";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import {
  InvalidStateTransitionError,
  ValidationError,
} from "@/domain/errors/domain-error";

const createdAt = new Date("2026-01-01T10:00:00.000Z");

const privateBase = {
  id: "gallery-1",
  type: GalleryType.PRIVATE,
  title: "Casamento Ana e João",
  pinHash: "argon2id-hash",
  includedPhotos: 20,
  createdAt,
};

describe("Gallery", () => {
  it("edita desconto após publicação preservando preço de tabela, cota e PIN", () => {
    const gallery = Gallery.create({ ...privateBase, status: GalleryStatus.READY, extraPhotoUnitPrice: Money.fromCents(999) });
    gallery.updateDetails({ discountMinQuantity: 2, discountPercent: 15 });
    expect(gallery.publicPhotoUnitPrice(2).toCents()).toBe(999);
    expect(gallery.extraPhotoUnitPrice.toCents()).toBe(999);
    expect(gallery.includedPhotos).toBe(20);
    expect(gallery.pinHash).toBe(privateBase.pinHash);
    expect(gallery.status).toBe(GalleryStatus.READY);
  });

  it("aplica o desconto do álbum público a partir da quantidade configurada", () => {
    const gallery = Gallery.create({ ...privateBase, type: GalleryType.PUBLIC_EVENT, photoPrice: Money.fromCents(999) });
    gallery.updateDetails({ discountMinQuantity: 2, discountPercent: 15 });
    expect(gallery.publicPhotoUnitPrice(1).toCents()).toBe(999);
    expect(gallery.publicPhotoUnitPrice(2).toCents()).toBe(849);
  });

  it("exige PIN para galeria privada", () => {
    const gallery = Gallery.create(privateBase);
    expect(gallery.isPrivate).toBe(true);
    expect(gallery.pinHash).toBe("argon2id-hash");
    expect(gallery.status).toBe(GalleryStatus.DRAFT);
    expect(gallery.includedPhotos).toBe(20);
  });

  it("rejeita galeria privada sem hash de PIN", () => {
    expect(() =>
      Gallery.create({ ...privateBase, pinHash: undefined }),
    ).toThrow(ValidationError);
  });

  it("permite loja pública sem PIN", () => {
    const gallery = Gallery.create({
      id: "gallery-2",
      type: GalleryType.PUBLIC_EVENT,
      title: "Evento público",
      createdAt,
    });
    expect(gallery.isPrivate).toBe(false);
    expect(gallery.pinHash).toBeNull();
  });

  it("rejeita fotos inclusas inválidas", () => {
    expect(() =>
      Gallery.create({ ...privateBase, includedPhotos: -1 }),
    ).toThrow(ValidationError);
    expect(() =>
      Gallery.create({ ...privateBase, includedPhotos: 1.5 }),
    ).toThrow(ValidationError);
  });

  it("percorre DRAFT -> PROCESSING -> READY -> DELIVERED", () => {
    const gallery = Gallery.create(privateBase);
    gallery.startProcessing();
    expect(gallery.status).toBe(GalleryStatus.PROCESSING);
    gallery.markReady();
    expect(gallery.status).toBe(GalleryStatus.READY);
    const deliveredAt = new Date("2026-01-10T10:00:00.000Z");
    gallery.deliver(deliveredAt);
    expect(gallery.status).toBe(GalleryStatus.DELIVERED);
    expect(gallery.isDelivered).toBe(true);
    expect(gallery.deliveredAt?.toISOString()).toBe(deliveredAt.toISOString());
  });

  it("bloqueia saltos de estado", () => {
    const gallery = Gallery.create(privateBase);
    expect(() => gallery.markReady()).toThrow(InvalidStateTransitionError);
    expect(() => gallery.deliver()).toThrow(InvalidStateTransitionError);
  });

  it("arquiva galeria", () => {
    const gallery = Gallery.create(privateBase);
    gallery.archive();
    expect(gallery.status).toBe(GalleryStatus.ARCHIVED);
    expect(() => gallery.startProcessing()).toThrow(
      InvalidStateTransitionError,
    );
  });

  it("expira galeria entregue", () => {
    const gallery = Gallery.create(privateBase);
    gallery.startProcessing();
    gallery.markReady();
    gallery.deliver(new Date("2026-01-10T10:00:00.000Z"));
    gallery.expire();
    expect(gallery.status).toBe(GalleryStatus.EXPIRED);
  });

  it("não entrega após expiração configurada", () => {
    const gallery = Gallery.create({
      ...privateBase,
      expiresAt: new Date("2026-01-05T10:00:00.000Z"),
    });
    gallery.startProcessing();
    gallery.markReady();
    expect(() =>
      gallery.deliver(new Date("2026-01-06T10:00:00.000Z")),
    ).toThrow(ValidationError);
  });
});
