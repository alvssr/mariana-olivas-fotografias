import { describe, expect, it } from "vitest";
import { OrderItem } from "@/domain/entities/order-item";
import { ValidationError } from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";

describe("OrderItem", () => {
  it("calcula subtotal exato", () => {
    const item = OrderItem.create({
      id: "item-1",
      description: "10 fotos extras",
      unitPrice: Money.fromCents(2590),
      quantity: 10,
    });
    expect(item.subtotal.toCents()).toBe(25900);
  });

  it("rejeita quantidade zero ou negativa", () => {
    expect(() =>
      OrderItem.create({
        id: "item-1",
        description: "Foto",
        unitPrice: Money.fromCents(100),
        quantity: 0,
      }),
    ).toThrow(ValidationError);
  });

  it("rejeita quantidade fracionária", () => {
    expect(() =>
      OrderItem.create({
        id: "item-1",
        description: "Foto",
        unitPrice: Money.fromCents(100),
        quantity: 1.5,
      }),
    ).toThrow(ValidationError);
  });

  it("rejeita descrição vazia", () => {
    expect(() =>
      OrderItem.create({
        id: "item-1",
        description: "  ",
        unitPrice: Money.fromCents(100),
        quantity: 1,
      }),
    ).toThrow(ValidationError);
  });
});
