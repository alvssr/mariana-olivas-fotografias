import { eq } from "drizzle-orm";
import type { SiteContentRepository } from "@/application/ports/site-content.repository";
import { SiteContent, SITE_CONTENT_ID } from "@/domain/entities/site-content";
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

  async save(content: SiteContent): Promise<void> {
    const row = siteContentToRow(content);
    await this.db
      .insert(siteContent)
      .values(row)
      .onConflictDoUpdate({
        target: siteContent.id,
        set: {
          heroImageUrl: row.heroImageUrl,
          heroImageAlt: row.heroImageAlt,
          heroKicker: row.heroKicker,
          heroTitle: row.heroTitle,
          heroDescription: row.heroDescription,
          heroPrimaryCtaLabel: row.heroPrimaryCtaLabel,
          heroSecondaryCtaLabel: row.heroSecondaryCtaLabel,
          aboutImageUrl: row.aboutImageUrl,
          aboutImageAlt: row.aboutImageAlt,
          aboutDescription: row.aboutDescription,
          updatedAt: row.updatedAt,
        },
      });
  }
}
