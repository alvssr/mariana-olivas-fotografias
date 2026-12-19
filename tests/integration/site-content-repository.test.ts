import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/infrastructure/db/database";
import { DrizzleSiteContentRepository } from "@/infrastructure/db/repositories";
import * as schema from "@/infrastructure/db/schema";
import { aSiteContent, FIXED_NOW } from "../support/in-memory";

const connectionString = process.env.TEST_DATABASE_URL;

describe.runIf(Boolean(connectionString))(
  "conteúdo da vitrine em PostgreSQL",
  () => {
    let client: Client;
    let db: Database;

    beforeAll(async () => {
      client = new Client({ connectionString });
      await client.connect();
      const namespace = `site_content_${randomUUID().replaceAll("-", "")}`;
      await client.query("BEGIN");
      await client.query(`CREATE SCHEMA ${namespace}`);
      await client.query(`SET LOCAL search_path TO ${namespace}`);
      const migration = await readFile(
        new URL("../../drizzle/0009_site_content.sql", import.meta.url),
        "utf8",
      );
      await client.query(
        migration.replace(/^(?:BEGIN|COMMIT);[ \t]*\r?$/gm, ""),
      );
      db = drizzle(client, { schema });
    });

    afterAll(async () => {
      await client?.end();
    });

    it("persiste singleton com upsert e lê de volta os dados do Sobre e Hero", async () => {
      const repository = new DrizzleSiteContentRepository(db);
      expect(await repository.get()).toBeNull();

      await repository.save(
        aSiteContent({
          heroTitle: "Título inicial",
          aboutDescription: "Sobre inicial",
          updatedAt: FIXED_NOW,
        }),
      );
      expect(await repository.get()).toMatchObject({
        id: "site",
        heroTitle: "Título inicial",
        aboutDescription: "Sobre inicial",
        updatedAt: FIXED_NOW,
      });

      const updatedAt = new Date(FIXED_NOW.getTime() + 60_000);
      await repository.save(
        aSiteContent({
          heroTitle: "Título atualizado",
          heroImageUrl: null,
          aboutDescription: "Sobre atualizado",
          updatedAt,
        }),
      );

      expect(await repository.get()).toMatchObject({
        id: "site",
        heroTitle: "Título atualizado",
        heroImageUrl: null,
        aboutDescription: "Sobre atualizado",
        updatedAt,
      });
      const rows = await db.select().from(schema.siteContent);
      expect(rows).toHaveLength(1);
    });
  },
);
