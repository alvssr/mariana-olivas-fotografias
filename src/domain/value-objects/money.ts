import { InvalidMoneyError } from "../errors/domain-error";

/**
 * Value Object monetário imutável em centavos inteiros.
 * Elimina erros de arredondamento do ponto flutuante IEEE 754 (ADR-0005;
 * Fowler, PoEAA — padrão Money). Nenhuma operação usa `float`.
 */
export class Money {
  private constructor(private readonly centsValue: number) {}

  static fromCents(cents: number): Money {
    if (
      typeof cents !== "number" ||
      !Number.isFinite(cents) ||
      !Number.isInteger(cents)
    ) {
      throw new InvalidMoneyError("Money exige um inteiro de centavos.");
    }
    if (!Number.isSafeInteger(cents)) {
      throw new InvalidMoneyError("Money excede o intervalo inteiro seguro.");
    }
    return new Money(cents);
  }

  static zero(): Money {
    return new Money(0);
  }

  toCents(): number {
    return this.centsValue;
  }

  add(other: Money): Money {
    return Money.fromCents(this.centsValue + other.centsValue);
  }

  subtract(other: Money): Money {
    return Money.fromCents(this.centsValue - other.centsValue);
  }

  /** Multiplicação exata por quantidade inteira (ex.: fotos extras). */
  multiply(factor: number): Money {
    if (!Number.isSafeInteger(factor)) {
      throw new InvalidMoneyError("Multiplicador monetário deve ser inteiro.");
    }
    const result = this.centsValue * factor;
    if (!Number.isSafeInteger(result)) {
      throw new InvalidMoneyError("Resultado monetário excede o intervalo seguro.");
    }
    return Money.fromCents(result);
  }

  isZero(): boolean {
    return this.centsValue === 0;
  }

  isNegative(): boolean {
    return this.centsValue < 0;
  }

  isPositive(): boolean {
    return this.centsValue > 0;
  }

  equals(other: Money): boolean {
    return this.centsValue === other.centsValue;
  }

  compareTo(other: Money): -1 | 0 | 1 {
    if (this.centsValue < other.centsValue) return -1;
    if (this.centsValue > other.centsValue) return 1;
    return 0;
  }

  greaterThan(other: Money): boolean {
    return this.centsValue > other.centsValue;
  }

  lessThan(other: Money): boolean {
    return this.centsValue < other.centsValue;
  }

  /** Formata em BRL por manipulação de inteiros, sem divisão em float. */
  format(): string {
    const sign = this.centsValue < 0 ? "-" : "";
    const absolute = Math.abs(this.centsValue);
    const reais = Math.floor(absolute / 100);
    const centavos = absolute % 100;
    const integerPart = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${sign}R$ ${integerPart},${String(centavos).padStart(2, "0")}`;
  }

  toString(): string {
    return this.format();
  }
}
