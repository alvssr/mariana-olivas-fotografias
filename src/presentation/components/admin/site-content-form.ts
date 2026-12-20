import {
  instagramHandleSchema,
  siteImageFramingSchema,
  studioDetailsSchema,
  type SiteContentOutput,
} from "@/application/dtos/site-content";
import { DEFAULT_SITE_CONTENT } from "@/application/use-cases/site-content/site-content-defaults";
import type { z } from "zod";
import { SITE_CONTENT_LIMITS, type SiteImageFraming } from "@/domain/entities/site-content";
import { isValidContentImageUrl } from "./content-manager-helpers";

/** Updates a controlled field with a value of the corresponding type. */
export type UpdateFormField<Form, Field extends keyof Form = keyof Form> = <Key extends Field>(
  field: Key,
  value: Form[Key],
) => void;

export type SiteContentFormState = {
  heroImageUrl: string;
  heroImageAlt: string;
  heroImageFraming?: SiteImageFraming;
  heroKicker: string;
  heroTitle: string;
  heroDescription: string;
  heroPrimaryCtaLabel: string;
  heroSecondaryCtaLabel: string;
  aboutImageUrl: string;
  aboutImageAlt: string;
  aboutImageFraming?: SiteImageFraming;
  aboutDescription: string;
};

/** Maps published editorial content to the editable fields. */
export function siteContentFormFromContent(
  content: SiteContentOutput,
): SiteContentFormState {
  return {
    heroImageUrl: content.hero.imageUrl,
    heroImageAlt: content.hero.imageAlt,
    ...(content.hero.framing ? { heroImageFraming: content.hero.framing } : {}),
    heroKicker: content.hero.kicker,
    heroTitle: content.hero.title,
    heroDescription: content.hero.description,
    heroPrimaryCtaLabel: content.hero.primaryCtaLabel,
    heroSecondaryCtaLabel: content.hero.secondaryCtaLabel,
    aboutImageUrl: content.about.imageUrl,
    aboutImageAlt: content.about.imageAlt,
    ...(content.about.framing ? { aboutImageFraming: content.about.framing } : {}),
    aboutDescription: content.about.description,
  };
}

function checkMax(
  value: string,
  max: number,
  message: string,
): string | null {
  return value.length > max ? message : null;
}

/** Normalizes the editorial draft and validates the PATCH fields. */
export function validateSiteContentForm(values: SiteContentFormState) {
  const heroImageUrl = values.heroImageUrl.trim();
  if (heroImageUrl && !isValidContentImageUrl(heroImageUrl)) {
    return { error: "A imagem do Hero é inválida." } as const;
  }
  const aboutImageUrl = values.aboutImageUrl.trim();
  if (aboutImageUrl && !isValidContentImageUrl(aboutImageUrl)) {
    return { error: "A imagem do Sobre é inválida." } as const;
  }

  const heroKicker = values.heroKicker.trim();
  const heroTitle = values.heroTitle.trim();
  const heroDescription = values.heroDescription.trim();
  const heroImageAlt = values.heroImageAlt.trim();
  const heroPrimaryCtaLabel = values.heroPrimaryCtaLabel.trim();
  const heroSecondaryCtaLabel = values.heroSecondaryCtaLabel.trim();
  const aboutImageAlt = values.aboutImageAlt.trim();
  const aboutDescription = values.aboutDescription.trim();

  const limitsError =
    checkMax(
      heroKicker,
      SITE_CONTENT_LIMITS.heroKicker,
      `A localização do Hero aceita até ${SITE_CONTENT_LIMITS.heroKicker} caracteres.`,
    ) ??
    checkMax(
      heroTitle,
      SITE_CONTENT_LIMITS.heroTitle,
      `O título do Hero aceita até ${SITE_CONTENT_LIMITS.heroTitle} caracteres.`,
    ) ??
    checkMax(
      heroDescription,
      SITE_CONTENT_LIMITS.heroDescription,
      `A descrição do Hero aceita até ${SITE_CONTENT_LIMITS.heroDescription} caracteres.`,
    ) ??
    checkMax(
      heroImageAlt,
      SITE_CONTENT_LIMITS.imageAlt,
      `O texto alternativo do Hero aceita até ${SITE_CONTENT_LIMITS.imageAlt} caracteres.`,
    ) ??
    checkMax(
      heroPrimaryCtaLabel,
      SITE_CONTENT_LIMITS.ctaLabel,
      `O rótulo do CTA principal aceita até ${SITE_CONTENT_LIMITS.ctaLabel} caracteres.`,
    ) ??
    checkMax(
      heroSecondaryCtaLabel,
      SITE_CONTENT_LIMITS.ctaLabel,
      `O rótulo do CTA secundário aceita até ${SITE_CONTENT_LIMITS.ctaLabel} caracteres.`,
    ) ??
    checkMax(
      aboutImageAlt,
      SITE_CONTENT_LIMITS.imageAlt,
      `O texto alternativo do Sobre aceita até ${SITE_CONTENT_LIMITS.imageAlt} caracteres.`,
    ) ??
    checkMax(
      aboutDescription,
      SITE_CONTENT_LIMITS.aboutDescription,
      `A descrição do Sobre aceita até ${SITE_CONTENT_LIMITS.aboutDescription} caracteres.`,
    );
  if (limitsError) return { error: limitsError } as const;
  const heroFraming = siteImageFramingSchema.optional().safeParse(values.heroImageFraming);
  const aboutFraming = siteImageFramingSchema.optional().safeParse(values.aboutImageFraming);
  if (!heroFraming.success || !aboutFraming.success) {
    return { error: "Confira o foco e o zoom das imagens." } as const;
  }

  return {
    payload: {
      heroImageUrl: heroImageUrl || null,
      heroImageAlt,
      ...(heroFraming.data ? { heroImageFraming: heroFraming.data } : {}),
      heroKicker,
      heroTitle,
      heroDescription,
      heroPrimaryCtaLabel,
      heroSecondaryCtaLabel,
      aboutImageUrl: aboutImageUrl || null,
      aboutImageAlt,
      ...(aboutFraming.data ? { aboutImageFraming: aboutFraming.data } : {}),
      aboutDescription,
    },
  } as const;
}

export type StudioDetailsFormState = z.input<typeof studioDetailsSchema>;

/** Maps the current studio details to the footer fields. */
export function studioDetailsFormFromContent(
  { studio }: SiteContentOutput,
): StudioDetailsFormState {
  return {
    studioName: studio.name,
    studioLocation: studio.location,
    studioEmail: studio.email,
    instagramHandle: studio.instagramHandle,
  };
}

/** Normalizes and validates the editable studio details. */
export function validateStudioDetailsForm(values: StudioDetailsFormState) {
  const result = studioDetailsSchema.safeParse(values);
  return result.success
    ? { payload: result.data }
    : { error: result.error.issues[0].message };
}

/** Returns the effective public Instagram link for a valid handle. */
export function instagramLinkPreview(value: string): string | null {
  const handle = instagramHandleSchema.safeParse(value);
  if (!handle.success) return null;
  return `https://instagram.com/${handle.data || DEFAULT_SITE_CONTENT.studio.instagramHandle}`;
}

export type SiteContentDraft = {
  editorial: SiteContentFormState;
  studio: StudioDetailsFormState;
};

/** Creates a draft and comparison baseline from the server response. */
export function siteContentDraftFromContent(content: SiteContentOutput): SiteContentDraft {
  return {
    editorial: siteContentFormFromContent(content),
    studio: studioDetailsFormFromContent(content),
  };
}

/** Detects changes to the editable values, including image framing. */
export function isSiteContentDirty(draft: SiteContentDraft, saved: SiteContentDraft): boolean {
  return draft !== saved && JSON.stringify(draft) !== JSON.stringify(saved);
}
