import type { SiteContentOutput } from "@/application/dtos/site-content";
import type { SiteContentRepository } from "@/application/ports/site-content.repository";
import { resolveSiteContent } from "./site-content-mappers";

export interface GetPublicSiteContentDeps {
  siteContent: SiteContentRepository;
}

/**
 * Entrega o conteúdo da vitrine com fallback para os valores atuais,
 * pronto para renderização pública (Hero e seção Sobre).
 */
export class GetPublicSiteContentUseCase {
  constructor(private readonly deps: GetPublicSiteContentDeps) {}

  async execute(): Promise<SiteContentOutput> {
    return resolveSiteContent(await this.deps.siteContent.get());
  }
}
