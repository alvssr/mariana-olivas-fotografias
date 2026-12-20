import { createHash } from "node:crypto";

const IDEMPOTENCY_DIGEST_LENGTH = 32;
const PHONE_COUNTRY_CODE = "55";
const PHONE_WITH_COUNTRY_LENGTHS = new Set([12, 13]);
const CENTS_PER_UNIT = 100;
const DUE_DATE_OFFSET_DAYS = 3;

/** Converte centavos inteiros em valor decimal aceito pela API Asaas. */
export function toDecimal(cents: number): number {
  return Number((cents / CENTS_PER_UNIT).toFixed(2));
}

/** Gera chave de idempotência determinística de até 48 caracteres. */
export function createIdempotencyKey(
  prefix: "cust" | "pay",
  value: string,
): string {
  const digest = createHash("sha256")
    .update(value)
    .digest("hex")
    .slice(0, IDEMPOTENCY_DIGEST_LENGTH);
  return `${prefix}_${digest}`;
}

/** Mantém apenas os dígitos do valor informado, ou `undefined` se vazio. */
export function onlyDigits(value: string | undefined): string | undefined {
  const normalized = value?.replace(/\D/g, "");
  return normalized || undefined;
}

/** Normaliza telefone brasileiro para DDD + número, sem código do país. */
export function normalizePhone(value: string | undefined): string | undefined {
  const digits = onlyDigits(value);
  if (
    digits?.startsWith(PHONE_COUNTRY_CODE) &&
    PHONE_WITH_COUNTRY_LENGTHS.has(digits.length)
  ) {
    return digits.slice(PHONE_COUNTRY_CODE.length);
  }
  return digits;
}

/** Calcula o vencimento padrão da cobrança (hoje + 3 dias, ISO yyyy-mm-dd). */
export function calculateDueDate(): string {
  const date = new Date();
  date.setDate(date.getDate() + DUE_DATE_OFFSET_DAYS);
  return date.toISOString().slice(0, 10);
}
