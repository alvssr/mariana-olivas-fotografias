import { describe, expect, it } from "vitest";
import {
  assertResetAllowed,
  buildResetSql,
  BUSINESS_TABLES,
  isProductionDatabase,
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
      allowProd: false,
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

  it("interpreta --allow-prod, --help e rejeita flags desconhecidas", () => {
    expect(parseResetArgs(["--yes", "--allow-prod"])).toEqual({
      yes: true,
      allowProd: true,
      help: false,
    });
    expect(parseResetArgs(["--help"]).help).toBe(true);
    expect(() => parseResetArgs(["--force"])).toThrow(ResetGuardError);
  });

  it("bloqueia produção sem --allow-prod e libera com a flag", () => {
    expect(isProductionDatabase(PRODUCTION_URL, { NODE_ENV: "development" })).toBe(
      true,
    );
    expect(isProductionDatabase(DEVELOPMENT_URL, { NODE_ENV: "production" })).toBe(
      true,
    );
    expect(isProductionDatabase(DEVELOPMENT_URL, { NODE_ENV: "development" })).toBe(
      false,
    );

    const blocked = () =>
      assertResetAllowed({
        databaseUrl: PRODUCTION_URL,
        options: parseResetArgs(["--yes"]),
        env: { NODE_ENV: "development" },
      });
    expect(blocked).toThrow(/produção/);

    expect(() =>
      assertResetAllowed({
        databaseUrl: PRODUCTION_URL,
        options: parseResetArgs(["--yes", "--allow-prod"]),
        env: { NODE_ENV: "development" },
      }),
    ).not.toThrow();

    expect(() =>
      assertResetAllowed({
        databaseUrl: DEVELOPMENT_URL,
        options: parseResetArgs(["--yes"]),
        env: { NODE_ENV: "production" },
      }),
    ).toThrow(ResetGuardError);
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
    expect(sql).toContain("RESTART IDENTITY CASCADE");
    for (const table of BUSINESS_TABLES) {
      expect(sql).toContain(`"${table}"`);
    }
    expect(BUSINESS_TABLES).toContain("site_content");
    expect(BUSINESS_TABLES).toContain("galleries");
    expect(BUSINESS_TABLES).toContain("proposals");
    expect(sql).not.toContain("__drizzle_migrations");
  });
});
