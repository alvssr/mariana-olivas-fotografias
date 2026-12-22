import {
  siteImageFramingSchema,
  siteContentSchema,
  type SiteContentOutput,
} from "@/application/dtos/site-content";
import type { SiteContent } from "@/domain/entities/site-content";
import { DEFAULT_SITE_CONTENT } from "./site-content-defaults";

function textOrFallback(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : fallback;
}

function imageOrFallback(
  value: string | null | undefined,
  fallback: string,
): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Resolve o conteúdo persistido aplicando fallback campo a campo para os
 * valores atuais da vitrine, garantindo que a página pública nunca fique
 * vazia mesmo antes da primeira edição.
 */
export function resolveSiteContent(
  content: SiteContent | null,
): SiteContentOutput {
  const heroFraming = siteImageFramingSchema.safeParse(content?.heroImageFraming);
  const aboutFraming = siteImageFramingSchema.safeParse(content?.aboutImageFraming);
  return siteContentSchema.parse({
    hero: {
      ...(heroFraming.success ? { framing: heroFraming.data } : {}),
      imageUrl: imageOrFallback(
        content?.heroImageUrl,
        DEFAULT_SITE_CONTENT.hero.imageUrl,
      ),
      imageAlt: textOrFallback(
        content?.heroImageAlt,
        DEFAULT_SITE_CONTENT.hero.imageAlt,
      ),
      kicker: textOrFallback(
        content?.heroKicker,
        DEFAULT_SITE_CONTENT.hero.kicker,
      ),
      title: textOrFallback(
        content?.heroTitle,
        DEFAULT_SITE_CONTENT.hero.title,
      ),
      description: textOrFallback(
        content?.heroDescription,
        DEFAULT_SITE_CONTENT.hero.description,
      ),
      primaryCtaLabel: textOrFallback(
        content?.heroPrimaryCtaLabel,
        DEFAULT_SITE_CONTENT.hero.primaryCtaLabel,
      ),
      secondaryCtaLabel: textOrFallback(
        content?.heroSecondaryCtaLabel,
        DEFAULT_SITE_CONTENT.hero.secondaryCtaLabel,
      ),
    },
    about: {
      ...(aboutFraming.success ? { framing: aboutFraming.data } : {}),
      imageUrl: imageOrFallback(
        content?.aboutImageUrl,
        DEFAULT_SITE_CONTENT.about.imageUrl,
      ),
      imageAlt: textOrFallback(
        content?.aboutImageAlt,
        DEFAULT_SITE_CONTENT.about.imageAlt,
      ),
      description: textOrFallback(
        content?.aboutDescription,
        DEFAULT_SITE_CONTENT.about.description,
      ),
    },
    studio: {
      name: textOrFallback(content?.studioName, DEFAULT_SITE_CONTENT.studio.name),
      location: textOrFallback(content?.studioLocation, DEFAULT_SITE_CONTENT.studio.location),
      email: textOrFallback(content?.studioEmail, DEFAULT_SITE_CONTENT.studio.email),
      ...(content?.studioWhatsApp ? { whatsapp: content.studioWhatsApp } : {}),
      instagramHandle: textOrFallback(
        content?.instagramHandle,
        DEFAULT_SITE_CONTENT.studio.instagramHandle,
      ),
    },
    updatedAt: content ? content.updatedAt.toISOString() : null,
  });
}

export function defaultSiteContent(): SiteContentOutput {
  return resolveSiteContent(null);
}
