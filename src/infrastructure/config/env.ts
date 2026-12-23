import { z } from "zod";
import { ADMIN_PASSWORD_HASH_PATTERN } from "../security/scrypt-hasher";

/**
 * Esquema canônico de variáveis de ambiente (AGENTS.md §4.1).
 * Falha rápido (fail-fast) na inicialização — ver ADR-0004.
 */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  PORT: z.coerce.number().int().positive().default(3000),

  // Banco de dados
  DATABASE_URL: z.string().min(1),

  // Sessão / autenticação
  JWT_SECRET: z.string().min(32, "JWT_SECRET deve ter ao menos 32 caracteres"),
  ADMIN_EMAIL: z.email().optional(),
  ADMIN_PASSWORD_HASH: z.string().regex(ADMIN_PASSWORD_HASH_PATTERN, "Hash scrypt administrativo inválido").optional(),

  // Redis (rate limiting / sessões)
  REDIS_URL: z.url().optional(),

  // Storage S3-compatível (bucket privado de originais)
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  S3_REGION: z.string().trim().min(1).optional(),
  S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
  R2_ACCOUNT_ID: z.string().trim().min(1).optional(),
  R2_ACCESS_KEY_ID: z.string().min(1),
  R2_SECRET_ACCESS_KEY: z.string().min(1),
  R2_BUCKET: z.string().min(1),

  // Gateway de pagamentos (Asaas)
  ASAAS_API_KEY: z.string().min(1),
  ASAAS_TRUSTED_CLIENT_IP_HEADER: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/).optional(),
  ASAAS_WEBHOOK_SECRET: z
    .string()
    .min(32, "ASAAS_WEBHOOK_SECRET deve ter entre 32 e 255 caracteres")
    .max(255, "ASAAS_WEBHOOK_SECRET deve ter entre 32 e 255 caracteres")
    .regex(/^\S+$/, "ASAAS_WEBHOOK_SECRET não pode conter espaços"),
  ASAAS_BASE_URL: z
    .string()
    .transform((url) => url.trim().replace(/\/+$/, "") || "https://api-sandbox.asaas.com/v3")
    .pipe(z.enum(["https://api-sandbox.asaas.com/v3", "https://api.asaas.com/v3"]))
    .default("https://api-sandbox.asaas.com/v3"),
  RESEND_API_KEY: z.string().trim().min(1).optional(),
  ORDER_EMAIL_FROM: z.email().optional(),
}).refine((env) => Boolean(env.RESEND_API_KEY) === Boolean(env.ORDER_EMAIL_FROM), {
  path: ["ORDER_EMAIL_FROM"],
  message: "Configure RESEND_API_KEY e ORDER_EMAIL_FROM juntos.",
});

const runtimeEnvSchema = envSchema.refine((env) => env.S3_ENDPOINT || env.R2_ACCOUNT_ID, {
  path: ["R2_ACCOUNT_ID"],
  message: "Informe R2_ACCOUNT_ID quando S3_ENDPOINT não estiver configurado.",
});

export type Env = z.infer<typeof envSchema>;

/**
 * Valida e tipa um objeto de ambiente. Lança erro agregando todos os
 * problemas encontrados em uma única mensagem (sem expor valores).
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = runtimeEnvSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Variáveis de ambiente inválidas: ${issues}`);
  }
  return result.data;
}

let cached: Env | null = null;

/**
 * Acesso preguiçoso e memoizado ao ambiente validado. Importar este
 * módulo não dispara validação; apenas `getEnv()`/`parseEnv()` o fazem.
 */
export function getEnv(): Env {
  if (cached === null) {
    cached = parseEnv();
  }
  return cached;
}
