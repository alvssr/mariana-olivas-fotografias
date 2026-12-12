import { ValidationError } from "../errors/domain-error";

export function requireNonEmptyString(value: string, field: string): string {
  if (typeof value !== "string") {
    throw new ValidationError(`${field} deve ser um texto.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new ValidationError(`${field} é obrigatório.`);
  }
  return trimmed;
}

export function requireValidDate(value: Date, field: string): Date {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new ValidationError(`${field} deve ser uma data válida.`);
  }
  return new Date(value.getTime());
}

export function requireIntegerAtLeast(
  value: number,
  minimum: number,
  field: string,
): number {
  if (!Number.isInteger(value) || value < minimum) {
    throw new ValidationError(
      `${field} deve ser um inteiro maior ou igual a ${minimum}.`,
    );
  }
  return value;
}
