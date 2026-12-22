import { ValidationError } from "../errors/domain-error";
import { requireValidDate } from "./validation";

/**
 * Conteúdo editável da vitrine e dados públicos do estúdio.
 * Campos de texto vazios representam "usar o valor padrão atual" — o
 * fallback é resolvido na camada de aplicação (ADR-0011 / RFC editorial).
 */
export const SITE_CONTENT_ID = "site";

export const SITE_CONTENT_LIMITS = {
  heroKicker: 120,
  heroTitle: 300,
  heroDescription: 1200,
  ctaLabel: 60,
  aboutDescription: 2000,
  imageAlt: 200,
  imageUrl: 2048,
  studioName: 120,
  studioLocation: 160,
  studioEmail: 254,
  instagramHandle: 30,
} as const;

export interface SiteImageFraming {
  focusX: number;
  focusY: number;
  zoom: number;
  fitMode: "cover" | "contain";
}

export interface SiteContentProps {
  id?: string;
  heroImageUrl?: string | null;
  heroImageAlt?: string;
  heroImageFraming?: SiteImageFraming | null;
  heroKicker?: string;
  heroTitle?: string;
  heroDescription?: string;
  heroPrimaryCtaLabel?: string;
  heroSecondaryCtaLabel?: string;
  aboutImageUrl?: string | null;
  aboutImageAlt?: string;
  aboutImageFraming?: SiteImageFraming | null;
  aboutDescription?: string;
  studioName?: string;
  studioLocation?: string;
  studioEmail?: string;
  studioWhatsApp?: string;
  instagramHandle?: string;
  updatedAt?: Date;
}

export interface SiteContentDetailsUpdate {
  heroImageUrl?: string | null;
  heroImageAlt?: string;
  heroImageFraming?: SiteImageFraming | null;
  heroKicker?: string;
  heroTitle?: string;
  heroDescription?: string;
  heroPrimaryCtaLabel?: string;
  heroSecondaryCtaLabel?: string;
  aboutImageUrl?: string | null;
  aboutImageAlt?: string;
  aboutImageFraming?: SiteImageFraming | null;
  aboutDescription?: string;
  studioName?: string;
  studioLocation?: string;
  studioEmail?: string;
  studioWhatsApp?: string;
  instagramHandle?: string;
}

function normalizeText(
  value: string | undefined,
  field: string,
  maxLength: number,
): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new ValidationError(`${field} deve ser um texto.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ValidationError(
      `${field} excede o limite de ${maxLength} caracteres.`,
    );
  }
  return trimmed;
}

function normalizeImageUrl(
  value: string | null | undefined,
  field: string,
): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new ValidationError(`${field} deve ser um texto.`);
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > SITE_CONTENT_LIMITS.imageUrl) {
    throw new ValidationError(
      `${field} excede o limite de ${SITE_CONTENT_LIMITS.imageUrl} caracteres.`,
    );
  }
  return trimmed;
}

export class SiteContent {
  private readonly idValue: string;
  private heroImageUrlValue: string | null;
  private heroImageAltValue: string;
  private heroImageFramingValue: SiteImageFraming | null;
  private heroKickerValue: string;
  private heroTitleValue: string;
  private heroDescriptionValue: string;
  private heroPrimaryCtaLabelValue: string;
  private heroSecondaryCtaLabelValue: string;
  private aboutImageUrlValue: string | null;
  private aboutImageAltValue: string;
  private aboutImageFramingValue: SiteImageFraming | null;
  private aboutDescriptionValue: string;
  private studioNameValue: string;
  private studioLocationValue: string;
  private studioEmailValue: string;
  private studioWhatsAppValue: string;
  private instagramHandleValue: string;
  private updatedAtValue: Date;

  private constructor(props: SiteContentProps) {
    this.idValue = props.id?.trim() || SITE_CONTENT_ID;
    this.heroImageUrlValue = normalizeImageUrl(
      props.heroImageUrl,
      "Imagem do Hero",
    );
    this.heroImageAltValue = normalizeText(
      props.heroImageAlt,
      "Texto alternativo da imagem do Hero",
      SITE_CONTENT_LIMITS.imageAlt,
    );
    this.heroImageFramingValue = props.heroImageFraming ? { ...props.heroImageFraming } : null;
    this.heroKickerValue = normalizeText(
      props.heroKicker,
      "Localização do Hero",
      SITE_CONTENT_LIMITS.heroKicker,
    );
    this.heroTitleValue = normalizeText(
      props.heroTitle,
      "Título do Hero",
      SITE_CONTENT_LIMITS.heroTitle,
    );
    this.heroDescriptionValue = normalizeText(
      props.heroDescription,
      "Descrição do Hero",
      SITE_CONTENT_LIMITS.heroDescription,
    );
    this.heroPrimaryCtaLabelValue = normalizeText(
      props.heroPrimaryCtaLabel,
      "Rótulo do CTA principal",
      SITE_CONTENT_LIMITS.ctaLabel,
    );
    this.heroSecondaryCtaLabelValue = normalizeText(
      props.heroSecondaryCtaLabel,
      "Rótulo do CTA secundário",
      SITE_CONTENT_LIMITS.ctaLabel,
    );
    this.aboutImageUrlValue = normalizeImageUrl(
      props.aboutImageUrl,
      "Imagem do Sobre",
    );
    this.aboutImageAltValue = normalizeText(
      props.aboutImageAlt,
      "Texto alternativo da imagem do Sobre",
      SITE_CONTENT_LIMITS.imageAlt,
    );
    this.aboutImageFramingValue = props.aboutImageFraming ? { ...props.aboutImageFraming } : null;
    this.aboutDescriptionValue = normalizeText(
      props.aboutDescription,
      "Descrição do Sobre",
      SITE_CONTENT_LIMITS.aboutDescription,
    );
    this.studioNameValue = normalizeText(props.studioName, "Nome do estúdio", SITE_CONTENT_LIMITS.studioName);
    this.studioLocationValue = normalizeText(props.studioLocation, "Localização do estúdio", SITE_CONTENT_LIMITS.studioLocation);
    this.studioEmailValue = normalizeText(props.studioEmail, "E-mail do estúdio", SITE_CONTENT_LIMITS.studioEmail);
    this.studioWhatsAppValue = props.studioWhatsApp ?? "";
    this.instagramHandleValue = normalizeText(props.instagramHandle, "Usuário do Instagram", SITE_CONTENT_LIMITS.instagramHandle);
    this.updatedAtValue = requireValidDate(
      props.updatedAt ?? new Date(),
      "Data de atualização",
    );
  }

  static create(props: SiteContentProps = {}): SiteContent {
    return new SiteContent(props);
  }

  get id(): string {
    return this.idValue;
  }

  get heroImageUrl(): string | null {
    return this.heroImageUrlValue;
  }

  get heroImageAlt(): string {
    return this.heroImageAltValue;
  }

  get heroImageFraming(): SiteImageFraming | null {
    return this.heroImageFramingValue ? { ...this.heroImageFramingValue } : null;
  }

  get heroKicker(): string {
    return this.heroKickerValue;
  }

  get heroTitle(): string {
    return this.heroTitleValue;
  }

  get heroDescription(): string {
    return this.heroDescriptionValue;
  }

  get heroPrimaryCtaLabel(): string {
    return this.heroPrimaryCtaLabelValue;
  }

  get heroSecondaryCtaLabel(): string {
    return this.heroSecondaryCtaLabelValue;
  }

  get aboutImageUrl(): string | null {
    return this.aboutImageUrlValue;
  }

  get aboutImageAlt(): string {
    return this.aboutImageAltValue;
  }

  get aboutImageFraming(): SiteImageFraming | null {
    return this.aboutImageFramingValue ? { ...this.aboutImageFramingValue } : null;
  }

  get aboutDescription(): string {
    return this.aboutDescriptionValue;
  }

  get studioName(): string {
    return this.studioNameValue;
  }

  get studioLocation(): string {
    return this.studioLocationValue;
  }

  get studioEmail(): string {
    return this.studioEmailValue;
  }

  get studioWhatsApp(): string {
    return this.studioWhatsAppValue;
  }

  get instagramHandle(): string {
    return this.instagramHandleValue;
  }

  get updatedAt(): Date {
    return new Date(this.updatedAtValue.getTime());
  }

  updateDetails(changes: SiteContentDetailsUpdate, at: Date = new Date()): void {
    if (changes.heroImageUrl !== undefined) {
      this.heroImageUrlValue = normalizeImageUrl(
        changes.heroImageUrl,
        "Imagem do Hero",
      );
    }
    if (changes.heroImageAlt !== undefined) {
      this.heroImageAltValue = normalizeText(
        changes.heroImageAlt,
        "Texto alternativo da imagem do Hero",
        SITE_CONTENT_LIMITS.imageAlt,
      );
    }
    if (changes.heroImageFraming !== undefined) {
      this.heroImageFramingValue = changes.heroImageFraming ? { ...changes.heroImageFraming } : null;
    }
    if (changes.heroKicker !== undefined) {
      this.heroKickerValue = normalizeText(
        changes.heroKicker,
        "Localização do Hero",
        SITE_CONTENT_LIMITS.heroKicker,
      );
    }
    if (changes.heroTitle !== undefined) {
      this.heroTitleValue = normalizeText(
        changes.heroTitle,
        "Título do Hero",
        SITE_CONTENT_LIMITS.heroTitle,
      );
    }
    if (changes.heroDescription !== undefined) {
      this.heroDescriptionValue = normalizeText(
        changes.heroDescription,
        "Descrição do Hero",
        SITE_CONTENT_LIMITS.heroDescription,
      );
    }
    if (changes.heroPrimaryCtaLabel !== undefined) {
      this.heroPrimaryCtaLabelValue = normalizeText(
        changes.heroPrimaryCtaLabel,
        "Rótulo do CTA principal",
        SITE_CONTENT_LIMITS.ctaLabel,
      );
    }
    if (changes.heroSecondaryCtaLabel !== undefined) {
      this.heroSecondaryCtaLabelValue = normalizeText(
        changes.heroSecondaryCtaLabel,
        "Rótulo do CTA secundário",
        SITE_CONTENT_LIMITS.ctaLabel,
      );
    }
    if (changes.aboutImageUrl !== undefined) {
      this.aboutImageUrlValue = normalizeImageUrl(
        changes.aboutImageUrl,
        "Imagem do Sobre",
      );
    }
    if (changes.aboutImageAlt !== undefined) {
      this.aboutImageAltValue = normalizeText(
        changes.aboutImageAlt,
        "Texto alternativo da imagem do Sobre",
        SITE_CONTENT_LIMITS.imageAlt,
      );
    }
    if (changes.aboutImageFraming !== undefined) {
      this.aboutImageFramingValue = changes.aboutImageFraming ? { ...changes.aboutImageFraming } : null;
    }
    if (changes.aboutDescription !== undefined) {
      this.aboutDescriptionValue = normalizeText(
        changes.aboutDescription,
        "Descrição do Sobre",
        SITE_CONTENT_LIMITS.aboutDescription,
      );
    }
    if (changes.studioName !== undefined) {
      this.studioNameValue = normalizeText(changes.studioName, "Nome do estúdio", SITE_CONTENT_LIMITS.studioName);
    }
    if (changes.studioLocation !== undefined) {
      this.studioLocationValue = normalizeText(changes.studioLocation, "Localização do estúdio", SITE_CONTENT_LIMITS.studioLocation);
    }
    if (changes.studioEmail !== undefined) {
      this.studioEmailValue = normalizeText(changes.studioEmail, "E-mail do estúdio", SITE_CONTENT_LIMITS.studioEmail);
    }
    if (changes.studioWhatsApp !== undefined) {
      this.studioWhatsAppValue = changes.studioWhatsApp;
    }
    if (changes.instagramHandle !== undefined) {
      this.instagramHandleValue = normalizeText(changes.instagramHandle, "Usuário do Instagram", SITE_CONTENT_LIMITS.instagramHandle);
    }
    this.updatedAtValue = requireValidDate(at, "Data de atualização");
  }
}
