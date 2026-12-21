/**
 * Limpa somente as tabelas listadas no schema public de um banco descartável.
 * Configure RESET_DISPOSABLE_DATABASE_URL e execute npm run db:reset -- --yes.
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
  "admin_sessions",
  "gallery_media_cleanup",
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
  "Uso: configure RESET_DISPOSABLE_DATABASE_URL e execute npm run db:reset -- --yes",
  "  --yes         Confirma a limpeza irreversível das tabelas de negócio/conteúdo.",
].join("\n");

export class ResetGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResetGuardError";
  }
}

export interface ResetOptions {
  yes: boolean;
  help: boolean;
}

const PRODUCTION_URL_PATTERN = /(?:^|[^a-z])(prod|production|producao)/;

export function parseResetArgs(argv: readonly string[]): ResetOptions {
  const options: ResetOptions = { yes: false, help: false };
  for (const arg of argv) {
    if (arg === "--yes") {
      options.yes = true;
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
 * host/nome do banco na RESET_DISPOSABLE_DATABASE_URL. Em caso de URL inválida, trata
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
    const target = `${decodeURIComponent(url.hostname)} ${decodeURIComponent(url.pathname)}`.toLowerCase();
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
    throw new ResetGuardError("RESET_DISPOSABLE_DATABASE_URL não configurada no ambiente.");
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
    throw new ResetGuardError("RESET_DISPOSABLE_DATABASE_URL inválida.");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new ResetGuardError("RESET_DISPOSABLE_DATABASE_URL deve usar o protocolo PostgreSQL.");
  }
  if (!parsed.hostname || parsed.pathname.length < 2 || parsed.pathname.slice(1).includes("/")) {
    throw new ResetGuardError("Informe explicitamente o host e o nome do banco descartável.");
  }
  if (["host", "hostaddr", "port", "database", "dbname"].some((name) => parsed.searchParams.has(name))) {
    throw new ResetGuardError("Informe o destino do banco na URL, sem parâmetros de redirecionamento.");
  }
  if (isProductionDatabase(databaseUrl, env)) {
    throw new ResetGuardError("Reset bloqueado: o ambiente ou a URL indica produção.");
  }
}

export function buildResetSql(): string {
  const identifiers = BUSINESS_TABLES.map((table) => `ONLY "public"."${table}"`).join(", ");
  return `TRUNCATE TABLE ${identifiers} RESTART IDENTITY RESTRICT;`;
}

async function main(): Promise<void> {
  const options = parseResetArgs(process.argv.slice(2));
  if (options.help) {
    console.log(RESET_USAGE);
    return;
  }
  const databaseUrl = process.env.RESET_DISPOSABLE_DATABASE_URL?.trim() ?? "";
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
        `Falha ao resetar o banco (${name}). Verifique RESET_DISPOSABLE_DATABASE_URL e o schema antes de tentar novamente.`,
      );
    }
    process.exitCode = 1;
  });
}
