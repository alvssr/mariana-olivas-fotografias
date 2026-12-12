import { describe, expect, it } from "vitest";
import { Order } from "@/domain/entities/order";
import { OrderItem } from "@/domain/entities/order-item";
import { OrderStatus } from "@/domain/enums/order-status";
import { OrderType } from "@/domain/enums/order-type";
import { PaymentMethod } from "@/domain/enums/payment-method";
import {
  InvalidStateTransitionError,
  ValidationError,
} from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";

const item = (id: string, cents: number, quantity: number): OrderItem =>
  OrderItem.create({
    id,
    description: `Item ${id}`,
    unitPrice: Money.fromCents(cents),
    quantity,
  });

const base = {
  id: "order-1",
  type: OrderType.EXTRA_PHOTOS,
  items: [item("item-1", 2500, 3), item("item-2", 1000, 2)],
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
};

describe("Order", () => {
  it("deriva o total dos itens em centavos", () => {
    const order = Order.create(base);
    expect(order.total.toCents()).toBe(9500);
    expect(order.status).toBe(OrderStatus.PENDING);
    expect(order.isPaid).toBe(false);
  });

  it("exige ao menos um item", () => {
    expect(() => Order.create({ ...base, items: [] })).toThrow(ValidationError);
  });

  it("permite adicionar item apenas antes do pagamento", () => {
    const order = Order.create(base);
    order.addItem(item("item-3", 500, 1));
    expect(order.total.toCents()).toBe(10000);

    order.requestPayment(PaymentMethod.PIX);
    expect(() => order.addItem(item("item-4", 100, 1))).toThrow(
      InvalidStateTransitionError,
    );
  });

  it("solicita pagamento e confirma", () => {
    const order = Order.create(base);
    order.requestPayment(PaymentMethod.PIX);
    expect(order.status).toBe(OrderStatus.AWAITING_PAYMENT);
    expect(order.paymentMethod).toBe(PaymentMethod.PIX);

    const paidAt = new Date("2026-01-02T10:00:00.000Z");
    order.confirmPayment(paidAt);
    expect(order.status).toBe(OrderStatus.PAID);
    expect(order.isPaid).toBe(true);
    expect(order.paidAt?.toISOString()).toBe(paidAt.toISOString());
  });

  it("permite nova tentativa após falha", () => {
    const order = Order.create(base);
    order.requestPayment(PaymentMethod.CREDIT_CARD);
    order.fail();
    expect(order.status).toBe(OrderStatus.FAILED);
    order.requestPayment(PaymentMethod.PIX);
    expect(order.status).toBe(OrderStatus.AWAITING_PAYMENT);
  });

  it("entrega pedido pago e reembolsa", () => {
    const order = Order.create(base);
    order.requestPayment(PaymentMethod.PIX);
    order.confirmPayment(new Date("2026-01-02T10:00:00.000Z"));
    order.deliver();
    expect(order.status).toBe(OrderStatus.DELIVERED);
    expect(order.isPaid).toBe(true);
    order.refund();
    expect(order.status).toBe(OrderStatus.REFUNDED);
    expect(order.isPaid).toBe(false);
  });

  it("cancela pedido pendente registrando data", () => {
    const order = Order.create(base);
    const cancelledAt = new Date("2026-01-03T10:00:00.000Z");
    order.cancel(cancelledAt);
    expect(order.status).toBe(OrderStatus.CANCELLED);
    expect(order.cancelledAt?.toISOString()).toBe(cancelledAt.toISOString());
  });

  it("bloqueia transições inválidas", () => {
    const order = Order.create(base);
    expect(() => order.confirmPayment()).toThrow(InvalidStateTransitionError);
    expect(() => order.deliver()).toThrow(InvalidStateTransitionError);
    expect(() => order.refund()).toThrow(InvalidStateTransitionError);

    order.requestPayment(PaymentMethod.PIX);
    expect(() => order.deliver()).toThrow(InvalidStateTransitionError);

    order.confirmPayment();
    expect(() => order.cancel()).toThrow(InvalidStateTransitionError);
  });

  it("rejeita total zero", () => {
    const zeroItem = OrderItem.create({
      id: "item-zero",
      description: "Cortesia",
      unitPrice: Money.zero(),
      quantity: 1,
    });
    expect(() => Order.create({ ...base, items: [zeroItem] })).toThrow(
      ValidationError,
    );
  });
});
