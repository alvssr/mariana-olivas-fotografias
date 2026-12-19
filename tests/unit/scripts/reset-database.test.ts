import { describe, expect, it } from "vitest";
import {
  assertResetAllowed,
  buildResetSql,
  BUSINESS_TABLES,
  parseResetArgs,
  ResetGuardError,
} from "../../../scripts/reset-database";

const DEVELOPMENT_URL = "postgresql://studio:secret@localhost:5432/mariana_dev";
const PRODUCTION_URL =
  "postgresql://studio:secret@prod-db.example.com:5432/mariana_prod";

describe("script seguro de reset do banco", () => {
  it("exige confirmação explícita --yes", () => {
    expect(parseResetArgs([])).toEqual({
      yes: false,
      help: false,
    });
    expect(() =>
      assertResetAllowed({
        databaseUrl: DEVELOPMENT_URL,
        options: parseResetArgs([]),
        env: { NODE_ENV: "development" },
      }),
    ).toThrow(ResetGuardError);
    expect(() =>
      assertResetAllowed({
        databaseUrl: DEVELOPMENT_URL,
        options: parseResetArgs(["--yes"]),
        env: { NODE_ENV: "development" },
      }),
    ).not.toThrow();
  });

  it("aceita --help e recusa flags desconhecidas e a antiga exceção para produção", () => {
    expect(parseResetArgs(["--help"]).help).toBe(true);
    expect(() => parseResetArgs(["--force"])).toThrow(ResetGuardError);
    expect(() => parseResetArgs(["--allow-prod"])).toThrow(ResetGuardError);
  });

  it("bloqueia produção mesmo quando a URL foi informada explicitamente", () => {
    const options = parseResetArgs(["--yes"]);
    expect(() => assertResetAllowed({
      databaseUrl: PRODUCTION_URL,
      options,
      env: { NODE_ENV: "development" },
    })).toThrow(/produção/);

    for (const field of ["NODE_ENV", "VERCEL_ENV", "APP_ENV"]) {
      expect(() => assertResetAllowed({
        databaseUrl: DEVELOPMENT_URL,
        options,
        env: { [field]: "production" },
      })).toThrow(/produção/);
    }
  });

  it("exige uma URL dedicada com host e nome explícitos", () => {
    const options = parseResetArgs(["--yes"]);
    expect(() => assertResetAllowed({
      databaseUrl: "",
      options,
      env: { DATABASE_URL: DEVELOPMENT_URL },
    })).toThrow(/RESET_DISPOSABLE_DATABASE_URL/);
    expect(() => assertResetAllowed({
      databaseUrl: "postgresql://localhost",
      options,
      env: {},
    })).toThrow(/host e o nome/);
    expect(() => assertResetAllowed({
      databaseUrl: `${DEVELOPMENT_URL}?host=another.example.com`,
      options,
      env: {},
    })).toThrow(/parâmetros de redirecionamento/);
  });

  it("rejeita URL ausente, inválida ou fora do protocolo PostgreSQL", () => {
    const yes = parseResetArgs(["--yes"]);
    expect(() =>
      assertResetAllowed({
        databaseUrl: "   ",
        options: yes,
        env: { NODE_ENV: "development" },
      }),
    ).toThrow(ResetGuardError);
    expect(() =>
      assertResetAllowed({
        databaseUrl: "nao-e-url",
        options: yes,
        env: { NODE_ENV: "development" },
      }),
    ).toThrow(ResetGuardError);
    expect(() =>
      assertResetAllowed({
        databaseUrl: "mysql://root@localhost/studio",
        options: yes,
        env: { NODE_ENV: "development" },
      }),
    ).toThrow(ResetGuardError);
  });

  it("limpa somente tabelas de negócio/conteúdo preservando migrations", () => {
    const sql = buildResetSql();
    expect(sql).toMatch(/^TRUNCATE TABLE /);
    expect(sql).toContain("RESTART IDENTITY RESTRICT");
    for (const table of BUSINESS_TABLES) {
      expect(sql).toContain(`ONLY "public"."${table}"`);
    }
    expect(BUSINESS_TABLES).toContain("site_content");
    expect(BUSINESS_TABLES).toContain("galleries");
    expect(BUSINESS_TABLES).toContain("proposals");
    expect(sql).not.toContain("__drizzle_migrations");
    expect(sql).not.toContain("CASCADE");
  });
});
