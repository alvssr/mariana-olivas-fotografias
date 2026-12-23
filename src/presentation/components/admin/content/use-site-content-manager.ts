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
import { useConfirmDialog } from "../../ui/confirm-dialog";
import type { SiteImageSection } from "../../home/site-image-framing";
import {
  isSiteContentDirty,
  siteContentDraftFromContent,
  validateSiteContentForm,
  validateStudioDetailsForm,
  type SiteContentDraft,
  type SiteContentFormState,
  type StudioDetailsFormState,
} from "./site-content-form";
import {
  ContentUploadError,
  uploadContentImages,
  validateContentImageFiles,
} from "./content-upload";

const SITE_CONTENT_ENDPOINT = "/api/admin/site-content";
const IMAGE_URL_FIELDS = {
  hero: "heroImageUrl",
  about: "aboutImageUrl",
} satisfies Record<SiteImageSection, keyof SiteContentFormState>;
const SECTION_LABELS = { hero: "Hero", about: "Sobre" } satisfies Record<SiteImageSection, string>;

async function errorMessage(response: Response, fallback: string) {
  const payload: unknown = await response.json().catch(() => null);
  if (payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string") {
    return payload.message;
  }
  return fallback;
}

/** Owns the editorial draft and coordinates confirmed uploads and publication. */
export function useSiteContentManager() {
  const router = useRouter();
  const [draft, setDraft] = useState<SiteContentDraft | null>(null);
  const [saved, setSaved] = useState<SiteContentDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingSection, setUploadingSection] = useState<SiteImageSection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const confirmation = useConfirmDialog();

  const dirty = draft !== null && saved !== null && isSiteContentDirty(draft, saved);
  const busy = saving || uploadingSection !== null || confirmation.request !== null;

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
    router.refresh();
  }, [router]);

  const fetchContent = useCallback(async () => {
    const response = await fetch(SITE_CONTENT_ENDPOINT, {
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
          resetDraft(siteContentDraftFromContent(content));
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

  function resetDraft(next: SiteContentDraft) {
    setDraft(next);
    setSaved(next);
  }

  function updateField<K extends keyof SiteContentFormState>(
    field: K,
    value: SiteContentFormState[K],
  ) {
    setDraft((current) => current && {
      ...current,
      editorial: { ...current.editorial, [field]: value },
    });
  }

  function updateStudioField<K extends keyof StudioDetailsFormState>(
    field: K,
    value: StudioDetailsFormState[K],
  ) {
    setDraft((current) => current && {
      ...current,
      studio: { ...current.studio, [field]: value },
    });
  }

  function confirmImageUpload(
    event: ChangeEvent<HTMLInputElement>,
    scope: SiteImageSection,
  ) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length === 0) return;
    // Each section has one published image URL and accepts a single upload.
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
    const section = SECTION_LABELS[scope];
    confirmation.ask({
      title: `Atualizar imagem do ${section}?`,
      description: "A nova imagem aparecerá na prévia. Salve o conteúdo para publicá-la.",
      action: () => uploadImage(scope, file),
    });
  }

  async function uploadImage(scope: SiteImageSection, file: File) {
    setNotice(null);
    setUploadingSection(scope);
    try {
      const [url] = await uploadContentImages(scope, [file]);
      if (!url) throw new Error("O upload não retornou a URL da imagem.");
      updateField(IMAGE_URL_FIELDS[scope], url);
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
      setUploadingSection(null);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !draft) return;
    const editorial = validateSiteContentForm(draft.editorial);
    if (!("payload" in editorial)) {
      setError(editorial.error);
      return;
    }
    const studio = validateStudioDetailsForm(draft.studio);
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
      const response = await fetch(SITE_CONTENT_ENDPOINT, {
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
      resetDraft(siteContentDraftFromContent(content));
      setNotice("Conteúdo da vitrine atualizado.");
      router.refresh();
    } catch {
      setError("Falha de conexão ao salvar o conteúdo da vitrine.");
    } finally {
      setSaving(false);
    }
  }

  return {
    draft,
    dirty,
    loading,
    saving,
    uploadingSection,
    error,
    notice,
    busy,
    confirmation,
    updateField,
    updateStudioField,
    confirmImageUpload,
    save,
  };
}
