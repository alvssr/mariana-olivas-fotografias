import { Card } from "../../ui/card";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { DEFAULT_SITE_IMAGE_FRAMING } from "../../home/site-image-framing";
import { EditorialImageFramer, type EditorialImageUploadProps } from "./editorial-image-framer";
import type { SiteContentFormState, UpdateFormField } from "./site-content-form";

type HeroFields = Pick<
  SiteContentFormState,
  | "heroImageUrl"
  | "heroImageAlt"
  | "heroImageFraming"
  | "heroKicker"
  | "heroTitle"
  | "heroDescription"
  | "heroPrimaryCtaLabel"
  | "heroSecondaryCtaLabel"
>;

type Props = EditorialImageUploadProps & {
  form: HeroFields;
  updateField: UpdateFormField<SiteContentFormState, keyof HeroFields>;
};

/** Renders the controlled fields for the public Hero section. */
export function HeroSectionForm({ form, updateField, busy, uploading, onUpload }: Props) {
  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <header className="border-b border-border pb-gutter-md">
        <h2 className="font-title text-title-md text-on-surface">
          Bloco Hero
        </h2>
        <p className="font-body text-body-sm text-on-surface-muted">
          Imagem e textos do topo da vitrine. Campos em branco usam os
          valores atuais do estúdio.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-4">
          <span className="font-sans text-label-md text-on-surface">
            Imagem do Hero
          </span>
          <EditorialImageFramer
            section="hero"
            imageUrl={form.heroImageUrl}
            framing={form.heroImageFraming ?? DEFAULT_SITE_IMAGE_FRAMING.hero}
            busy={busy}
            onFramingChange={(value) => updateField("heroImageFraming", value)}
            onUrlChange={(value) => updateField("heroImageUrl", value)}
            uploading={uploading}
            onUpload={onUpload}
          />
          <Input
            label="Texto alternativo da imagem"
            name="hero-image-alt"
            value={form.heroImageAlt}
            onChange={(event) =>
              updateField("heroImageAlt", event.target.value)
            }
            placeholder="Descrição acessível da foto"
          />
        </div>

        <div className="flex flex-col gap-gutter-md lg:col-span-8">
          <Input
            label="Kicker / localização"
            name="hero-kicker"
            value={form.heroKicker}
            onChange={(event) =>
              updateField("heroKicker", event.target.value)
            }
            placeholder="São Paulo · Atendimento em todo o Brasil"
          />
          <Input
            label="Título principal"
            name="hero-title"
            value={form.heroTitle}
            onChange={(event) =>
              updateField("heroTitle", event.target.value)
            }
            placeholder="Fotografia autoral para histórias..."
          />
          <Textarea
            label="Descrição curta"
            name="hero-description"
            value={form.heroDescription}
            onChange={(event) =>
              updateField("heroDescription", event.target.value)
            }
            placeholder="Casamentos intimistas, gestações, famílias..."
          />
          <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
            <Input
              label="Rótulo do CTA principal"
              name="hero-primary-cta-label"
              value={form.heroPrimaryCtaLabel}
              onChange={(event) =>
                updateField("heroPrimaryCtaLabel", event.target.value)
              }
              placeholder="Solicitar orçamento"
            />
            <Input
              label="Rótulo do CTA secundário"
              name="hero-secondary-cta-label"
              value={form.heroSecondaryCtaLabel}
              onChange={(event) =>
                updateField("heroSecondaryCtaLabel", event.target.value)
              }
              placeholder="Explorar portfólio"
            />
          </div>
        </div>
      </div>
    </Card>
  );
}
