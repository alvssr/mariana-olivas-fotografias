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
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import {
  formatCentsForInput,
  isValidGalleryPin,
  removeQueueEntries,
  sanitizePinInput,
  toggleQueueSelection,
  type GalleryFormState,
} from "./gallery-manager-helpers";

type UploadStatus = "pending" | "uploading" | "processing" | "done" | "error";

interface QueueItem {
  id: string;
  file: File;
  previewUrl: string;
  status: UploadStatus;
  message?: string;
}

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const MAX_TICKET_FILES = 5;
const DIMENSION_CONCURRENCY = 3;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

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

function parsePriceToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

async function getImageDimensions(
  file: File,
): Promise<{ width: number; height: number }> {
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

function validateGalleryForm(
  values: GalleryFormState,
  options: { privatePinRequired: boolean },
): {
  error: string;
} | {
  cents: number;
  includedPhotos?: number;
  pin?: string;
} {
  const isPublicAlbum = values.type === GalleryType.PUBLIC_EVENT;
  const cents = parsePriceToCents(values.extraPrice);
  if (cents === null) {
    return {
      error: isPublicAlbum
        ? "Informe um valor unitário válido para a foto."
        : "Informe um valor válido para a foto extra.",
    };
  }

  let includedPhotos: number | undefined;
  if (!isPublicAlbum) {
    const rawIncludedPhotos = values.includedPhotos.trim();
    const parsedIncludedPhotos = Number(rawIncludedPhotos);
    if (
      rawIncludedPhotos.length === 0 ||
      !Number.isInteger(parsedIncludedPhotos) ||
      parsedIncludedPhotos < 0
    ) {
      return {
        error: "Informe a quantidade de fotos inclusas (inteiro >= 0).",
      };
    }
    includedPhotos = parsedIncludedPhotos;
  }

  const pin = values.pin.trim();
  if (!isPublicAlbum && (options.privatePinRequired || pin.length > 0)) {
    if (!isValidGalleryPin(pin)) {
      return { error: "PIN deve conter de 4 a 6 dígitos numéricos." };
    }
  }

  return {
    cents,
    includedPhotos,
    pin: !isPublicAlbum && pin.length > 0 ? pin : undefined,
  };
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
        label="Título da galeria"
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
          Tipo de galeria
        </span>
        <select
          value={values.type}
          onChange={(event) =>
            onChange({
              ...values,
              type: event.target.value as GalleryType,
            })
          }
          className="w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value={GalleryType.PRIVATE}>
            Privada (acesso por PIN)
          </option>
          <option value={GalleryType.PUBLIC_EVENT}>
            Evento público (loja)
          </option>
        </select>
      </label>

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

      <Input
        label={
          values.type === GalleryType.PUBLIC_EVENT
            ? "Valor unitário da foto (R$)"
            : "Valor da foto extra (R$)"
        }
        name="extra-price"
        value={values.extraPrice}
        onChange={(event) =>
          onChange({ ...values, extraPrice: event.target.value })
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
          inputMode="numeric"
          pattern="\d{4,6}"
          maxLength={6}
          autoComplete="off"
          placeholder="4 a 6 dígitos"
          hint={
            pinRequired
              ? "Apenas dígitos numéricos. Armazenado apenas como hash criptográfico."
              : "Deixe em branco para manter o PIN atual. Apenas dígitos numéricos."
          }
          required={pinRequired}
        />
      ) : null}
    </>
  );
}

export function GalleryManager() {
  const router = useRouter();
  const [galleries, setGalleries] = useState<AdminGallerySummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedQueueIds, setSelectedQueueIds] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<GalleryFormState>({
    title: "",
    type: GalleryType.PRIVATE,
    includedPhotos: "20",
    extraPrice: "30,00",
    pin: "",
  });
  const [editForm, setEditForm] = useState<GalleryFormState>({
    title: "",
    type: GalleryType.PRIVATE,
    includedPhotos: "20",
    extraPrice: "30,00",
    pin: "",
  });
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
          await errorMessage(
            response,
            "Não foi possível carregar as galerias.",
          ),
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
          setSelectedId((current) => {
            if (current && payload.items.some((item) => item.id === current)) {
              return current;
            }
            return payload.items[0]?.id ?? null;
          });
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
  const editingGallery =
    galleries.find((gallery) => gallery.id === editingId) ?? null;

  function clearQueue() {
    for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
    previewUrlsRef.current = [];
    setQueue([]);
    setSelectedQueueIds([]);
  }

  function startEditing() {
    if (!selected) return;
    setError(null);
    setNotice(null);
    setEditingId(selected.id);
    setEditForm({
      title: selected.title,
      type: selected.type,
      includedPhotos: String(selected.includedPhotos),
      extraPrice: formatCentsForInput(selected.extraPhotoUnitPriceCents),
      pin: "",
    });
  }

  function cancelEditing() {
    setEditingId(null);
  }

  function selectGallery(id: string) {
    setSelectedId(id);
    if (editingId && editingId !== id) setEditingId(null);
  }

  async function handleCreateGallery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const isPublicAlbum = form.type === GalleryType.PUBLIC_EVENT;
    const validated = validateGalleryForm(form, { privatePinRequired: true });
    if ("error" in validated) {
      setError(validated.error);
      return;
    }

    setCreating(true);
    try {
      const response = await fetch("/api/admin/galleries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          type: form.type,
          ...(isPublicAlbum ? {} : { includedPhotos: validated.includedPhotos }),
          extraPhotoUnitPriceCents: validated.cents,
          pin: validated.pin,
        }),
      });
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(response, "Não foi possível criar a galeria."),
        );
        return;
      }
      const created = (await response.json()) as CreateGalleryOutput;
      const summary: AdminGallerySummary = { ...created, photoCount: 0 };
      setGalleries((current) => [summary, ...current]);
      setSelectedId(created.id);
      setForm({
        title: "",
        type: GalleryType.PRIVATE,
        includedPhotos: "20",
        extraPrice: "30,00",
        pin: "",
      });
      clearQueue();
      setNotice(`Galeria "${created.title}" criada como rascunho.`);
    } catch {
      setError("Falha de conexão ao criar a galeria.");
    } finally {
      setCreating(false);
    }
  }

  async function handleUpdateGallery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId) return;
    setError(null);
    setNotice(null);
    const isPublicAlbum = editForm.type === GalleryType.PUBLIC_EVENT;
    const pinRequiredForPrivate =
      !isPublicAlbum && !(editingGallery?.isPrivate ?? false);
    const validated = validateGalleryForm(editForm, {
      privatePinRequired: pinRequiredForPrivate,
    });
    if ("error" in validated) {
      setError(validated.error);
      return;
    }

    setSavingEdit(true);
    try {
      const response = await fetch(
        `/api/admin/galleries/${encodeURIComponent(editingId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: editForm.title.trim(),
            type: editForm.type,
            ...(isPublicAlbum
              ? {}
              : { includedPhotos: validated.includedPhotos }),
            extraPhotoUnitPriceCents: validated.cents,
            ...(validated.pin ? { pin: validated.pin } : {}),
          }),
        },
      );
      if (response.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!response.ok) {
        setError(
          await errorMessage(response, "Não foi possível atualizar a galeria."),
        );
        return;
      }
      const updated = (await response.json()) as UpdateGalleryOutput;
      setGalleries((current) =>
        current.map((gallery) =>
          gallery.id === updated.id ? { ...gallery, ...updated } : gallery,
        ),
      );
      setSelectedId(updated.id);
      setEditingId(null);
      clearQueue();
      setNotice(`Galeria "${updated.title}" atualizada.`);
    } catch {
      setError("Falha de conexão ao atualizar a galeria.");
    } finally {
      setSavingEdit(false);
    }
  }

  function addFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    const rejected: string[] = [];
    const added: QueueItem[] = [];

    incoming.forEach((file, index) => {
      if (!ALLOWED_TYPES.includes(file.type)) {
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
    if (!selectedId) {
      setError("Crie ou selecione uma galeria antes de enviar fotos.");
      return;
    }
    if (event.dataTransfer.files.length > 0) {
      addFiles(event.dataTransfer.files);
    }
  }

  function removeQueueItem(id: string) {
    setQueue((current) => {
      const target = current.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current = previewUrlsRef.current.filter(
          (url) => url !== target.previewUrl,
        );
      }
      return current.filter((item) => item.id !== id);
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

  async function changeSelectedGalleryStatus(status: GalleryStatus) {
    if (!selectedId) return;
    const targetId = selectedId;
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

  async function uploadPending() {
    if (!selectedId) {
      setError("Selecione uma galeria para receber as fotos.");
      return;
    }
    const targetGalleryId = selectedId;
    const pending = queue.filter((item) => item.status === "pending");
    if (pending.length === 0) return;

    setUploading(true);
    setError(null);
    setNotice(null);
    let uploadedTotal = 0;
    let derivativeTotal = 0;

    try {
      for (
        let offset = 0;
        offset < pending.length;
        offset += MAX_TICKET_FILES
      ) {
        const batch = pending.slice(offset, offset + MAX_TICKET_FILES);
        const batchIds = batch.map((item) => item.id);
        updateQueueItems(batchIds, (item) => ({ ...item, status: "uploading" }));

        const dimensionResults = await mapWithConcurrency(
          batch,
          DIMENSION_CONCURRENCY,
          async (
            item,
          ): Promise<
            | { item: QueueItem; width: number; height: number }
            | { item: QueueItem; error: string }
          > => {
            try {
              const dimensions = await getImageDimensions(item.file);
              return {
                item,
                width: dimensions.width,
                height: dimensions.height,
              };
            } catch {
              return { item, error: "Não foi possível ler a imagem." };
            }
          },
        );

        const metadata: Array<{
          item: QueueItem;
          width: number;
          height: number;
        }> = [];
        for (const result of dimensionResults) {
          if ("error" in result) {
            updateQueueItems([result.item.id], (item) => ({
              ...item,
              status: "error",
              message: result.error,
            }));
          } else {
            metadata.push(result);
          }
        }
        if (metadata.length === 0) continue;
        const metadataIds = metadata.map(({ item }) => item.id);

        let tickets: RequestPhotoUploadBatchOutput;
        try {
          const response = await fetch("/api/admin/uploads", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              galleryId: targetGalleryId,
              files: metadata.map(({ item, width, height }) => ({
                fileName: item.file.name,
                contentType: item.file.type,
                sizeBytes: item.file.size,
                width,
                height,
              })),
            }),
          });
          if (response.status === 401) {
            handleUnauthorized();
            return;
          }
          if (!response.ok) {
            const message = await errorMessage(
              response,
              "Não foi possível solicitar os uploads.",
            );
            updateQueueItems(metadataIds, (item) => ({
              ...item,
              status: "error",
              message,
            }));
            setError(message);
            continue;
          }
          tickets = (await response.json()) as RequestPhotoUploadBatchOutput;
        } catch {
          updateQueueItems(metadataIds, (item) => ({
            ...item,
            status: "error",
            message: "Falha de conexão ao solicitar upload.",
          }));
          continue;
        }

        const uploaded: Array<{ itemId: string; photoId: string }> = [];
        for (let index = 0; index < metadata.length; index += 1) {
          const { item } = metadata[index]!;
          const ticket = tickets.uploads[index];
          if (!ticket) {
            updateQueueItems([item.id], (current) => ({
              ...current,
              status: "error",
              message: "Ticket de upload ausente.",
            }));
            continue;
          }
          try {
            const put = await fetch(ticket.uploadUrl, {
              method: "PUT",
              headers: {
                "Content-Type": item.file.type || "application/octet-stream",
              },
              body: item.file,
            });
            if (!put.ok) {
              throw new Error(`HTTP ${put.status}`);
            }
            uploaded.push({ itemId: item.id, photoId: ticket.photoId });
            updateQueueItems([item.id], (current) => ({
              ...current,
              status: "processing",
              message: undefined,
            }));
          } catch {
            updateQueueItems([item.id], (current) => ({
              ...current,
              status: "error",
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

      if (uploadedTotal > 0) {
        setNotice(
          `${uploadedTotal} foto(s) enviada(s). ${derivativeTotal} prévia(s) gerada(s).`,
        );
        void loadGalleries();
      }
    } finally {
      setUploading(false);
    }
  }

  const pendingCount = queue.filter((item) => item.status === "pending").length;
  const doneCount = queue.filter((item) => item.status === "done").length;

  return (
    <div className="mx-auto w-full max-w-[1320px] p-5 md:p-8">
      <div className="grid grid-cols-1 items-start gap-gutter-xl lg:grid-cols-12">
        <section className="flex flex-col gap-gutter-xl lg:col-span-8">
          {error ? <Alert tone="error">{error}</Alert> : null}
          {notice ? <Alert tone="info">{notice}</Alert> : null}

          <Card className="flex flex-col gap-gutter-md p-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
              <div>
                <h2 className="font-title text-title-md text-on-surface">
                  Galerias cadastradas
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Selecione a galeria que receberá o lote de fotografias.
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
                Nenhuma galeria cadastrada. Crie a primeira no painel de
                configuração ao lado.
              </p>
            ) : (
              <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
                {galleries.map((gallery) => {
                  const active = gallery.id === selectedId;
                  return (
                    <button
                      key={gallery.id}
                      type="button"
                      onClick={() => setSelectedId(gallery.id)}
                      disabled={uploading}
                      aria-pressed={active}
                      className={cn(
                        "flex min-h-11 flex-col gap-1.5 rounded-sm border p-3 text-left transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-70",
                        active
                          ? "border-primary bg-soft-highlight"
                          : "border-border bg-surface hover:border-primary hover:bg-soft-highlight/60",
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-title text-title-md text-on-surface">
                          {gallery.title}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="muted">
                            {TYPE_LABELS[gallery.type] ?? gallery.type}
                          </Badge>
                          <Badge tone={STATUS_TONE[gallery.status] ?? "soft"}>
                            {STATUS_LABELS[gallery.status] ?? gallery.status}
                          </Badge>
                        </div>
                      </div>
                      <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                        {gallery.photoCount} foto(s) ·{" "}
                        {gallery.type === GalleryType.PUBLIC_EVENT
                          ? `${formatPrice(gallery.extraPhotoUnitPriceCents)} por foto`
                          : `${gallery.includedPhotos} inclusa(s) · extra ${formatPrice(gallery.extraPhotoUnitPriceCents)}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          <label
            htmlFor="gallery-batch-files"
            onDragOver={(event) => {
              event.preventDefault();
              if (selectedId) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-gutter-md rounded-sm border-2 border-dashed bg-surface p-gutter-xl text-center transition-colors duration-state-change",
              dragging
                ? "border-primary bg-soft-highlight"
                : "border-border hover:border-primary",
              !selectedId && "cursor-not-allowed opacity-70",
            )}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-soft-highlight text-primary">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-6 w-6"
              >
                <path d="M12 16V4" />
                <path d="m7 9 5-5 5 5" />
                <path d="M20 16v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3" />
              </svg>
            </div>
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                Arraste e solte as fotografias em alta resolução
              </h2>
              <p className="mt-1 font-body text-body-md text-on-surface-muted">
                Envio em lote (.JPG, .PNG ou .WEBP até 50 MB por arquivo) com
                geração automática de prévia e marca d&apos;água.
              </p>
              {!selectedId ? (
                <p className="mt-2 font-body text-body-sm text-error">
                  Crie ou selecione uma galeria antes de enviar fotos.
                </p>
              ) : null}
            </div>
            <span className="inline-flex items-center justify-center rounded-sm bg-primary px-6 py-2.5 font-label text-label-md text-on-primary transition-colors hover:bg-primary-hover">
              Selecionar Arquivos do Computador
            </span>
            <input
              id="gallery-batch-files"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              disabled={!selectedId || uploading}
              onChange={(event) => {
                if (event.target.files && event.target.files.length > 0) {
                  addFiles(event.target.files);
                }
                event.target.value = "";
              }}
            />
          </label>

          <Card className="flex flex-col gap-gutter-md p-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
              <div>
                <h3 className="font-title text-title-md text-on-surface">
                  Arquivos selecionados ({queue.length})
                </h3>
                <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
                  {doneCount} concluído(s) · {pendingCount} aguardando envio ·{" "}
                  {MAX_TICKET_FILES} arquivos por lote
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                loading={uploading}
                disabled={!selectedId || pendingCount === 0}
                onClick={() => void uploadPending()}
              >
                Enviar {pendingCount > 0 ? `${pendingCount} foto(s)` : "fotos"}
              </Button>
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
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="aspect-[4/3] w-full object-cover"
                    />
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
                          disabled={uploading}
                          className="min-h-11 self-start font-label text-label-sm text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Tentar novamente
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => removeQueueItem(item.id)}
                        disabled={uploading || item.status === "uploading"}
                        className="min-h-11 self-start font-label text-label-sm text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Remover
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </section>

        <aside className="lg:sticky lg:top-8 lg:col-span-4">
          <Card className="flex flex-col gap-gutter-lg p-gutter-lg">
            <header className="border-b border-border pb-gutter-md">
              <h2 className="font-headline text-headline-md text-on-surface">
                Configuração da Galeria
              </h2>
              <p className="mt-1 font-body text-body-sm text-on-surface-muted">
                Crie uma nova galeria com regras de seleção, upsell e proteção.
              </p>
            </header>

            {selected ? (
              <div className="flex flex-col gap-2 rounded-sm border border-border bg-surface-subtle p-3">
                <span className="font-label text-label-sm uppercase tracking-widest text-on-surface-muted">
                  Galeria selecionada
                </span>
                <span className="font-title text-title-lg text-on-surface">
                  {selected.title}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="muted">
                    {TYPE_LABELS[selected.type] ?? selected.type}
                  </Badge>
                  <Badge tone={STATUS_TONE[selected.status] ?? "soft"}>
                    {STATUS_LABELS[selected.status] ?? selected.status}
                  </Badge>
                </div>
                <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                  {selected.photoCount} foto(s) ·{" "}
                  {selected.type === GalleryType.PUBLIC_EVENT
                    ? `${formatPrice(selected.extraPhotoUnitPriceCents)} por foto`
                    : `${selected.includedPhotos} inclusa(s) · extra ${formatPrice(selected.extraPhotoUnitPriceCents)}`}
                </span>
                {selected.status === GalleryStatus.DRAFT ||
                selected.status === GalleryStatus.PROCESSING ? (
                  <Button
                    type="button"
                    size="sm"
                    loading={updatingStatus}
                    disabled={uploading}
                    onClick={() =>
                      void changeSelectedGalleryStatus(GalleryStatus.READY)
                    }
                  >
                    Publicar galeria
                  </Button>
                ) : null}
                {selected.status === GalleryStatus.READY ? (
                  <Button
                    type="button"
                    size="sm"
                    loading={updatingStatus}
                    disabled={uploading}
                    onClick={() =>
                      void changeSelectedGalleryStatus(GalleryStatus.DELIVERED)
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
            )}

            <form
              className="flex flex-col gap-gutter-md"
              onSubmit={handleCreateGallery}
              noValidate
            >
              <div className="border-b border-border pb-gutter-sm">
                <h3 className="font-title text-title-md text-on-surface">
                  Nova galeria
                </h3>
              </div>

              <Input
                label="Título da galeria"
                name="gallery-title"
                value={form.title}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                placeholder="Casamento Ana e João"
                required
              />

              <label className="flex flex-col gap-1.5">
                <span className="font-sans text-label-md text-on-surface">
                  Tipo de galeria
                </span>
                <select
                  value={form.type}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      type: event.target.value as GalleryType,
                    }))
                  }
                  className="w-full rounded-sm border border-border bg-surface px-3.5 py-2.5 font-sans text-body-md text-on-surface focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value={GalleryType.PRIVATE}>
                    Privada (acesso por PIN)
                  </option>
                  <option value={GalleryType.PUBLIC_EVENT}>
                    Evento público (loja)
                  </option>
                </select>
              </label>

              {form.type === GalleryType.PRIVATE ? (
                <Input
                  label="Fotos inclusas no pacote"
                  name="included-photos"
                  type="number"
                  min={0}
                  value={form.includedPhotos}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      includedPhotos: event.target.value,
                    }))
                  }
                  className="tabular-nums"
                  required
                />
              ) : null}

              <Input
                label={
                  form.type === GalleryType.PUBLIC_EVENT
                    ? "Valor unitário da foto (R$)"
                    : "Valor da foto extra (R$)"
                }
                name="extra-price"
                value={form.extraPrice}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    extraPrice: event.target.value,
                  }))
                }
                inputMode="decimal"
                placeholder="30,00"
                className="tabular-nums"
                hint={
                  form.type === GalleryType.PUBLIC_EVENT
                    ? "Álbum público não tem cota de pacote: cada foto é vendida por este valor unitário."
                    : undefined
                }
                required
              />

              {form.type === GalleryType.PRIVATE ? (
                <Input
                  label="PIN de acesso privado"
                  name="gallery-pin"
                  value={form.pin}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      pin: event.target.value.replace(/\D/g, "").slice(0, 6),
                    }))
                  }
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  placeholder="4 a 6 dígitos"
                  hint="Armazenado apenas como hash criptográfico."
                  required
                />
              ) : null}

              <Button type="submit" fullWidth loading={creating}>
                Criar Galeria
              </Button>
            </form>
          </Card>
        </aside>
      </div>
    </div>
  );
}
