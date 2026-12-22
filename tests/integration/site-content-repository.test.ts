import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/infrastructure/db/database";
import { DrizzleSiteContentRepository } from "@/infrastructure/db/repositories";
import * as schema from "@/infrastructure/db/schema";
import { FIXED_NOW } from "../support/in-memory";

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
      for (const path of [
        "0009_site_content.sql",
        "0012_site_content_studio_footer.sql",
        "0013_hero_image_framing.sql",
        "0014_about_image_framing.sql",
        "0021_studio_whatsapp.sql",
      ]) {
        const migration = await readFile(new URL(`../../drizzle/${path}`, import.meta.url), "utf8");
        await client.query(migration.replace(/^(?:BEGIN|COMMIT);[ \t]*\r?$/gm, ""));
      }
      db = drizzle(client, { schema });
    });

    afterAll(async () => {
      await client?.end();
    });

    it("persiste singleton com upsert e lê de volta os dados do Sobre e Hero", async () => {
      const repository = new DrizzleSiteContentRepository(db);
      expect(await repository.get()).toBeNull();

      await repository.updateDetails({
        heroTitle: "Título inicial",
        aboutDescription: "Sobre inicial",
      }, FIXED_NOW);
      expect(await repository.get()).toMatchObject({
        id: "site",
        heroTitle: "Título inicial",
        aboutDescription: "Sobre inicial",
        studioName: "",
        instagramHandle: "",
        updatedAt: FIXED_NOW,
      });

      const updatedAt = new Date(FIXED_NOW.getTime() + 60_000);
      const heroImageUrl = "/api/media/site/uploads/new-hero.jpg";
      const aboutImageUrl = "/api/media/site/uploads/new-about.jpg";
      const heroImageFraming = { focusX: 20, focusY: 60, zoom: 2, fitMode: "cover" } as const;
      const aboutImageFraming = { focusX: 50, focusY: 30, zoom: 1.25, fitMode: "contain" } as const;
      await repository.updateDetails({ heroImageUrl, aboutImageUrl, heroImageFraming, aboutImageFraming }, updatedAt);
      const studioDetails = {
        studioName: "Estúdio Luz",
        studioLocation: "Cuiabá, MT",
        studioEmail: "oi@estudioluz.com.br",
        instagramHandle: "estudio.luz",
      };
      const saved = await repository.updateDetails(studioDetails, updatedAt);
      const expected = {
        ...studioDetails,
        id: "site",
        heroTitle: "Título inicial",
        heroImageUrl,
        aboutDescription: "Sobre inicial",
        aboutImageUrl,
        heroImageFraming,
        aboutImageFraming,
        updatedAt,
      };
      expect(saved).toMatchObject(expected);
      expect(await repository.get()).toMatchObject(expected);
      const rows = await db.select().from(schema.siteContent);
      expect(rows).toHaveLength(1);
    });
  },
);
