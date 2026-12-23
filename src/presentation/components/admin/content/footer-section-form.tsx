import { SITE_CONTENT_LIMITS } from "@/domain/entities/site-content";
import { Card } from "../../ui/card";
import { Input } from "../../ui/input";
import { instagramLinkPreview, type StudioDetailsFormState, type UpdateFormField } from "./site-content-form";

type Props = {
  studioForm: StudioDetailsFormState;
  updateField: UpdateFormField<StudioDetailsFormState>;
};

/** Renders the controlled studio contact fields and Instagram link preview. */
export function FooterSectionForm({ studioForm, updateField }: Props) {
  const instagramLink = instagramLinkPreview(studioForm.instagramHandle);

  return (
    <Card className="flex flex-col gap-gutter-md p-gutter-lg">
      <header className="border-b border-border pb-gutter-md">
        <h2 className="font-title text-title-md text-on-surface">
          Rodapé &amp; Informações do Estúdio
        </h2>
        <p className="font-body text-body-sm text-on-surface-muted">
          Campos em branco usam os valores padrão da vitrine.
        </p>
      </header>
      <div className="grid grid-cols-1 gap-gutter-md md:grid-cols-2">
        <Input
          label="Nome do estúdio"
          name="studio-name"
          maxLength={SITE_CONTENT_LIMITS.studioName}
          value={studioForm.studioName}
          onChange={(event) =>
            updateField("studioName", event.target.value)
          }
        />
        <Input
          label="Localização"
          name="studio-location"
          maxLength={SITE_CONTENT_LIMITS.studioLocation}
          value={studioForm.studioLocation}
          onChange={(event) =>
            updateField("studioLocation", event.target.value)
          }
        />
        <Input
          label="E-mail"
          name="studio-email"
          type="email"
          maxLength={SITE_CONTENT_LIMITS.studioEmail}
          value={studioForm.studioEmail}
          onChange={(event) =>
            updateField("studioEmail", event.target.value)
          }
        />
        <Input
          label="@ do Instagram"
          name="instagram-handle"
          maxLength={SITE_CONTENT_LIMITS.instagramHandle + 1}
          value={studioForm.instagramHandle}
          onChange={(event) =>
            updateField("instagramHandle", event.target.value)
          }
          hint={instagramLink ?? "Use letras, números, pontos ou sublinhados."}
        />
      </div>
    </Card>
  );
}
