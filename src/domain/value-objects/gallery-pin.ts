import { InvalidGalleryPinError } from "../errors/domain-error";

const PIN_PATTERN = /^[a-zA-Z0-9]{6,}$/;

/**
 * Value Object do PIN de galeria privada.
 * Apenas valida formato/força; o hash Argon2id é responsabilidade da
 * infraestrutura (ADR-0006). `toString` mascara o valor para não vazar
 * em logs (LGPD — sanitização de logs).
 */
export class GalleryPin {
  private constructor(private readonly rawValue: string) {}

  static isValid(value: string): boolean {
    return PIN_PATTERN.test(value) && !/^(.)\1+$/.test(value) && !GalleryPin.isSequential(value);
  }

  static create(raw: string): GalleryPin {
    if (typeof raw !== "string") {
      throw new InvalidGalleryPinError();
    }
    const value = raw.trim();
    if (!PIN_PATTERN.test(value)) {
      throw new InvalidGalleryPinError("PIN deve conter pelo menos 6 caracteres alfanuméricos.");
    }
    if (/^(.)\1+$/.test(value)) {
      throw new InvalidGalleryPinError("PIN repetido é fraco.");
    }
    if (GalleryPin.isSequential(value)) {
      throw new InvalidGalleryPinError("Sequência numérica é um PIN fraco.");
    }
    return new GalleryPin(value);
  }

  private static isSequential(value: string): boolean {
    let ascending = true;
    let descending = true;
    for (let index = 1; index < value.length; index += 1) {
      const delta = Number(value[index]) - Number(value[index - 1]);
      if (delta !== 1) ascending = false;
      if (delta !== -1) descending = false;
    }
    return ascending || descending;
  }

  get length(): number {
    return this.rawValue.length;
  }

  /** Exposição explícita para hashing/comparação na infraestrutura. */
  get value(): string {
    return this.rawValue;
  }

  equals(other: GalleryPin): boolean {
    return this.rawValue === other.rawValue;
  }

  toString(): string {
    return "•".repeat(this.rawValue.length);
  }
}
