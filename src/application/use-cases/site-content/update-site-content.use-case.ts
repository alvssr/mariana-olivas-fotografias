import {
  updateSiteContentInputSchema,
  type SiteContentOutput,
} from "@/application/dtos/site-content";
import type { LoggerPort } from "@/application/ports/logger.port";
import { sanitizeLogContext } from "@/application/ports/logger.port";
import type { SiteContentRepository } from "@/application/ports/site-content.repository";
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
    const content = await this.deps.siteContent.updateDetails(input, this.now());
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
