import {
  updateSiteContentInputSchema,
  type SiteContentOutput,
} from "@/application/dtos/site-content";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { SiteContentRepository } from "@/application/ports/site-content.repository";
import {
  SiteContent,
  SITE_CONTENT_ID,
} from "@/domain/entities/site-content";
import { resolveSiteContent } from "./site-content-mappers";

export interface UpdateSiteContentDeps {
  siteContent: SiteContentRepository;
  logger: LoggerPort;
  now?: () => Date;
}

/**
 * Atualiza o conteúdo editorial único da vitrine (Hero e Sobre). Campos
 * vazios persistem como override vazio e voltam a usar o fallback padrão.
 */
export class UpdateSiteContentUseCase {
  constructor(private readonly deps: UpdateSiteContentDeps) {}

  async execute(rawInput: unknown): Promise<SiteContentOutput> {
    const input = updateSiteContentInputSchema.parse(rawInput);
    const current = await this.deps.siteContent.get();
    const timestamp = this.now();
    const content =
      current ??
      SiteContent.create({
        id: SITE_CONTENT_ID,
        updatedAt: timestamp,
      });

    content.updateDetails(
      {
        heroImageUrl: input.heroImageUrl,
        heroImageAlt: input.heroImageAlt,
        heroKicker: input.heroKicker,
        heroTitle: input.heroTitle,
        heroDescription: input.heroDescription,
        heroPrimaryCtaLabel: input.heroPrimaryCtaLabel,
        heroSecondaryCtaLabel: input.heroSecondaryCtaLabel,
        aboutImageUrl: input.aboutImageUrl,
        aboutImageAlt: input.aboutImageAlt,
        aboutDescription: input.aboutDescription,
      },
      timestamp,
    );
    await this.deps.siteContent.save(content);
    this.deps.logger.info(
      "admin.site-content.updated",
      sanitizeLogContext({
        siteContentId: content.id,
        fields: Object.keys(input).filter(
          (key) => input[key as keyof typeof input] !== undefined,
        ),
      }),
    );
    return resolveSiteContent(content);
  }

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date();
  }
}
