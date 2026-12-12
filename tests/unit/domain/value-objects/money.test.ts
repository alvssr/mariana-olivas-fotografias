import { describe, expect, it } from "vitest";
import {
  DomainError,
  InvalidMoneyError,
} from "@/domain/errors/domain-error";
import { Money } from "@/domain/value-objects/money";

describe("Money", () => {
  it("representa centavos exatos sem erro de ponto flutuante", () => {
    const ten = Money.fromCents(10);
    const twenty = Money.fromCents(20);
    expect(ten.add(twenty).toCents()).toBe(30);
    expect(ten.toCents()).toBe(10);
  });

  it("soma valores grandes de forma inteira", () => {
    const result = Money.fromCents(1999).add(Money.fromCents(1));
    expect(result.toCents()).toBe(2000);
    expect(result.format()).toBe("R$ 20,00");
  });

  it("subtrai e permite resultado negativo", () => {
    const result = Money.fromCents(100).subtract(Money.fromCents(250));
    expect(result.toCents()).toBe(-150);
    expect(result.isNegative()).toBe(true);
  });

  it("multiplica por quantidade inteira", () => {
    expect(Money.fromCents(1250).multiply(4).toCents()).toBe(5000);
  });

  it("rejeita centavos fracionários", () => {
    expect(() => Money.fromCents(10.5)).toThrow(InvalidMoneyError);
  });

  it("rejeita NaN e Infinity", () => {
    expect(() => Money.fromCents(Number.NaN)).toThrow(InvalidMoneyError);
    expect(() => Money.fromCents(Number.POSITIVE_INFINITY)).toThrow(
      InvalidMoneyError,
    );
  });

  it("rejeita valores fora do intervalo inteiro seguro", () => {
    expect(() => Money.fromCents(Number.MAX_SAFE_INTEGER + 1)).toThrow(
      InvalidMoneyError,
    );
    expect(() =>
      Money.fromCents(Number.MAX_SAFE_INTEGER).multiply(2),
    ).toThrow(InvalidMoneyError);
  });

  it("rejeita multiplicador não inteiro", () => {
    expect(() => Money.fromCents(100).multiply(1.5)).toThrow(InvalidMoneyError);
  });

  it("compara e identifica zero", () => {
    const a = Money.fromCents(100);
    const b = Money.fromCents(200);
    expect(a.lessThan(b)).toBe(true);
    expect(b.greaterThan(a)).toBe(true);
    expect(a.compareTo(a)).toBe(0);
    expect(a.compareTo(b)).toBe(-1);
    expect(b.compareTo(a)).toBe(1);
    expect(Money.zero().isZero()).toBe(true);
    expect(a.equals(Money.fromCents(100))).toBe(true);
  });

  it("formata BRL com separador de milhar e sinal", () => {
    expect(Money.fromCents(123456).format()).toBe("R$ 1.234,56");
    expect(Money.fromCents(5).format()).toBe("R$ 0,05");
    expect(Money.fromCents(-123456).format()).toBe("-R$ 1.234,56");
    expect(Money.fromCents(123456).toString()).toBe("R$ 1.234,56");
  });

  it("é um DomainError tipado", () => {
    try {
      Money.fromCents(1.2);
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe("INVALID_MONEY");
    }
  });
});
