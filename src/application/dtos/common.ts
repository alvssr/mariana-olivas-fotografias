import { z } from "zod";

export const idSchema = z
  .string()
  .trim()
  .min(1, "ID é obrigatório.")
  .max(128, "ID excede o tamanho máximo.");

export const optionalIdSchema = idSchema.optional();

export const downloadTokenSchema = z.string().length(64).regex(/^[a-f0-9]+$/);
export const MAX_CONTENT_IMAGE_URL_LENGTH = 2048;
export const CONTENT_MEDIA_PATH_PREFIX = "/api/media/";

/**
 * URL de imagem editorial: aceita URL pública http(s) herdada ou o caminho
 * interno `/api/media/...` gerado pelo upload direto no storage privado.
 */
export const contentImageUrlSchema = z
  .string()
  .trim()
  .min(1, "Informe uma imagem.")
  .max(MAX_CONTENT_IMAGE_URL_LENGTH, "URL de imagem excede o tamanho máximo.")
  .refine(
    (value) => {
      if (value.startsWith(CONTENT_MEDIA_PATH_PREFIX)) {
        return (
          /^\/api\/media\/[A-Za-z0-9._/-]+$/.test(value) &&
          !value.includes("..") &&
          !value.includes("//")
        );
      }
      try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    },
    "Informe uma URL de imagem válida (http/https) ou envie um arquivo.",
  );

export const centsSchema = z
  .number()
  .int("Valor deve estar em centavos inteiros.")
  .nonnegative("Valor não pode ser negativo.");

export const positiveCentsSchema = z
  .number()
  .int("Valor deve estar em centavos inteiros.")
  .positive("Valor deve ser positivo.");

/** Horário local do evento, sem segundos nem conversão de fuso. */
export const eventTimeSchema = z.iso.time({ precision: -1, error: "Informe um horário válido no formato HH:mm." });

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
