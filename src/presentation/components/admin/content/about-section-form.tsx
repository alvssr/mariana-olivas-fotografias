import { Card } from "../../ui/card";
import { Input } from "../../ui/input";
import { Textarea } from "../../ui/textarea";
import { DEFAULT_SITE_IMAGE_FRAMING } from "../../home/site-image-framing";
import { EditorialImageFramer, type EditorialImageUploadProps } from "./editorial-image-framer";
import type { SiteContentFormState, UpdateFormField } from "./site-content-form";

type AboutFields = Pick<
  SiteContentFormState,
  | "aboutImageUrl"
  | "aboutImageAlt"
  | "aboutImageFraming"
  | "aboutDescription"
>;

type Props = EditorialImageUploadProps & {
  form: AboutFields;
  updateField: UpdateFormField<SiteContentFormState, keyof AboutFields>;
};

/** Renders the controlled fields for the public About section. */
export function AboutSectionForm({ form, updateField, busy, uploading, onUpload }: Props) {
  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <header className="border-b border-border pb-gutter-md">
        <h2 className="font-title text-title-md text-on-surface">
          Seção Sobre
        </h2>
        <p className="font-body text-body-sm text-on-surface-muted">
          Foto e descrição exibidas em &ldquo;Sobre o estúdio&rdquo; na
          página inicial. Separe parágrafos com uma linha em branco.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-gutter-md lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-4">
          <span className="font-sans text-label-md text-on-surface">
            Foto do Sobre
          </span>
          <EditorialImageFramer
            section="about"
            imageUrl={form.aboutImageUrl}
            framing={form.aboutImageFraming ?? DEFAULT_SITE_IMAGE_FRAMING.about}
            busy={busy}
            onFramingChange={(value) => updateField("aboutImageFraming", value)}
            onUrlChange={(value) => updateField("aboutImageUrl", value)}
            uploading={uploading}
            onUpload={onUpload}
          />
          <Input
            label="Texto alternativo da imagem"
            name="about-image-alt"
            value={form.aboutImageAlt}
            onChange={(event) =>
              updateField("aboutImageAlt", event.target.value)
            }
            placeholder="Descrição acessível da foto"
          />
        </div>

        <div className="flex flex-col gap-gutter-md lg:col-span-8">
          <Textarea
            label="Descrição do Sobre"
            name="about-description"
            value={form.aboutDescription}
            onChange={(event) =>
              updateField("aboutDescription", event.target.value)
            }
            placeholder="O estúdio nasceu da vontade de fotografar sem pressa..."
            hint="Aceita múltiplos parágrafos separados por linha em branco."
            className="min-h-[220px]"
          />
        </div>
      </div>
    </Card>
  );
}
