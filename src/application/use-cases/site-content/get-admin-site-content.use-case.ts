import type { SiteContentOutput } from "@/application/dtos/site-content";
import type { SiteContentRepository } from "@/application/ports/site-content.repository";
import { resolveSiteContent } from "./site-content-mappers";

export interface GetAdminSiteContentDeps {
  siteContent: SiteContentRepository;
}

/**
 * Carrega o conteúdo editorial vigente (já com fallback aplicado) para
 * preencher o formulário administrativo de Sobre e Hero.
 */
export class GetAdminSiteContentUseCase {
  constructor(private readonly deps: GetAdminSiteContentDeps) {}

  async execute(): Promise<SiteContentOutput> {
    return resolveSiteContent(await this.deps.siteContent.get());
  }
}
