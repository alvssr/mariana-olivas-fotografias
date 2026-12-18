import { z } from "zod";

export const idSchema = z
  .string()
  .trim()
  .min(1, "ID é obrigatório.")
  .max(128, "ID excede o tamanho máximo.");

export const optionalIdSchema = idSchema.optional();

export const downloadTokenSchema = z.string().length(64).regex(/^[a-f0-9]+$/);

export const centsSchema = z
  .number()
  .int("Valor deve estar em centavos inteiros.")
  .nonnegative("Valor não pode ser negativo.");

export const positiveCentsSchema = z
  .number()
  .int("Valor deve estar em centavos inteiros.")
  .positive("Valor deve ser positivo.");

export const dateInputSchema = z
  .string()
  .trim()
  .refine(
    (value) => !Number.isNaN(Date.parse(value)),
    "Data deve estar em formato ISO válido.",
  )
  .transform((value) => new Date(value));

export const cursorSchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .nullish();

export const paginationInputSchema = z.object({
  cursor: cursorSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationInput = z.infer<typeof paginationInputSchema>;

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, "Chave de idempotência muito curta.")
  .max(200, "Chave de idempotência muito longa.");
