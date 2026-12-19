/**
 * Reset seguro do banco de desenvolvimento (Drizzle + PostgreSQL).
 *
 * Limpa apenas tabelas de negócio/conteúdo com TRUNCATE ... CASCADE,
 * preservando schema, constraints e o histórico de migrations. Nunca
 * remove o schema nem a tabela de controle de migrations do Drizzle.
 *
 * Uso:
 *   npm run db:reset -- --yes
 *   npm run db:reset -- --yes --allow-prod
 *
 * Segurança:
 *   - Exige a flag explícita `--yes`; sem ela nada é executado.
 *   - Bloqueia quando DATABASE_URL/NODE_ENV apontam para produção
 *     (NODE_ENV=production, VERCEL_ENV=production ou host/banco com "prod"),
 *     a menos que `--allow-prod` seja informado conscientemente.
 *   - A conexão é lida exclusivamente de `DATABASE_URL` no ambiente
 *     (nunca hardcoded). Nenhuma URL/credencial é impressa em logs.
 */
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { pathToFileURL } from "node:url";

export const BUSINESS_TABLES = [
  "order_items",
  "transactions",
  "webhook_events",
  "idempotency_records",
  "gallery_photos",
  "orders",
  "galleries",
  "proposals",
  "quote_requests",
  "portfolio_items",
  "portfolio_collections",
  "testimonials",
  "site_content",
] as const;

export const RESET_USAGE = [
  "Uso: npm run db:reset -- --yes [--allow-prod]",
  "  --yes         Confirma a limpeza irreversível das tabelas de negócio/conteúdo.",
  "  --allow-prod  Libera explicitamente um banco identificado como produção.",
].join("\n");

export class ResetGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResetGuardError";
  }
}

export interface ResetOptions {
  yes: boolean;
  allowProd: boolean;
  help: boolean;
}

const PRODUCTION_URL_PATTERN = /(?:^|[^a-z])(prod|production|producao)/;

export function parseResetArgs(argv: readonly string[]): ResetOptions {
  const options: ResetOptions = { yes: false, allowProd: false, help: false };
  for (const arg of argv) {
    if (arg === "--yes") {
      options.yes = true;
    } else if (arg === "--allow-prod") {
      options.allowProd = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else {
      throw new ResetGuardError(
        `Argumento desconhecido: ${arg}. ${RESET_USAGE}`,
      );
    }
  }
  return options;
}

/**
 * Detecta produção por ambiente (NODE_ENV/VERCEL_ENV/APP_ENV) ou pelo
 * host/nome do banco na DATABASE_URL. Em caso de URL inválida, trata
 * como produção (fail-safe) para impedir execução acidental.
 */
export function isProductionDatabase(
  databaseUrl: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (
    env.NODE_ENV === "production" ||
    env.VERCEL_ENV === "production" ||
    env.APP_ENV === "production"
  ) {
    return true;
  }
  try {
    const url = new URL(databaseUrl);
    const target = `${url.hostname} ${url.pathname}`.toLowerCase();
    return PRODUCTION_URL_PATTERN.test(target);
  } catch {
    return true;
  }
}

export function assertResetAllowed(input: {
  databaseUrl: string;
  options: ResetOptions;
  env?: Record<string, string | undefined>;
}): void {
  const { databaseUrl, options, env } = input;
  if (!databaseUrl.trim()) {
    throw new ResetGuardError("DATABASE_URL não configurada no ambiente.");
  }
  if (!options.yes) {
    throw new ResetGuardError(
      `Reset bloqueado: confirme explicitamente com --yes. ${RESET_USAGE}`,
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new ResetGuardError("DATABASE_URL inválida.");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new ResetGuardError("DATABASE_URL deve usar o protocolo PostgreSQL.");
  }
  if (isProductionDatabase(databaseUrl, env) && !options.allowProd) {
    throw new ResetGuardError(
      "Reset bloqueado: DATABASE_URL parece apontar para produção. " +
        "Use --allow-prod somente se tiver certeza absoluta do ambiente.",
    );
  }
}

export function buildResetSql(): string {
  const identifiers = BUSINESS_TABLES.map((table) => `"${table}"`).join(", ");
  // TRUNCATE preserva o schema e as migrations; CASCADE cuida das FKs.
  return `TRUNCATE TABLE ${identifiers} RESTART IDENTITY CASCADE;`;
}

async function main(): Promise<void> {
  const options = parseResetArgs(process.argv.slice(2));
  if (options.help) {
    console.log(RESET_USAGE);
    return;
  }
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  assertResetAllowed({ databaseUrl, options });

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const db = drizzle(pool);
    await db.execute(sql.raw(buildResetSql()));
    console.log(
      `Banco resetado: ${BUSINESS_TABLES.length} tabelas de negócio/conteúdo limpas; schema e migrations preservados.`,
    );
  } finally {
    await pool.end();
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  main().catch((error: unknown) => {
    if (error instanceof ResetGuardError) {
      console.error(error.message);
    } else {
      const name = error instanceof Error ? error.name : "UnknownError";
      console.error(
        `Falha ao resetar o banco (${name}). Verifique DATABASE_URL e o schema antes de tentar novamente.`,
      );
    }
    process.exitCode = 1;
  });
}
