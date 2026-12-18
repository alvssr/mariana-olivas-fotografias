import { InvalidPhoneError } from "../errors/domain-error";

/**
 * Value Object de telefone brasileiro (DDD + número), armazenado apenas
 * como dígitos. Normalização na fronteira evita duplicidade de contatos
 * (LGPD — minimização de dados, Art. 6º, III).
 */
export class Phone {
  private constructor(private readonly digits: string) {}

  static create(raw: string): Phone {
    if (typeof raw !== "string") {
      throw new InvalidPhoneError();
    }

    let digits = raw.replace(/\D/g, "");
    if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
      digits = digits.slice(2);
    }

    if (digits.length !== 10 && digits.length !== 11) {
      throw new InvalidPhoneError("Telefone deve ter 10 ou 11 dígitos com DDD.");
    }
    if (!/^[1-9]\d/.test(digits)) {
      throw new InvalidPhoneError("DDD inválido.");
    }
    if (digits.length === 11 && digits[2] !== "9") {
      throw new InvalidPhoneError("Celular de 11 dígitos deve iniciar com 9.");
    }
    if (digits.length === 10 && digits[2] === "0") {
      throw new InvalidPhoneError("Número de telefone inválido.");
    }

    return new Phone(digits);
  }

  get value(): string {
    return this.digits;
  }

  get areaCode(): string {
    return this.digits.slice(0, 2);
  }

  get nationalNumber(): string {
    return this.digits.slice(2);
  }

  toE164(): string {
    return `+55${this.digits}`;
  }

  format(): string {
    const number = this.nationalNumber;
    const breakpoint = number.length - 4;
    return `(${this.areaCode}) ${number.slice(0, breakpoint)}-${number.slice(breakpoint)}`;
  }

  equals(other: Phone): boolean {
    return this.digits === other.digits;
  }

  toString(): string {
    return this.format();
  }
}

export function normalizePhoneDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, 11);
}

export function formatPhoneBr(value: string): string {
  const digits = normalizePhoneDigits(value);
  if (!digits) return "";
  if (digits.length <= 2) return "(" + digits;
  const number = digits.slice(2);
  const split = number.length > 8 ? 5 : 4;
  return "(" + digits.slice(0, 2) + ") " + number.slice(0, split) +
    (number.length > split ? "-" + number.slice(split) : "");
}
