import { eq } from "drizzle-orm";
import type { SiteContentRepository } from "@/application/ports/site-content.repository";
import { SiteContent, SITE_CONTENT_ID, type SiteContentDetailsUpdate } from "@/domain/entities/site-content";
import type { Database } from "../database";
import { siteContentFromRow, siteContentToRow } from "../mappers";
import { siteContent } from "../schema";

export class DrizzleSiteContentRepository implements SiteContentRepository {
  constructor(private readonly db: Database) {}

  async get(): Promise<SiteContent | null> {
    const [row] = await this.db
      .select()
      .from(siteContent)
      .where(eq(siteContent.id, SITE_CONTENT_ID))
      .limit(1);
    return row ? siteContentFromRow(row) : null;
  }

  async updateDetails(
    changes: SiteContentDetailsUpdate,
    updatedAt: Date,
  ): Promise<SiteContent> {
    const row = siteContentToRow(SiteContent.create({ ...changes, updatedAt }));
    // No conflito, preserve as colunas omitidas, inclusive em edições concorrentes.
    const changedFields = (Object.keys(changes) as (keyof SiteContentDetailsUpdate)[])
      .filter((key) => changes[key] !== undefined);
    const [saved] = await this.db
      .insert(siteContent)
      .values(row)
      .onConflictDoUpdate({
        target: siteContent.id,
        set: {
          ...Object.fromEntries(changedFields.map((key) => [key, row[key]])),
          updatedAt: row.updatedAt,
        },
      })
      .returning();
    return siteContentFromRow(saved!);
  }
}
