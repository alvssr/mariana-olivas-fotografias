import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type {
  AdminGallerySummary,
  CreateGalleryOutput,
  ListAdminGalleryMediaOutput,
  UpdateGalleryOutput,
} from "@/application/dtos/admin";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { useConfirmDialog } from "../ui/confirm-dialog";
import {
  DEFAULT_PAGE_SIZE,
  paginateItems,
  type PageSize,
} from "../ui/pagination";
import { AdminHttpError, HTTP_UNAUTHORIZED } from "./admin-http";
import {
  queueHasVideo,
} from "./gallery-media";
import {
  createAdminGallery,
  deleteAdminGallery,
  deleteAdminGalleryMedia,
  listAdminGalleries,
  listAdminGalleryMedia,
  previewAdminGalleryArchive,
  updateAdminGallery,
  updateAdminGalleryStatus,
} from "./gallery-manager-api";
import {
  DEFAULT_GALLERY_WATERMARK,
  emptyGalleryForm,
  formatAlbumExpiration,
  formatCentsForInput,
  validateGalleryForm,
  type GalleryFormState,
} from "./gallery-manager-helpers";
import { useGalleryUploadQueue } from "./use-gallery-upload-queue";

export type GalleryMode = "idle" | "editing" | "creating";
export type GalleryTab = "media" | "queue";

/**
 * Orquestra o estado do gerenciador de galerias: listagem, seleção, criação,
 * edição, status, paginação de mídias e exclusão confirmada de álbuns/mídias.
 */
export function useGalleryManager() {
  const router = useRouter();
  const [galleries, setGalleries] = useState<AdminGallerySummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<GalleryMode>("idle");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<GalleryTab>("media");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savingGallery, setSavingGallery] = useState(false);
  const [deletingGallery, setDeletingGallery] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [form, setForm] = useState<GalleryFormState>(emptyGalleryForm);
  const [cover, setCover] = useState<string | null>(null);
  const [mediaSelection, setMediaSelection] = useState<string[]>([]);
  const [media, setMedia] = useState<ListAdminGalleryMediaOutput | null>(null);
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaPageSize, setMediaPageSize] =
    useState<PageSize>(DEFAULT_PAGE_SIZE);
  const [revision, setRevision] = useState(0);
  const confirmation = useConfirmDialog();

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
    router.refresh();
  }, [router]);

  const loadGalleries = useCallback(async () => {
    setLoading(true);
    try {
      const items = await listAdminGalleries();
      setGalleries(items);
      setSelectedId((current) => {
        if (current && items.some((item) => item.id === current)) {
          return current;
        }
        return items[0]?.id ?? null;
      });
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
        handleUnauthorized();
        return;
      }
      setError(
        cause instanceof AdminHttpError
          ? cause.message
          : "Falha de conexão ao carregar as galerias.",
      );
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized]);

  const {
    queue,
    localSelection,
    setLocalSelection,
    uploading,
    progress,
    queueAllSelected,
    addFiles,
    confirmRemoveLocal,
    retryQueueItem,
    uploadPending,
    resetQueue,
  } = useGalleryUploadQueue({
    albumType: form.type,
    cover,
    setCover,
    askConfirmation: confirmation.ask,
    onUnauthorized: handleUnauthorized,
    onShowQueueTab: () => setActiveTab("queue"),
    onIncrementRevision: () => setRevision((value) => value + 1),
    onRefreshGalleries: loadGalleries,
    setError,
    setNotice,
  });

  const busy =
    savingGallery ||
    deletingGallery ||
    uploading ||
    updatingStatus ||
    confirmation.loading;

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const items = await listAdminGalleries();
        if (!active) return;
        setGalleries(items);
        setSelectedId(items[0]?.id ?? null);
      } catch (cause) {
        if (!active) return;
        if (
          cause instanceof AdminHttpError &&
          cause.status === HTTP_UNAUTHORIZED
        ) {
          handleUnauthorized();
          return;
        }
        setError(
          cause instanceof AdminHttpError
            ? cause.message
            : "Falha de conexão ao carregar as galerias.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [handleUnauthorized]);

  const selected =
    galleries.find((gallery) => gallery.id === selectedId) ?? null;
  const mediaGalleryId = selectedId;
  const items = media && media.galleryId === mediaGalleryId ? media.items : [];
  const paginatedMedia = paginateItems(items, mediaPage, mediaPageSize);
  const mediaCount =
    media && media.galleryId === mediaGalleryId
      ? media.items.length
      : selected
        ? selected.photoCount + selected.videoCount
        : 0;

  useEffect(() => {
    if (!mediaGalleryId) return;
    const controller = new AbortController();
    async function readMedia() {
      try {
        const result = await listAdminGalleryMedia(
          mediaGalleryId!,
          controller.signal,
        );
        if (!controller.signal.aborted) setMedia(result);
      } catch (cause) {
        if (controller.signal.aborted) return;
        if (
          cause instanceof AdminHttpError &&
          cause.status === HTTP_UNAUTHORIZED
        ) {
          handleUnauthorized();
          return;
        }
        setError(
          cause instanceof Error ? cause.message : "Falha ao carregar mídias.",
        );
      }
    }
    void readMedia();
    return () => controller.abort();
  }, [mediaGalleryId, revision, handleUnauthorized]);

  function changeMediaPageSize(size: PageSize) {
    setMediaPageSize(size);
    setMediaPage(1);
  }

  function selectGallery(gallery: AdminGallerySummary) {
    if (busy) return;
    if (gallery.id !== selectedId) {
      resetQueue();
      setSelectedId(gallery.id);
      setMediaPage(1);
      setActiveTab("media");
      setCover(gallery.coverPhotoId);
      setMode("idle");
      setEditingId(null);
      return;
    }
    if (mode !== "idle") {
      setMode("idle");
      setEditingId(null);
      setActiveTab("media");
    }
  }

  function edit(gallery: AdminGallerySummary) {
    if (busy) return;
    resetQueue();
    setSelectedId(gallery.id);
    setEditingId(gallery.id);
    setMode("editing");
    setMediaPage(1);
    setActiveTab("media");
    setForm({
      title: gallery.title,
      type: gallery.type,
      pin: "",
      includedPhotos: String(gallery.includedPhotos),
      includedVideos: String(gallery.includedVideos),
      discountMinQuantity: String(gallery.discountMinQuantity),
      discountPercent: String(gallery.discountPercent),
      photoPrice: formatCentsForInput(gallery.photoPriceCents),
      videoPrice: formatCentsForInput(gallery.videoPriceCents),
      watermarkText: DEFAULT_GALLERY_WATERMARK,
      expiresAt: formatAlbumExpiration(gallery.expiresAt),
    });
    setCover(gallery.coverPhotoId);
  }

  function startCreating() {
    resetQueue();
    setEditingId(null);
    setSelectedId(null);
    setMode("creating");
    setMedia(null);
    setMediaPage(1);
    setActiveTab("queue");
    setForm(emptyGalleryForm);
  }

  async function performSaveGallery(
    payload: Record<string, unknown>,
    watermarkText: string | undefined,
    targetEditingId: string | null,
  ) {
    setSavingGallery(true);
    setNotice(null);
    setError(null);
    try {
      const localCover = queue.some((item) => item.id === cover);
      const saved: CreateGalleryOutput | UpdateGalleryOutput = targetEditingId
        ? await updateAdminGallery(targetEditingId, {
            ...payload,
            ...(localCover ? {} : { coverPhotoId: cover }),
          })
        : await createAdminGallery(payload);
      setGalleries((current) =>
        targetEditingId
          ? current.map((item) =>
              item.id === saved.id ? { ...item, ...saved } : item,
            )
          : [{ ...saved, photoCount: 0, videoCount: 0 }, ...current],
      );
      setEditingId(saved.id);
      setSelectedId(saved.id);
      setMode("editing");
      setActiveTab("queue");
      setForm((current) => ({ ...current, pin: "" }));
      setRevision((value) => value + 1);
      setNotice(`Galeria "${saved.title}" salva.`);
      await uploadPending(saved.id, watermarkText);
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
        handleUnauthorized();
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível salvar o álbum.",
      );
    } finally {
      setSavingGallery(false);
    }
  }

  async function saveGallery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validated = validateGalleryForm(form, {
      privatePinRequired: !editingId || !selected?.isPrivate,
    });
    if (!("payload" in validated)) {
      setError(validated.error ?? "Dados do álbum inválidos.");
      return;
    }
    const watermarkText = validated.watermarkText;
    if (!validated.payload) {
      setError("Dados do álbum inválidos.");
      return;
    }
    const payload = {
      ...validated.payload,
      ...(editingId && form.expiresAt === formatAlbumExpiration(selected?.expiresAt) ? { expiresAt: undefined } : {}),
    };
    if (form.type === GalleryType.PUBLIC_EVENT && queueHasVideo(queue)) {
      setError("Remova os vídeos da fila para salvar um álbum público.");
      return;
    }
    const targetEditingId = editingId;
    const actionLabel = targetEditingId
      ? `salvar as alterações da galeria "${payload.title}"`
      : `criar a galeria "${payload.title}"`;
    setError(null);
    setNotice(null);
    confirmation.ask({
      title: "Salvar configurações do álbum?",
      description: `Tem certeza que deseja ${actionLabel}?`,
      tone: "primary",
      closeOnConfirm: queue.some((item) => item.status === "pending"),
      action: () =>
        performSaveGallery(payload, watermarkText, targetEditingId),
    });
  }

  async function performDeleteGallery(target: AdminGallerySummary, confirmedOrderCount: number) {
    setDeletingGallery(true);
    setError(null);
    setNotice(null);
    try {
      await deleteAdminGallery(target.id, confirmedOrderCount);
      const remaining = galleries.filter((item) => item.id !== target.id);
      setGalleries(remaining);
      resetQueue();
      setMediaPage(1);
      setActiveTab("media");
      if (selectedId === target.id || editingId === target.id) {
        setSelectedId(remaining[0]?.id ?? null);
        setCover(remaining[0]?.coverPhotoId ?? null);
      }
      setEditingId(null);
      setMode("idle");
      setMedia(null);
      setForm(emptyGalleryForm);
      setNotice(`Álbum "${target.title}" arquivado.`);
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
        handleUnauthorized();
      }
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível excluir o álbum.",
      );
    } finally {
      setDeletingGallery(false);
    }
  }

  async function confirmDeleteGallery(target: AdminGallerySummary) {
    if (busy) return;
    setDeletingGallery(true);
    setError(null);
    try {
      const impact = await previewAdminGalleryArchive(target.id);
      confirmation.ask({
        title: "Excluir álbum?",
        description: `O álbum "${target.title}" será arquivado e sairá da vitrine. ` +
          `Histórico: ${impact.linkedOrderCount} pedido(s) vinculado(s), que permanecem no financeiro. ` +
          `${impact.removedPhotoCount} mídia(s) serão removidas e ${impact.retainedPhotoCount} protegidas serão mantidas.`,
        confirmLabel: "Excluir e arquivar",
        tone: "danger",
        action: () => performDeleteGallery(target, impact.linkedOrderCount),
      });
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) handleUnauthorized();
      setError(cause instanceof Error ? cause.message : "Não foi possível consultar o histórico do álbum.");
    } finally {
      setDeletingGallery(false);
    }
  }

  async function performDeleteMedia(targetGalleryId: string, ids: string[]) {
    setSavingGallery(true);
    setError(null);
    try {
      await deleteAdminGalleryMedia(targetGalleryId, ids);
      if (cover && ids.includes(cover)) setCover(null);
      setMediaSelection([]);
      setRevision((value) => value + 1);
      await loadGalleries();
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
        handleUnauthorized();
      }
      setError(
        cause instanceof Error ? cause.message : "Falha ao remover mídias.",
      );
    } finally {
      setSavingGallery(false);
    }
  }

  function deleteMedia() {
    if (!selectedId || mediaSelection.length < 2) return;
    const targetGalleryId = selectedId;
    const ids = [...mediaSelection];
    confirmation.ask({
      title: "Remover mídias do álbum?",
      description: `Tem certeza que deseja remover ${ids.length} mídia(s) do álbum? Esta ação não pode ser desfeita.`,
      tone: "danger",
      action: () => performDeleteMedia(targetGalleryId, ids),
    });
  }

  async function publishSelectedGallery() {
    if (!selected || !canPublish || busy || queue.length > 0) return;
    setError(null);
    setNotice(null);
    setUpdatingStatus(true);
    try {
      // DELIVERED is the persisted status that enables checkout and delivery (ADR-0008).
      const updated = await updateAdminGalleryStatus(selected.id, GalleryStatus.DELIVERED);
      setGalleries((current) =>
        current.map((gallery) =>
          gallery.id === updated.id
            ? { ...gallery, status: updated.status }
            : gallery,
        ),
      );
      setNotice("Galeria publicada.");
    } catch (cause) {
      if (cause instanceof AdminHttpError) {
        if (cause.status === HTTP_UNAUTHORIZED) {
          handleUnauthorized();
          return;
        }
        setError(cause.message);
        return;
      }
      setError("Falha de conexão ao atualizar o status da galeria.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  const canShare =
    selected !== null &&
    (selected.status === GalleryStatus.READY ||
      selected.status === GalleryStatus.DELIVERED);
  const canPublish =
    selected?.status === GalleryStatus.DRAFT ||
    selected?.status === GalleryStatus.PROCESSING ||
    selected?.status === GalleryStatus.READY;

  return {
    galleries,
    selected,
    selectedId,
    editingId,
    mode,
    activeTab,
    loading,
    error,
    notice,
    busy,
    savingGallery,
    updatingStatus,
    uploading,
    cover,
    form,
    media,
    mediaGalleryId,
    items,
    paginatedMedia,
    mediaPage,
    mediaPageSize,
    mediaCount,
    mediaSelection,
    queue,
    localSelection,
    progress,
    queueAllSelected,
    canShare,
    canPublish,
    confirmation,
    setActiveTab,
    setCover,
    setForm,
    setMediaSelection,
    setLocalSelection,
    setMediaPage,
    changeMediaPageSize,
    loadGalleries,
    selectGallery,
    edit,
    startCreating,
    saveGallery,
    confirmDeleteGallery,
    publishSelectedGallery,
    handleUnauthorized,
    deleteMedia,
    addFiles,
    confirmRemoveLocal,
    retryQueueItem,
  };
}
