"use client";

import { DEFAULT_HERO_FRAMING, heroImageStyle } from "../home/hero-image-style";

import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  siteContentSchema,
  type UpdateSiteContentInput,
} from "@/application/dtos/site-content";
import { SITE_CONTENT_LIMITS } from "@/domain/entities/site-content";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { ConfirmDialog, useConfirmDialog } from "../ui/confirm-dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { Textarea } from "../ui/textarea";
import {
  instagramLinkPreview,
  siteContentFormFromContent,
  studioDetailsFormFromContent,
  validateSiteContentForm,
  validateStudioDetailsForm,
  type SiteContentFormState,
  type StudioDetailsFormState,
} from "./site-content-form";
import {
  ContentUploadError,
  uploadContentImages,
  validateContentImageFiles,
} from "./content-upload";

const EMPTY_STUDIO_FORM: StudioDetailsFormState = {
  studioName: "",
  studioLocation: "",
  studioEmail: "",
  instagramHandle: "",
};

async function errorMessage(response: Response, fallback: string) {
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
  } | null;
  return payload?.message ?? fallback;
}

type UploadField = "heroImageUrl" | "aboutImageUrl";

export function SiteContentManager() {
  const router = useRouter();
  const [form, setForm] = useState<SiteContentFormState | null>(null);
  const [studioForm, setStudioForm] = useState(EMPTY_STUDIO_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<UploadField | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const confirmation = useConfirmDialog();

  const instagramLink = instagramLinkPreview(studioForm.instagramHandle);
  const busy = saving || uploadingField !== null || confirmation.request !== null;

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
    router.refresh();
  }, [router]);

  const fetchContent = useCallback(async () => {
    const response = await fetch("/api/admin/site-content", {
      cache: "no-store",
    });
    if (response.status === 401) {
      handleUnauthorized();
      return null;
    }
    if (!response.ok) {
      throw new Error(
        await errorMessage(
          response,
          "Não foi possível carregar o conteúdo da vitrine.",
        ),
      );
    }
    return siteContentSchema.parse(await response.json());
  }, [handleUnauthorized]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const content = await fetchContent();
        if (!active) return;
        if (content) {
          setForm(siteContentFormFromContent(content));
          setStudioForm(studioDetailsFormFromContent(content));
        }
        setLoading(false);
      } catch (cause) {
        if (!active) return;
        setError(
          cause instanceof Error
            ? cause.message
            : "Falha de conexão ao carregar o conteúdo da vitrine.",
        );
        setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [fetchContent]);

  function updateField<K extends keyof SiteContentFormState>(
    field: K,
    value: SiteContentFormState[K],
  ) {
    setForm((current) => current && { ...current, [field]: value });
  }

  function confirmImageUpload(
    event: ChangeEvent<HTMLInputElement>,
    scope: "hero" | "about",
  ) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length === 0) return;
    if (files.length > 1) {
      setError("Selecione uma única imagem por seção.");
      return;
    }
    const [file] = files;
    const rejected = validateContentImageFiles([file]);
    if (rejected.length > 0) {
      setError(`Imagem inválida: ${rejected[0]}.`);
      return;
    }
    setError(null);
    const section = scope === "hero" ? "Hero" : "Sobre";
    confirmation.ask({
      title: `Atualizar imagem do ${section}?`,
      description: "A nova imagem aparecerá na prévia. Salve o conteúdo para publicá-la.",
      action: () => uploadImage(scope, file),
    });
  }

  async function uploadImage(scope: "hero" | "about", file: File) {
    const field: UploadField = scope === "hero" ? "heroImageUrl" : "aboutImageUrl";
    setNotice(null);
    setUploadingField(field);
    try {
      const [url] = await uploadContentImages(scope, [file]);
      if (!url) throw new Error("O upload não retornou a URL da imagem.");
      updateField(field, url);
    } catch (cause) {
      if (cause instanceof ContentUploadError && cause.status === 401) {
        handleUnauthorized();
      } else {
        setError(
          cause instanceof Error
            ? cause.message
            : "Não foi possível enviar a imagem.",
        );
      }
    } finally {
      setUploadingField(null);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !form) return;
    const editorial = validateSiteContentForm(form);
    if (!("payload" in editorial)) {
      setError(editorial.error);
      return;
    }
    const studio = validateStudioDetailsForm(studioForm);
    if (!studio.payload) {
      setError(studio.error);
      return;
    }

    setError(null);
    confirmation.ask({
      title: "Salvar conteúdo da vitrine?",
      description: "As alterações do Hero, Sobre e Rodapé serão publicadas na vitrine.",
      action: () => performSave({ ...editorial.payload, ...studio.payload }),
    });
  }

  async function performSave(payload: UpdateSiteContentInput) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/site-content", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(
            response,
            "Não foi possível salvar o conteúdo da vitrine.",
          ),
        );
        return;
      }
      const content = siteContentSchema.parse(await response.json());
      setForm(siteContentFormFromContent(content));
      setStudioForm(studioDetailsFormFromContent(content));
      setNotice("Conteúdo da vitrine atualizado.");
      router.refresh();
    } catch {
      setError("Falha de conexão ao salvar o conteúdo da vitrine.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-gutter-xl p-5 md:p-8">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      {loading ? (
        <div className="flex items-center gap-3 font-body text-body-md text-on-surface-muted">
          <Spinner />
          Carregando conteúdo da vitrine...
        </div>
      ) : form ? (
        <form className="flex flex-col gap-gutter-xl" onSubmit={save}>
          <fieldset disabled={busy} className="flex flex-col gap-gutter-xl">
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
                  <div className="relative aspect-[4/3] overflow-hidden rounded-sm border border-border bg-surface-subtle">
                    {form.heroImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={form.heroImageUrl}
                        alt="Prévia da imagem do Hero"
                        className="h-full w-full"
                        style={heroImageStyle(form.heroImageFraming)}
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center font-body text-body-sm text-on-surface-muted">
                        Sem imagem
                      </div>
                    )}
                  </div>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-sans text-label-md text-on-surface">
                      Enviar imagem
                    </span>
                    <input
                      type="file"
                      name="hero-image-upload"
                      accept="image/jpeg,image/png,image/webp"
                      multiple={false}
                      disabled={busy}
                      onChange={(event) =>
                        confirmImageUpload(event, "hero")
                      }
                      className="min-h-11 w-full cursor-pointer rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface-muted file:mr-3 file:rounded-sm file:border-0 file:bg-soft-highlight file:px-3 file:py-2 file:font-sans file:text-label-md file:text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </label>
                  {uploadingField === "heroImageUrl" ? (
                    <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
                      <Spinner />
                      Enviando imagem...
                    </div>
                  ) : null}
                  <Input
                    label="URL da imagem"
                    name="hero-image-url"
                    value={form.heroImageUrl}
                    onChange={(event) =>
                      updateField("heroImageUrl", event.target.value)
                    }
                    placeholder="https://... ou /api/media/site/..."
                    hint="Use o upload ou cole uma URL http(s)."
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
                  <fieldset className="grid grid-cols-2 gap-3">
                    <legend className="mb-2 font-sans text-label-md">Enquadramento</legend>
                    {([
                      { key: "focusX", label: "Foco horizontal (%)", min: 0, max: 100, step: 1 },
                      { key: "focusY", label: "Foco vertical (%)", min: 0, max: 100, step: 1 },
                      { key: "zoom", label: "Zoom", min: 1, max: 3, step: 0.05 },
                    ] as const).map(({ key, label, min, max, step }) => (
                      <Input key={key} label={label} type="number" required
                        min={min} max={max} step={step}
                        value={(form.heroImageFraming ?? DEFAULT_HERO_FRAMING)[key]}
                        onChange={(event) => updateField("heroImageFraming", {
                          ...(form.heroImageFraming ?? DEFAULT_HERO_FRAMING),
                          [key]: Number(event.target.value),
                        })}
                      />
                    ))}
                    <label className="flex flex-col gap-1.5 font-sans text-label-md">
                      Ajuste
                      <select className="min-h-11 rounded-sm border border-border bg-surface px-2"
                        value={(form.heroImageFraming ?? DEFAULT_HERO_FRAMING).fitMode}
                        onChange={(event) => updateField("heroImageFraming", {
                          ...(form.heroImageFraming ?? DEFAULT_HERO_FRAMING),
                          fitMode: event.target.value === "cover" ? "cover" : "contain",
                        })}
                      >
                        <option value="contain">Mostrar inteira</option>
                        <option value="cover">Preencher área</option>
                      </select>
                    </label>
                  </fieldset>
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
                  <div className="relative aspect-[4/5] overflow-hidden rounded-sm border border-border bg-surface-subtle">
                    {form.aboutImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={form.aboutImageUrl}
                        alt="Prévia da imagem do Sobre"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center font-body text-body-sm text-on-surface-muted">
                        Sem imagem
                      </div>
                    )}
                  </div>
                  <label className="flex flex-col gap-1.5">
                    <span className="font-sans text-label-md text-on-surface">
                      Enviar imagem
                    </span>
                    <input
                      type="file"
                      name="about-image-upload"
                      accept="image/jpeg,image/png,image/webp"
                      multiple={false}
                      disabled={busy}
                      onChange={(event) =>
                        confirmImageUpload(event, "about")
                      }
                      className="min-h-11 w-full cursor-pointer rounded-sm border border-border bg-surface px-3 py-2 font-sans text-body-sm text-on-surface-muted file:mr-3 file:rounded-sm file:border-0 file:bg-soft-highlight file:px-3 file:py-2 file:font-sans file:text-label-md file:text-primary focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                  </label>
                  {uploadingField === "aboutImageUrl" ? (
                    <div className="flex items-center gap-2 font-body text-body-sm text-on-surface-muted">
                      <Spinner />
                      Enviando imagem...
                    </div>
                  ) : null}
                  <Input
                    label="URL da imagem"
                    name="about-image-url"
                    value={form.aboutImageUrl}
                    onChange={(event) =>
                      updateField("aboutImageUrl", event.target.value)
                    }
                    placeholder="https://... ou /api/media/site/..."
                    hint="Use o upload ou cole uma URL http(s)."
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
                    setStudioForm({ ...studioForm, studioName: event.target.value })
                  }
                />
                <Input
                  label="Localização"
                  name="studio-location"
                  maxLength={SITE_CONTENT_LIMITS.studioLocation}
                  value={studioForm.studioLocation}
                  onChange={(event) =>
                    setStudioForm({ ...studioForm, studioLocation: event.target.value })
                  }
                />
                <Input
                  label="E-mail"
                  name="studio-email"
                  type="email"
                  maxLength={SITE_CONTENT_LIMITS.studioEmail}
                  value={studioForm.studioEmail}
                  onChange={(event) =>
                    setStudioForm({ ...studioForm, studioEmail: event.target.value })
                  }
                />
                <Input
                  label="@ do Instagram"
                  name="instagram-handle"
                  maxLength={SITE_CONTENT_LIMITS.instagramHandle + 1}
                  value={studioForm.instagramHandle}
                  onChange={(event) =>
                    setStudioForm({ ...studioForm, instagramHandle: event.target.value })
                  }
                  hint={instagramLink ?? "Use letras, números, pontos ou sublinhados."}
                />
              </div>
            </Card>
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
