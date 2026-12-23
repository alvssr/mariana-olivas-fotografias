"use client";

import { Alert } from "../../ui/alert";
import { Button } from "../../ui/button";
import { ConfirmDialog } from "../../ui/confirm-dialog";
import { Spinner } from "../../ui/spinner";
import { AboutSectionForm } from "./about-section-form";
import { FooterSectionForm } from "./footer-section-form";
import { HeroSectionForm } from "./hero-section-form";
import { useSiteContentManager } from "./use-site-content-manager";

/** Composes the editorial sections into a single confirmed publication form. */
export function SiteContentManager() {
  const {
    draft, dirty, loading, saving, uploadingSection, error, notice, busy,
    confirmation, updateField, updateStudioField, confirmImageUpload, save,
  } = useSiteContentManager();

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-gutter-xl p-5 md:p-8">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {loading ? (
        <div className="flex items-center gap-3 font-body text-body-md text-on-surface-muted">
          <Spinner />
          Carregando conteúdo da vitrine...
        </div>
      ) : draft ? (
        <form className="flex flex-col gap-gutter-xl" data-dirty={dirty} onSubmit={save}>
          <fieldset disabled={busy} className="flex flex-col gap-gutter-xl">
            <HeroSectionForm
              form={draft.editorial}
              updateField={updateField}
              busy={busy}
              uploading={uploadingSection === "hero"}
              onUpload={(event) => confirmImageUpload(event, "hero")}
            />
            <AboutSectionForm
              form={draft.editorial}
              updateField={updateField}
              busy={busy}
              uploading={uploadingSection === "about"}
              onUpload={(event) => confirmImageUpload(event, "about")}
            />
            <FooterSectionForm studioForm={draft.studio} updateField={updateStudioField} />
          </fieldset>

          <div className="flex justify-end">
            <Button type="submit" size="lg" loading={saving} disabled={busy}>
              Salvar conteúdo da vitrine
            </Button>
          </div>
        </form>
      ) : null}

      <ConfirmDialog
        open={confirmation.request !== null}
        title={confirmation.request?.title ?? ""}
        description={confirmation.request?.description ?? ""}
        confirmLabel={confirmation.request?.confirmLabel}
        cancelLabel={confirmation.request?.cancelLabel}
        tone={confirmation.request?.tone}
        loading={confirmation.loading}
        onConfirm={confirmation.confirm}
        onCancel={confirmation.cancel}
      />
    </div>
  );
}
