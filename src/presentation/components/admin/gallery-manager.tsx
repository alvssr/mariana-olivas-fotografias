"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import type {
  AdminGallerySummary,
  ListAdminGalleryMediaOutput,
  CreateGalleryOutput,
  ProcessPhotoDerivativesOutput,
  RequestPhotoUploadBatchOutput,
  UpdateGalleryOutput,
  UpdateGalleryStatusOutput,
} from "@/application/dtos/admin";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Alert } from "../ui/alert";
import { Badge, type BadgeTone } from "../ui/badge";
import { Button, ButtonLink } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import { ConfirmDialog, useConfirmDialog } from "../ui/confirm-dialog";
import { Input } from "../ui/input";
import { PaginationControls } from "../ui/pagination-controls";
import {
  DEFAULT_PAGE_SIZE,
  paginateItems,
  type PageSize,
} from "../ui/pagination";
import { Spinner } from "../ui/spinner";
import {
  clientPreviewHref,
  DEFAULT_GALLERY_WATERMARK,
  emptyGalleryForm,
  isMediaSelectable,
  selectAllMedia,
  toggleQueueSelection,
  formatCentsForInput,
  sanitizePinInput,
  validateGalleryForm,
  type GalleryFormState,
} from "./gallery-manager-helpers";

type UploadStatus = "pending" | "uploading" | "processing" | "done" | "error";
type GalleryMode = "idle" | "editing" | "creating";
type GalleryTab = "media" | "queue";

interface QueueItem {
  id: string;
  file: File;
  previewUrl: string;
  status: UploadStatus;
  message?: string;
  ticket?: RequestPhotoUploadBatchOutput["uploads"][number];
  transferred?: boolean;
}

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_TICKET_FILES = 5;
const DIMENSION_CONCURRENCY = 3;
const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const TYPE_LABELS: Record<string, string> = {
  PRIVATE: "Privada",
  PUBLIC_EVENT: "Evento público",
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Rascunho",
  PROCESSING: "Processando",
  READY: "Publicado",
  DELIVERED: "Publicado",
  ARCHIVED: "Arquivada",
  EXPIRED: "Expirada",
};

const STATUS_TONE: Record<string, BadgeTone> = {
  DRAFT: "muted",
  PROCESSING: "soft",
  READY: "primary",
  DELIVERED: "primary",
  ARCHIVED: "muted",
  EXPIRED: "error",
};

const UPLOAD_TONE: Record<UploadStatus, BadgeTone> = {
  pending: "muted",
  uploading: "soft",
  processing: "soft",
  done: "primary",
  error: "error",
};

const UPLOAD_LABELS: Record<UploadStatus, string> = {
  pending: "Aguardando",
  uploading: "Enviando",
  processing: "Processando",
  done: "Concluído",
  error: "Erro",
};

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function formatPrice(cents: number): string {
  return brl.format(cents / 100);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function getMediaDimensions(
  file: File,
): Promise<{ width: number; height: number }> {
  if (file.type.startsWith("video/")) {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    try {
      return await new Promise<{ width: number; height: number }>(
        (resolve, reject) => {
          video.preload = "metadata";
          video.onloadedmetadata = () =>
            resolve({ width: video.videoWidth, height: video.videoHeight });
          video.onerror = () => reject(new Error("Vídeo inválido."));
          video.src = url;
        },
      );
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (typeof createImageBitmap === "function") {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return { width: bitmap.width, height: bitmap.height };
      }
    } catch {
      bitmap = null;
    } finally {
      bitmap?.close();
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Imagem inválida."));
      element.src = url;
    });
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
      throw new Error("Imagem inválida.");
    }
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const runners = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    async () => {
      while (nextIndex < items.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await worker(items[index]!, index);
      }
    },
  );
  await Promise.all(runners);
  return results;
}

async function errorMessage(response: Response, fallback: string) {
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
  } | null;
  return payload?.message ?? fallback;
}

function makeQueueId(file: File, index: number): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${index}-${file.name}`;
}

function GalleryFormFields({
  values,
  onChange,
  pinRequired,
}: {
  values: GalleryFormState;
  onChange: (next: GalleryFormState) => void;
  pinRequired: boolean;
}) {
  return (
    <>
      <Input
        label="Título do álbum"
        name="gallery-title"
        value={values.title}
        onChange={(event) =>
          onChange({ ...values, title: event.target.value })
        }
        placeholder="Casamento Ana e João"
        required
      />

      <label className="flex flex-col gap-1.5">
        <span className="font-sans text-label-md text-on-surface">
          Tipo do álbum
        </span>
        <select
          value={values.type}
          onChange={(event) =>
            onChange({
              ...values,
              type: event.target.value as GalleryType,
            })
          }
          className="min-h-11 w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value={GalleryType.PRIVATE}>
            Privada (acesso por PIN)
          </option>
          <option value={GalleryType.PUBLIC_EVENT}>
            Evento público (loja)
          </option>
        </select>
      </label>

      {values.type === GalleryType.PUBLIC_EVENT && (
        <>
          <Input
            label="Quantidade mínima para desconto"
            type="number"
            required
            min={0}
            max={10000}
            value={values.discountMinQuantity}
            onChange={(event) =>
              onChange({
                ...values,
                discountMinQuantity: event.target.value,
              })
            }
          />
          <Input
            required
            label="Desconto por quantidade (%)"
            type="number"
            min={0}
            max={99}
            step={1}
            value={values.discountPercent}
            onChange={(event) =>
              onChange({ ...values, discountPercent: event.target.value })
            }
          />
        </>
      )}

      {values.type === GalleryType.PRIVATE ? (
        <Input
          label="Fotos inclusas no pacote"
          name="included-photos"
          type="number"
          min={0}
          value={values.includedPhotos}
          onChange={(event) =>
            onChange({ ...values, includedPhotos: event.target.value })
          }
          className="tabular-nums"
          required
        />
      ) : null}

      {values.type === GalleryType.PRIVATE && (
        <Input
          label="Vídeos inclusos no pacote"
          type="number"
          min={0}
          max={10000}
          required
          value={values.includedVideos}
          onChange={(event) =>
            onChange({ ...values, includedVideos: event.target.value })
          }
        />
      )}

      <Input
        label={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Valor unitário do vídeo (R$)"
            : "Valor do vídeo extra (R$)"
        }
        name="video-price"
        inputMode="decimal"
        className="tabular-nums"
        hint={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Álbum público não tem cota inclusa: o vídeo é vendido por este valor unitário."
            : undefined
        }
        value={values.videoPrice}
        onChange={(event) =>
          onChange({ ...values, videoPrice: event.target.value })
        }
        required
      />

      <Input
        label={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Valor unitário da foto (R$)"
            : "Valor da foto extra (R$)"
        }
        name="extra-price"
        value={values.photoPrice}
        onChange={(event) =>
          onChange({ ...values, photoPrice: event.target.value })
        }
        inputMode="decimal"
        placeholder="30,00"
        className="tabular-nums"
        hint={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Álbum público não tem cota de pacote: cada foto é vendida por este valor unitário."
            : undefined
        }
        required
      />

      {values.type === GalleryType.PRIVATE ? (
        <Input
          label="PIN de acesso privado"
          name="gallery-pin"
          value={values.pin}
          onChange={(event) =>
            onChange({
              ...values,
              pin: sanitizePinInput(event.target.value),
            })
          }
          inputMode="text"
          pattern="[A-Za-z0-9]{6,}"
          minLength={6}
          autoComplete="off"
          placeholder="pelo menos 6 caracteres"
          hint={
            pinRequired
              ? "Use letras e números. Armazenado apenas como hash criptográfico."
              : "Deixe em branco para manter o PIN atual. Use letras e números."
          }
          required={pinRequired}
        />
      ) : null}

      <Input
        label="Marca d'água da prévia"
        name="watermark-text"
        value={values.watermarkText}
        onChange={(event) =>
          onChange({ ...values, watermarkText: event.target.value })
        }
        maxLength={120}
        placeholder={DEFAULT_GALLERY_WATERMARK}
        hint="Aplicada nas prévias geradas no upload em lote."
      />
    </>
  );
}

export function GalleryManager() {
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
  const [uploading, setUploading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [form, setForm] = useState(emptyGalleryForm);
  const [cover, setCover] = useState<string | null>(null);
  const [localSelection, setLocalSelection] = useState<string[]>([]);
  const [mediaSelection, setMediaSelection] = useState<string[]>([]);
  const [media, setMedia] = useState<ListAdminGalleryMediaOutput | null>(null);
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaPageSize, setMediaPageSize] =
    useState<PageSize>(DEFAULT_PAGE_SIZE);
  const [revision, setRevision] = useState(0);
  const confirmation = useConfirmDialog();
  const busy =
    savingGallery ||
    deletingGallery ||
    uploading ||
    updatingStatus ||
    confirmation.loading;
  const previewUrlsRef = useRef<string[]>([]);

  const handleUnauthorized = useCallback(() => {
    router.replace("/admin/login");
    router.refresh();
  }, [router]);

  const loadGalleries = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/galleries", {
        cache: "no-store",
      });
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(response, "Não foi possível carregar as galerias."),
        );
        return;
      }
      const payload = (await response.json()) as {
        items: AdminGallerySummary[];
      };
      setGalleries(payload.items);
      setSelectedId((current) => {
        if (current && payload.items.some((item) => item.id === current)) {
          return current;
        }
        return payload.items[0]?.id ?? null;
      });
    } catch {
      setError("Falha de conexão ao carregar as galerias.");
    } finally {
      setLoading(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const response = await fetch("/api/admin/galleries", {
          cache: "no-store",
        });
        if (!active) return;
        if (response.status === 401) {
          router.replace("/admin/login");
          router.refresh();
          return;
        }
        if (!response.ok) {
          const message = await errorMessage(
            response,
            "Não foi possível carregar as galerias.",
          );
          if (active) {
            setError(message);
            setLoading(false);
          }
          return;
        }
        const payload = (await response.json()) as {
          items: AdminGallerySummary[];
        };
        if (active) {
          setGalleries(payload.items);
          setSelectedId(payload.items[0]?.id ?? null);
          setLoading(false);
        }
      } catch {
        if (active) {
          setError("Falha de conexão ao carregar as galerias.");
          setLoading(false);
        }
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    const previews = previewUrlsRef.current;
    return () => {
      for (const url of previews) URL.revokeObjectURL(url);
    };
  }, []);

  const selected = galleries.find((gallery) => gallery.id === selectedId) ?? null;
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
        const response = await fetch(
          `/api/admin/galleries/${encodeURIComponent(mediaGalleryId!)}/media`,
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (response.status === 401) return handleUnauthorized();
        if (!response.ok) {
          throw new Error(
            await errorMessage(response, "Falha ao carregar mídias."),
          );
        }
        const result: ListAdminGalleryMediaOutput = await response.json();
        if (!controller.signal.aborted) setMedia(result);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Falha ao carregar mídias.",
          );
        }
      }
    }
    void readMedia();
    return () => controller.abort();
  }, [mediaGalleryId, revision, handleUnauthorized]);

  function resetQueue() {
    for (const url of previewUrlsRef.current.splice(0)) URL.revokeObjectURL(url);
    setQueue([]);
    setLocalSelection([]);
    setMediaSelection([]);
    setCover(null);
    setError(null);
    setNotice(null);
  }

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

  async function requestGallery(url: string, method: string, body?: unknown) {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.headers = { "Content-Type": "application/json" };
      init.body = JSON.stringify(body);
    }
    const response = await fetch(url, init);
    if (response.status === 401) handleUnauthorized();
    if (!response.ok) {
      throw new Error(
        await errorMessage(response, "Falha ao salvar as alterações."),
      );
    }
    return response;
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
      const response = targetEditingId
        ? await requestGallery(
            `/api/admin/galleries/${encodeURIComponent(targetEditingId)}`,
            "PATCH",
            {
              ...payload,
              ...(localCover ? {} : { coverPhotoId: cover }),
            },
          )
        : await requestGallery("/api/admin/galleries", "POST", payload);
      const saved: CreateGalleryOutput | UpdateGalleryOutput =
        await response.json();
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
    const payload = validated.payload;
    const watermarkText = validated.watermarkText;
    if (!payload) {
      setError("Dados do álbum inválidos.");
      return;
    }
    if (
      form.type === GalleryType.PUBLIC_EVENT &&
      queue.some((item) => VIDEO_TYPES.includes(item.file.type))
    ) {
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
      action: () =>
        performSaveGallery(payload, watermarkText, targetEditingId),
    });
  }

  async function performDeleteGallery(target: AdminGallerySummary) {
    setDeletingGallery(true);
    setError(null);
    setNotice(null);
    try {
      await requestGallery(
        `/api/admin/galleries/${encodeURIComponent(target.id)}`,
        "DELETE",
      );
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
      setNotice(`Álbum "${target.title}" excluído.`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível excluir o álbum.",
      );
    } finally {
      setDeletingGallery(false);
    }
  }

  function confirmDeleteGallery(target: AdminGallerySummary) {
    confirmation.ask({
      title: "Excluir álbum?",
      description: `Tem certeza que deseja excluir o álbum "${target.title}"? Esta ação não pode ser desfeita.`,
      tone: "danger",
      action: () => performDeleteGallery(target),
    });
  }

  async function performDeleteMedia(targetGalleryId: string, ids: string[]) {
    setSavingGallery(true);
    setError(null);
    try {
      await requestGallery(
        `/api/admin/galleries/${encodeURIComponent(targetGalleryId)}/media`,
        "DELETE",
        { photoIds: ids },
      );
      if (cover && ids.includes(cover)) setCover(null);
      setMediaSelection([]);
      setRevision((value) => value + 1);
      await loadGalleries();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Falha ao remover mídias.",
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

  function addFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    const rejected: string[] = [];
    const added: QueueItem[] = [];

    incoming.forEach((file, index) => {
      if (
        !PHOTO_TYPES.includes(file.type) &&
        !(form.type === GalleryType.PRIVATE && VIDEO_TYPES.includes(file.type))
      ) {
        rejected.push(`${file.name} (formato não suportado)`);
        return;
      }
      if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
        rejected.push(`${file.name} (acima de 50 MB)`);
        return;
      }
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.push(previewUrl);
      added.push({
        id: makeQueueId(file, index),
        file,
        previewUrl,
        status: "pending",
      });
    });

    if (added.length > 0) {
      setQueue((current) => [...current, ...added]);
      setActiveTab("queue");
      setNotice(null);
    }
    if (rejected.length > 0) {
      setError(`Arquivos ignorados: ${rejected.join(", ")}.`);
    } else {
      setError(null);
    }
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    if (event.dataTransfer.files.length > 0) {
      addFiles(event.dataTransfer.files);
    }
  }

  function removeLocal(ids: string[]) {
    const removed = new Set(ids);
    for (const item of queue.filter((item) => removed.has(item.id))) {
      URL.revokeObjectURL(item.previewUrl);
      const index = previewUrlsRef.current.indexOf(item.previewUrl);
      if (index >= 0) previewUrlsRef.current.splice(index, 1);
    }
    setQueue((current) => current.filter((item) => !removed.has(item.id)));
    setLocalSelection((current) => current.filter((id) => !removed.has(id)));
    if (cover && removed.has(cover)) setCover(null);
  }

  function confirmRemoveLocal(ids: string[]) {
    if (ids.length === 0) return;
    confirmation.ask({
      title: "Remover mídias da fila?",
      description: `Tem certeza que deseja remover ${ids.length} mídia(s) da fila de envio?`,
      tone: "danger",
      action: () => removeLocal(ids),
    });
  }

  function updateQueueItems(
    ids: string[],
    updater: (item: QueueItem) => QueueItem,
  ) {
    const idSet = new Set(ids);
    setQueue((current) =>
      current.map((item) => (idSet.has(item.id) ? updater(item) : item)),
    );
  }

  function retryQueueItem(id: string) {
    setQueue((current) =>
      current.map((item) =>
        item.id === id && item.status === "error"
          ? { ...item, status: "pending", message: undefined }
          : item,
      ),
    );
  }

  async function performChangeSelectedGalleryStatus(
    targetId: string,
    status: GalleryStatus,
  ) {
    setError(null);
    setNotice(null);
    setUpdatingStatus(true);
    try {
      const response = await fetch(
        `/api/admin/galleries/${encodeURIComponent(targetId)}/status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(
            response,
            "Não foi possível atualizar o status da galeria.",
          ),
        );
        return;
      }
      const updated = (await response.json()) as UpdateGalleryStatusOutput;
      setGalleries((current) =>
        current.map((gallery) =>
          gallery.id === updated.id
            ? { ...gallery, status: updated.status }
            : gallery,
        ),
      );
      setNotice(
        updated.status === GalleryStatus.DELIVERED
          ? "Galeria entregue ao cliente."
          : "Status da galeria atualizado.",
      );
      void loadGalleries();
    } catch {
      setError("Falha de conexão ao atualizar o status da galeria.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  function changeSelectedGalleryStatus(status: GalleryStatus) {
    if (!selectedId) return;
    const targetId = selectedId;
    const statusLabel =
      status === GalleryStatus.READY
        ? "publicar o álbum"
        : "entregar o álbum ao cliente";
    confirmation.ask({
      title: "Atualizar status do álbum?",
      description: `Tem certeza que deseja ${statusLabel}?`,
      tone: "primary",
      action: () => performChangeSelectedGalleryStatus(targetId, status),
    });
  }

  async function uploadPending(
    targetGalleryId: string,
    watermarkText?: string,
  ) {
    const pending = queue.filter((item) => item.status === "pending");
    if (pending.length === 0) return;

    setUploading(true);
    setError(null);
    setNotice(null);
    let uploadedTotal = 0;
    let derivativeTotal = 0;
    const completed: string[] = [];
    let savedCover: string | undefined;

    try {
      for (
        let offset = 0;
        offset < pending.length;
        offset += MAX_TICKET_FILES
      ) {
        const batch = pending.slice(offset, offset + MAX_TICKET_FILES);
        const batchIds = batch.map((item) => item.id);
        updateQueueItems(batchIds, (item) => ({ ...item, status: "uploading" }));

        const tickets = new Map<string, NonNullable<QueueItem["ticket"]>>();
        const needTickets = batch.filter((item) => !item.ticket);
        const dimensions = await mapWithConcurrency(
          needTickets,
          DIMENSION_CONCURRENCY,
          async (item) => {
            try {
              return { item, ...(await getMediaDimensions(item.file)) };
            } catch {
              updateQueueItems([item.id], (current) => ({
                ...current,
                status: "error",
                message: "Não foi possível ler as dimensões da mídia.",
              }));
              return null;
            }
          },
        );
        const metadata = dimensions.filter((entry) => entry !== null);
        if (metadata.length) {
          try {
            const response = await requestGallery(
              "/api/admin/uploads",
              "POST",
              {
                galleryId: targetGalleryId,
                files: metadata.map(({ item, width, height }) => ({
                  fileName: item.file.name,
                  contentType: item.file.type,
                  sizeBytes: item.file.size,
                  mediaType: VIDEO_TYPES.includes(item.file.type)
                    ? "VIDEO"
                    : "PHOTO",
                  width,
                  height,
                })),
              },
            );
            const result: RequestPhotoUploadBatchOutput =
              await response.json();
            metadata.forEach(({ item }, index) => {
              const ticket = result.uploads[index];
              if (ticket) tickets.set(item.id, ticket);
            });
          } catch (cause) {
            setError(
              cause instanceof Error
                ? cause.message
                : "Falha ao solicitar uploads.",
            );
          }
        }

        const uploaded: Array<{ itemId: string; photoId: string }> = [];
        for (const item of batch) {
          const ticket = item.ticket ?? tickets.get(item.id);
          if (!ticket) {
            if (metadata.some((entry) => entry.item.id === item.id)) {
              updateQueueItems([item.id], (current) => ({
                ...current,
                status: "error",
                message: "Ticket de upload indisponível.",
              }));
            }
            continue;
          }
          try {
            if (!item.transferred) {
              const put = await fetch(ticket.uploadUrl, {
                method: "PUT",
                headers: { "Content-Type": item.file.type },
                body: item.file,
              });
              if (!put.ok) throw new Error("Falha ao enviar o arquivo.");
            }
            uploaded.push({ itemId: item.id, photoId: ticket.photoId });
            updateQueueItems([item.id], (current) => ({
              ...current,
              status: "processing",
              ticket,
              transferred: true,
              message: undefined,
            }));
          } catch {
            updateQueueItems([item.id], (current) => ({
              ...current,
              status: "error",
              ticket,
              message: "Falha ao enviar o arquivo.",
            }));
          }
        }

        uploadedTotal += uploaded.length;
        if (uploaded.length === 0) continue;

        const uploadedIds = uploaded.map((entry) => entry.itemId);
        updateQueueItems(uploadedIds, (item) => ({
          ...item,
          status: "processing",
        }));

        try {
          const response = await fetch("/api/admin/derivatives", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              galleryId: targetGalleryId,
              photoIds: uploaded.map((entry) => entry.photoId),
              ...(watermarkText ? { watermarkText } : {}),
            }),
          });
          if (response.status === 401) {
            handleUnauthorized();
            return;
          }
          if (!response.ok) {
            const message = await errorMessage(
              response,
              "Falha ao gerar prévias das fotos.",
            );
            updateQueueItems(uploadedIds, (item) => ({
              ...item,
              status: "error",
              message,
            }));
            setError(message);
            continue;
          }
          const result = (await response.json()) as ProcessPhotoDerivativesOutput;
          const failedByPhoto = new Map(
            result.failed.map((failure) => [failure.photoId, failure.reason]),
          );
          const itemByPhoto = new Map(
            uploaded.map((entry) => [entry.photoId, entry.itemId]),
          );
          for (const [photoId, itemId] of itemByPhoto) {
            const reason = failedByPhoto.get(photoId);
            if (!reason) {
              completed.push(itemId);
              if (cover === itemId) savedCover = photoId;
            }
            updateQueueItems([itemId], (item) => ({
              ...item,
              status: reason ? "error" : "done",
              message: reason ?? undefined,
            }));
          }
          derivativeTotal += result.processed;
        } catch {
          updateQueueItems(uploadedIds, (item) => ({
            ...item,
            status: "error",
            message: "Fotos enviadas, mas a prévia não foi processada.",
          }));
        }
      }

      removeLocal(completed);
      if (savedCover) {
        setCover(savedCover);
        await requestGallery(
          `/api/admin/galleries/${encodeURIComponent(targetGalleryId)}`,
          "PATCH",
          { coverPhotoId: savedCover },
        );
      }
      if (uploadedTotal > 0) {
        setNotice(
          `${uploadedTotal} mídia(s) enviada(s). ${derivativeTotal} prévia(s) gerada(s).`,
        );
        await loadGalleries();
      }
    } finally {
      setRevision((value) => value + 1);
      setUploading(false);
    }
  }

  const pendingCount = queue.filter((item) => item.status === "pending").length;
  const doneCount = queue.filter((item) => item.status === "done").length;
  const canPreview =
    selected !== null &&
    (selected.status === GalleryStatus.READY ||
      selected.status === GalleryStatus.DELIVERED);
  const queueAllSelected =
    queue.length > 0 && localSelection.length === queue.length;

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 px-5 py-3 backdrop-blur md:px-8">
        <div className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
              Galeria ativa
            </p>
            <p className="truncate font-title text-title-md text-on-surface">
              {selected?.title ??
                (mode === "creating"
                  ? "Nova galeria"
                  : "Selecione um álbum")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canPreview && selected ? (
              <ButtonLink
                variant="secondary"
                size="sm"
                href={clientPreviewHref(selected)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-11"
              >
                Pré-visualizar
              </ButtonLink>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                className="min-h-11"
                disabled
                title="Disponível após publicar o álbum"
              >
                Pré-visualizar
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11"
              disabled={busy || mode === "creating"}
              onClick={startCreating}
            >
              {mode === "editing" ? "Voltar para criação" : "+ Nova galeria"}
            </Button>
            <Button
              type="submit"
              form="gallery-config-form"
              size="sm"
              className="min-h-11"
              loading={savingGallery}
              disabled={busy || mode === "idle"}
            >
              {mode === "editing" ? "Publicar alterações" : "Salvar"}
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1320px] p-5 md:p-8">
        {error ? (
          <div className="mb-4">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : null}
        {notice ? (
          <div className="mb-4">
            <Alert tone="info">{notice}</Alert>
          </div>
        ) : null}

        <Card className="mb-4 flex flex-col gap-gutter-md p-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-md text-on-surface">
                Álbuns cadastrados
              </h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                Selecione um card para ver o resumo. A edição só é liberada ao
                clicar em Editar.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={loading}
              onClick={() => void loadGalleries()}
            >
              Atualizar
            </Button>
          </div>

          {loading && galleries.length === 0 ? (
            <div className="flex items-center gap-3 font-body text-body-md text-on-surface-muted">
              <Spinner />
              Carregando galerias...
            </div>
          ) : galleries.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-muted">
              Nenhuma galeria cadastrada. Crie o primeiro álbum no painel de
              configuração ao lado.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
              {galleries.map((gallery) => {
                const active =
                  gallery.id === selectedId || gallery.id === editingId;
                const published =
                  gallery.status === GalleryStatus.READY ||
                  gallery.status === GalleryStatus.DELIVERED;
                return (
                  <button
                    key={gallery.id}
                    type="button"
                    onClick={() => selectGallery(gallery)}
                    disabled={busy}
                    aria-pressed={active}
                    className={cn(
                      "flex min-h-11 w-full items-center justify-between gap-3 rounded-sm border p-3 text-left transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-70",
                      active
                        ? "border-primary bg-soft-highlight"
                        : "border-border bg-surface hover:border-primary hover:bg-soft-highlight/60",
                    )}
                  >
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="truncate font-title text-title-md text-on-surface">
                        {gallery.title}
                      </span>
                      <span className="truncate font-body text-body-sm text-on-surface-muted tabular-nums">
                        {gallery.photoCount} foto(s) · {gallery.videoCount}{" "}
                        vídeo(s)
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      <Badge tone="muted">
                        {TYPE_LABELS[gallery.type] ?? gallery.type}
                      </Badge>
                      <Badge tone={published ? "primary" : (STATUS_TONE[gallery.status] ?? "soft")}>
                        {published
                          ? "Publicado"
                          : gallery.status === GalleryStatus.DRAFT
                            ? "Rascunho"
                            : (STATUS_LABELS[gallery.status] ?? gallery.status)}
                      </Badge>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        <div className="grid grid-cols-1 items-start gap-gutter-xl lg:grid-cols-12">
          <section className="flex flex-col gap-gutter-md lg:col-span-8">
            <Card className="flex flex-col gap-gutter-sm p-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-headline text-headline-md text-on-surface">
                    Enviar mídias em lote
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    {form.type === GalleryType.PRIVATE
                      ? "JPG, PNG, WEBP, MP4, MOV e WEBM"
                      : "JPG, PNG e WEBP"}{" "}
                    · até 50 MB por arquivo
                  </p>
                </div>
                <label
                  htmlFor="gallery-batch-files"
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (!busy) setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-sm border px-4 py-2 font-label text-label-md transition-colors duration-state-change",
                    dragging
                      ? "border-primary bg-soft-highlight text-primary"
                      : "border-primary bg-primary text-on-primary hover:bg-primary-hover",
                    busy && "cursor-not-allowed opacity-70",
                  )}
                >
                  Selecionar arquivos
                </label>
              </div>
              <input
                id="gallery-batch-files"
                type="file"
                multiple
                accept={[
                  ...PHOTO_TYPES,
                  ...(form.type === GalleryType.PRIVATE ? VIDEO_TYPES : []),
                ].join(",")}
                className="hidden"
                disabled={busy}
                onChange={(event) => {
                  if (event.target.files && event.target.files.length > 0) {
                    addFiles(event.target.files);
                  }
                  event.target.value = "";
                }}
              />
            </Card>

            <Card className="flex flex-col gap-gutter-md p-gutter-lg">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-gutter-sm">
                <div
                  className="flex flex-wrap gap-2"
                  role="tablist"
                  aria-label="Mídias do álbum e fila de envio"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "media"}
                    onClick={() => setActiveTab("media")}
                    className={cn(
                      "min-h-11 rounded-sm border px-3 py-2 font-label text-label-md transition-colors",
                      activeTab === "media"
                        ? "border-primary bg-soft-highlight text-primary"
                        : "border-border bg-surface text-on-surface-muted hover:border-primary",
                    )}
                  >
                    Mídias do álbum ({mediaCount})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "queue"}
                    onClick={() => setActiveTab("queue")}
                    className={cn(
                      "min-h-11 rounded-sm border px-3 py-2 font-label text-label-md transition-colors",
                      activeTab === "queue"
                        ? "border-primary bg-soft-highlight text-primary"
                        : "border-border bg-surface text-on-surface-muted hover:border-primary",
                    )}
                  >
                    Fila de envio ({queue.length})
                  </button>
                </div>
              </div>

              {activeTab === "media" ? (
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={
                          busy ||
                          !selectedId ||
                          items.length === 0 ||
                          items.every((item) => !isMediaSelectable(item, []))
                        }
                        onClick={() =>
                          setMediaSelection((current) =>
                            selectAllMedia(items, current),
                          )
                        }
                      >
                        Marcar todas
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy || mediaSelection.length === 0}
                        onClick={() => setMediaSelection([])}
                      >
                        Desmarcar todas
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy || mediaSelection.length < 2}
                        onClick={() => deleteMedia()}
                      >
                        Remover selecionadas ({mediaSelection.length})
                      </Button>
                    </div>
                  </div>

                  {!selectedId ? (
                    <p className="font-body text-body-md text-on-surface-muted">
                      Selecione um álbum para ver as mídias.
                    </p>
                  ) : media?.galleryId === mediaGalleryId ? (
                    <PaginationControls
                      page={paginatedMedia.page}
                      totalPages={paginatedMedia.totalPages}
                      totalItems={paginatedMedia.totalItems}
                      pageSize={mediaPageSize}
                      onPageChange={setMediaPage}
                      onPageSizeChange={changeMediaPageSize}
                      itemLabel="mídia(s)"
                      disabled={busy}
                    />
                  ) : (
                    <p className="font-body text-body-md text-on-surface-muted">
                      Carregando mídias…
                    </p>
                  )}

                  {!selectedId ? null : media?.galleryId !== mediaGalleryId ? null : items.length === 0 ? (
                    <p className="font-body text-body-md text-on-surface-muted">
                      Álbum sem mídias.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-gutter-md sm:grid-cols-3">
                      {paginatedMedia.items.map((item) => (
                        <div
                          key={item.photoId}
                          className="flex flex-col gap-2 rounded-sm border border-border p-2"
                        >
                          {item.previewUrl &&
                            (item.mediaType === "VIDEO" ? (
                              <video
                                controls
                                preload="metadata"
                                src={item.previewUrl}
                                className="aspect-[4/3] w-full"
                              />
                            ) : (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.previewUrl}
                                alt={item.fileName}
                                className="aspect-[4/3] w-full object-cover"
                              />
                            ))}
                          <span className="break-words font-body text-body-sm">
                            {item.fileName}
                          </span>
                          {item.isCover || cover === item.photoId ? (
                            <Badge tone="primary">Capa</Badge>
                          ) : null}
                          <label className="flex min-h-11 items-center gap-2">
                            <input
                              type="checkbox"
                              checked={mediaSelection.includes(item.photoId)}
                              disabled={
                                busy ||
                                !isMediaSelectable(item, mediaSelection)
                              }
                              onChange={(event) =>
                                setMediaSelection((current) =>
                                  toggleQueueSelection(
                                    current,
                                    item.photoId,
                                    event.target.checked,
                                  ),
                                )
                              }
                            />
                            Selecionar
                          </label>
                          {item.mediaType === "PHOTO" && (
                            <label className="flex min-h-11 items-center gap-2">
                              <input
                                type="radio"
                                name="album-cover"
                                disabled={busy}
                                checked={cover === item.photoId}
                                onChange={() => setCover(item.photoId)}
                              />{" "}
                              Usar como capa
                            </label>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-gutter-md">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy || queue.length === 0}
                        onClick={() =>
                          setLocalSelection(
                            queueAllSelected
                              ? []
                              : queue.map((item) => item.id),
                          )
                        }
                      >
                        Marcar todas
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy || localSelection.length === 0}
                        onClick={() => setLocalSelection([])}
                      >
                        Desmarcar todas
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy || localSelection.length === 0}
                        onClick={() => confirmRemoveLocal(localSelection)}
                      >
                        Remover selecionadas ({localSelection.length})
                      </Button>
                    </div>
                    <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                      {doneCount} concluído(s) · {pendingCount} aguardando envio
                      · {MAX_TICKET_FILES} arquivos por lote
                    </span>
                  </div>

                  {queue.length === 0 ? (
                    <p className="font-body text-body-md text-on-surface-muted">
                      Nenhum arquivo selecionado ainda.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-gutter-md sm:grid-cols-3">
                      {queue.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-col overflow-hidden rounded-sm border border-border bg-background"
                        >
                          {VIDEO_TYPES.includes(item.file.type) ? (
                            <video
                              controls
                              preload="metadata"
                              src={item.previewUrl}
                              className="aspect-[4/3] w-full"
                            />
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.previewUrl}
                              alt={item.file.name}
                              className="aspect-[4/3] w-full object-cover"
                            />
                          )}
                          {cover === item.id ? (
                            <div className="px-2 pt-2">
                              <Badge tone="primary">Capa</Badge>
                            </div>
                          ) : null}
                          <label className="flex min-h-11 items-center gap-2 px-2">
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={localSelection.includes(item.id)}
                              onChange={(event) =>
                                setLocalSelection((current) =>
                                  toggleQueueSelection(
                                    current,
                                    item.id,
                                    event.target.checked,
                                  ),
                                )
                              }
                            />
                            Selecionar {item.file.name}
                          </label>
                          {PHOTO_TYPES.includes(item.file.type) && (
                            <label className="flex min-h-11 items-center gap-2 px-2">
                              <input
                                type="radio"
                                name="album-cover"
                                disabled={busy}
                                checked={cover === item.id}
                                onChange={() => setCover(item.id)}
                              />{" "}
                              Usar como capa
                            </label>
                          )}
                          <div className="flex flex-col gap-1.5 px-2.5 py-2 font-body text-body-sm">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-on-surface">
                                {item.file.name}
                              </span>
                              <Badge tone={UPLOAD_TONE[item.status]}>
                                {UPLOAD_LABELS[item.status]}
                              </Badge>
                            </div>
                            <span className="text-on-surface-muted tabular-nums">
                              {formatBytes(item.file.size)}
                            </span>
                            {item.message ? (
                              <span className="line-clamp-2 text-error">
                                {item.message}
                              </span>
                            ) : null}
                            {item.status === "error" ? (
                              <button
                                type="button"
                                onClick={() => retryQueueItem(item.id)}
                                disabled={busy}
                                className="min-h-11 self-start font-label text-label-sm text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Recolocar na fila
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => confirmRemoveLocal([item.id])}
                              disabled={busy}
                              className="min-h-11 self-start font-label text-label-sm text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Remover
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Card>
          </section>

          <aside className="lg:sticky lg:top-24 lg:col-span-4">
            <Card className="flex flex-col gap-gutter-lg p-gutter-lg">
              <header className="border-b border-border pb-gutter-md">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Configuração do álbum
                </h2>
                <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                  {mode === "editing"
                    ? "Ajuste regras de seleção, upsell, PIN e marca d'água."
                    : mode === "creating"
                      ? "Crie o álbum para enviar os arquivos selecionados."
                      : selected
                        ? "Resumo do álbum selecionado. Clique em Editar para alterar."
                        : "Selecione um álbum ou crie uma nova galeria."}
                </p>
              </header>

              {mode === "idle" ? (
                selected ? (
                  <div className="flex flex-col gap-3 rounded-sm border border-border bg-surface-subtle p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
                          Galeria selecionada
                        </span>
                        <h3 className="font-title text-title-lg text-on-surface">
                          {selected.title}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone="muted">
                          {TYPE_LABELS[selected.type] ?? selected.type}
                        </Badge>
                        <Badge tone={STATUS_TONE[selected.status] ?? "soft"}>
                          {selected.status === GalleryStatus.DRAFT
                            ? "Rascunho"
                            : selected.status === GalleryStatus.READY ||
                                selected.status === GalleryStatus.DELIVERED
                              ? "Publicado"
                              : (STATUS_LABELS[selected.status] ??
                                selected.status)}
                        </Badge>
                      </div>
                    </div>
                    <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                      {selected.photoCount} foto(s) · {selected.videoCount}{" "}
                      vídeo(s) ·{" "}
                      {selected.type === GalleryType.PUBLIC_EVENT
                        ? `${formatPrice(selected.photoPriceCents)} por foto`
                        : `${selected.includedPhotos} inclusa(s) · extra ${formatPrice(selected.photoPriceCents)}`}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => edit(selected)}
                      >
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => confirmDeleteGallery(selected)}
                      >
                        Excluir álbum
                      </Button>
                    </div>
                    {(selected.status === GalleryStatus.DRAFT ||
                      selected.status === GalleryStatus.PROCESSING) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={updatingStatus}
                        disabled={busy}
                        onClick={() =>
                          changeSelectedGalleryStatus(GalleryStatus.READY)
                        }
                      >
                        Publicar galeria
                      </Button>
                    )}
                    {selected.status === GalleryStatus.READY ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={updatingStatus}
                        disabled={busy}
                        onClick={() =>
                          changeSelectedGalleryStatus(GalleryStatus.DELIVERED)
                        }
                      >
                        Entregar ao cliente
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <p className="rounded-sm border border-border bg-surface-subtle p-3 font-body text-body-sm text-on-surface-muted">
                    Nenhuma galeria selecionada.
                  </p>
                )
              ) : (
                <form
                  id="gallery-config-form"
                  className="flex flex-col gap-gutter-md"
                  onSubmit={saveGallery}
                >
                  <h3 className="font-title text-title-md">
                    {mode === "editing" ? "Editar álbum" : "Nova galeria"}
                  </h3>
                  <fieldset
                    disabled={busy}
                    className="flex flex-col gap-gutter-md"
                  >
                    <GalleryFormFields
                      values={form}
                      onChange={setForm}
                      pinRequired={!editingId || !selected?.isPrivate}
                    />
                  </fieldset>
                  <Button
                    type="submit"
                    fullWidth
                    loading={savingGallery}
                    disabled={busy}
                  >
                    Salvar configurações
                  </Button>
                  {mode === "editing" && selected ? (
                    <div className="flex flex-col gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => confirmDeleteGallery(selected)}
                      >
                        Excluir álbum
                      </Button>
                      {(selected.status === GalleryStatus.DRAFT ||
                        selected.status === GalleryStatus.PROCESSING) && (
                        <Button
                          type="button"
                          variant="secondary"
                          loading={updatingStatus}
                          disabled={busy}
                          onClick={() =>
                            changeSelectedGalleryStatus(GalleryStatus.READY)
                          }
                        >
                          Publicar galeria
                        </Button>
                      )}
                      {selected.status === GalleryStatus.READY ? (
                        <Button
                          type="button"
                          variant="secondary"
                          loading={updatingStatus}
                          disabled={busy}
                          onClick={() =>
                            changeSelectedGalleryStatus(
                              GalleryStatus.DELIVERED,
                            )
                          }
                        >
                          Entregar ao cliente
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </form>
              )}
            </Card>
          </aside>
        </div>
      </div>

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
