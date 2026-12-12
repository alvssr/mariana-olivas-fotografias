import { describe, expect, it } from "vitest";
import { Transaction } from "@/domain/entities/transaction";
import { PaymentMethod } from "@/domain/enums/payment-method";
import { TransactionStatus } from "@/domain/enums/transaction-status";
import {
  InvalidStateTransitionError,
  ValidationError,
} from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";

const base = {
  id: "transaction-1",
  orderId: "order-1",
  amount: Money.fromCents(9500),
  method: PaymentMethod.PIX,
  createdAt: new Date("2026-01-01T10:00:00.000Z"),
};

describe("Transaction", () => {
  it("nasce em PENDING", () => {
    const transaction = Transaction.create(base);
    expect(transaction.status).toBe(TransactionStatus.PENDING);
    expect(transaction.processedAt).toBeNull();
  });

  it("rejeita valor não positivo", () => {
    expect(() =>
      Transaction.create({ ...base, amount: Money.zero() }),
    ).toThrow(ValidationError);
    expect(() =>
      Transaction.create({ ...base, amount: Money.fromCents(-100) }),
    ).toThrow(ValidationError);
  });

  it("autoriza e confirma pagamento", () => {
    const transaction = Transaction.create(base);
    transaction.authorize();
    expect(transaction.status).toBe(TransactionStatus.AUTHORIZED);

    const processedAt = new Date("2026-01-02T10:00:00.000Z");
    transaction.markPaid(processedAt);
    expect(transaction.status).toBe(TransactionStatus.PAID);
    expect(transaction.processedAt?.toISOString()).toBe(
      processedAt.toISOString(),
    );
  });

  it("permite pagamento direto a partir de PENDING", () => {
    const transaction = Transaction.create(base);
    transaction.markPaid();
    expect(transaction.status).toBe(TransactionStatus.PAID);
  });

  it("reembolsa transação paga", () => {
    const transaction = Transaction.create(base);
    transaction.markPaid();
    transaction.refund();
    expect(transaction.status).toBe(TransactionStatus.REFUNDED);
  });

  it("permite nova tentativa após falha", () => {
    const transaction = Transaction.create(base);
    transaction.fail();
    expect(transaction.status).toBe(TransactionStatus.FAILED);
    transaction.retry();
    expect(transaction.status).toBe(TransactionStatus.PENDING);
  });

  it("cancela transação pendente", () => {
    const transaction = Transaction.create(base);
    transaction.cancel();
    expect(transaction.status).toBe(TransactionStatus.CANCELLED);
  });

  it("bloqueia transições inválidas", () => {
    const transaction = Transaction.create(base);
    expect(() => transaction.refund()).toThrow(InvalidStateTransitionError);
    expect(() => transaction.retry()).toThrow(InvalidStateTransitionError);

    transaction.markPaid();
    expect(() => transaction.cancel()).toThrow(InvalidStateTransitionError);
    expect(() => transaction.markPaid()).toThrow(
      InvalidStateTransitionError,
    );

    transaction.refund();
    expect(() => transaction.markPaid()).toThrow(
      InvalidStateTransitionError,
    );
    expect(() => transaction.fail()).toThrow(InvalidStateTransitionError);
  });

  it("preserva ID externo do provedor", () => {
    const transaction = Transaction.create({
      ...base,
      externalId: "asaas_payment_123",
    });
    expect(transaction.externalId).toBe("asaas_payment_123");
  });
});
