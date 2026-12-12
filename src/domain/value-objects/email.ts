import { InvalidEmailError } from "../errors/domain-error";

const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_LENGTH = 64;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Value Object de e-mail normalizado (trim + lowercase).
 * Validação na fronteira — Parse, don't validate (Alexis King, 2019).
 */
export class Email {
  private constructor(private readonly address: string) {}

  static create(raw: string): Email {
    if (typeof raw !== "string") {
      throw new InvalidEmailError();
    }
    const normalized = raw.trim().toLowerCase();
    if (normalized.length === 0 || normalized.length > MAX_EMAIL_LENGTH) {
      throw new InvalidEmailError("E-mail vazio ou maior que 254 caracteres.");
    }
    if (normalized.includes("..") || !EMAIL_PATTERN.test(normalized)) {
      throw new InvalidEmailError();
    }
    const [local, domain] = normalized.split("@");
    if (!local || !domain || local.length > MAX_LOCAL_LENGTH) {
      throw new InvalidEmailError("Parte local do e-mail inválida.");
    }
    if (domain.startsWith(".") || domain.endsWith(".")) {
      throw new InvalidEmailError("Domínio do e-mail inválido.");
    }
    return new Email(normalized);
  }

  get value(): string {
    return this.address;
  }

  equals(other: Email): boolean {
    return this.address === other.address;
  }

  toString(): string {
    return this.address;
  }
}
