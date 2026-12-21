import { describe, expect, it } from "vitest";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { OrderStatus } from "@/domain/enums/order-status";
import { AccessDeniedError } from "@/domain/errors/domain-error";
import {
  MediaAccessPolicy,
  type MediaAccessRequest,
} from "@/domain/services/media-access-policy";

const privateRequest: MediaAccessRequest = {
  galleryType: GalleryType.PRIVATE,
  galleryStatus: GalleryStatus.DELIVERED,
  hasValidPin: true,
  includedInPackage: true,
  photoBelongsToOrder: false,
  orderStatus: null,
};

describe("MediaAccessPolicy", () => {
  it("libera original de foto inclusa em galeria privada com PIN válido", () => {
    expect(MediaAccessPolicy.canAccess(privateRequest)).toBe(true);
  });

  it("nega quando a galeria ainda não foi entregue", () => {
    const decision = MediaAccessPolicy.evaluate({
      ...privateRequest,
      galleryStatus: GalleryStatus.READY,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/liberada/);
  });

  it("nega galeria privada sem PIN válido", () => {
    const decision = MediaAccessPolicy.evaluate({
      ...privateRequest,
      hasValidPin: false,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toMatch(/PIN/);
  });

  it("libera foto pertencente a pedido pago", () => {
    expect(
      MediaAccessPolicy.canAccess({
        ...privateRequest,
        includedInPackage: false,
        photoBelongsToOrder: true,
        orderStatus: OrderStatus.PAID,
      }),
    ).toBe(true);
  });

  it("libera quando o pedido já foi entregue", () => {
    expect(
      MediaAccessPolicy.canAccess({
        ...privateRequest,
        includedInPackage: false,
        photoBelongsToOrder: true,
        orderStatus: OrderStatus.DELIVERED,
      }),
    ).toBe(true);
  });

  it("nega foto de pedido aguardando pagamento", () => {
    expect(
      MediaAccessPolicy.canAccess({
        ...privateRequest,
        includedInPackage: false,
        photoBelongsToOrder: true,
        orderStatus: OrderStatus.AWAITING_PAYMENT,
      }),
    ).toBe(false);
  });

  it("nega originais de pedido pago enquanto houver disputa ativa", () => {
    const request: MediaAccessRequest = {
      ...privateRequest,
      includedInPackage: false,
      photoBelongsToOrder: true,
      orderStatus: OrderStatus.PAID,
      orderDisputed: true,
    };
    expect(MediaAccessPolicy.canAccess(request)).toBe(false);
    expect(MediaAccessPolicy.evaluate(request).reason).toMatch(/disputa/);
  });

  it("nega foto de pedido reembolsado ou cancelado", () => {
    expect(
      MediaAccessPolicy.canAccess({
        ...privateRequest,
        includedInPackage: false,
        photoBelongsToOrder: true,
        orderStatus: OrderStatus.REFUNDED,
      }),
    ).toBe(false);
    expect(
      MediaAccessPolicy.canAccess({
        ...privateRequest,
        includedInPackage: false,
        photoBelongsToOrder: true,
        orderStatus: OrderStatus.CANCELLED,
      }),
    ).toBe(false);
  });

  it("libera loja pública apenas para foto adquirida", () => {
    const base: MediaAccessRequest = {
      galleryType: GalleryType.PUBLIC_EVENT,
      galleryStatus: GalleryStatus.DELIVERED,
      hasValidPin: false,
      includedInPackage: false,
      photoBelongsToOrder: true,
      orderStatus: OrderStatus.PAID,
    };
    expect(MediaAccessPolicy.canAccess(base)).toBe(true);
    expect(MediaAccessPolicy.canAccess({ ...base, orderStatus: OrderStatus.DELIVERED })).toBe(true);
    expect(MediaAccessPolicy.canAccess({ ...base, orderStatus: OrderStatus.REFUNDED })).toBe(false);
    expect(
      MediaAccessPolicy.canAccess({ ...base, photoBelongsToOrder: false, includedInPackage: true }),
    ).toBe(false);
  });

  it("nega galeria expirada mesmo com foto paga", () => {
    expect(
      MediaAccessPolicy.canAccess({
        ...privateRequest,
        galleryStatus: GalleryStatus.EXPIRED,
      }),
    ).toBe(false);
  });

  it("assertCanAccess lança AccessDeniedError com motivo", () => {
    expect(() =>
      MediaAccessPolicy.assertCanAccess({
        ...privateRequest,
        includedInPackage: false,
      }),
    ).toThrow(AccessDeniedError);
  });
});
