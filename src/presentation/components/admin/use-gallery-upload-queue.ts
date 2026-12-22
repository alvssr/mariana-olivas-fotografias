import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { GalleryType } from "@/domain/enums/gallery-type";
import type { ConfirmDialogController } from "../ui/confirm-dialog";
import {
  AdminHttpError,
  HTTP_UNAUTHORIZED,
} from "./admin-http";
import {
  DIMENSION_CONCURRENCY,
  MAX_TICKET_FILES,
  classifyUploadFiles,
  getMediaDimensions,
  isVideoMimeType,
  makeQueueId,
  mapWithConcurrency,
  type GalleryQueueItem,
  type UploadTicket,
} from "./gallery-media";
import {
  processPhotoDerivatives,
  requestPhotoUploadBatch,
  updateAdminGallery,
  uploadFileToPresignedUrl,
} from "./gallery-manager-api";
import { removeQueueEntries } from "./gallery-manager-helpers";

export interface UseGalleryUploadQueueOptions {
  albumType: GalleryType;
  cover: string | null;
  setCover: Dispatch<SetStateAction<string | null>>;
  askConfirmation: ConfirmDialogController["ask"];
  onUnauthorized: () => void;
  onShowQueueTab: () => void;
  onIncrementRevision: () => void;
  onRefreshGalleries: () => Promise<void>;
  setError: Dispatch<SetStateAction<string | null>>;
  setNotice: Dispatch<SetStateAction<string | null>>;
}

/**
 * Gerencia a fila local de upload em lote: seleção, validação, tickets,
 * envio para URLs pré-assinadas, geração de prévias e remoção confirmada.
 */
export function useGalleryUploadQueue({
  albumType,
  cover,
  setCover,
  askConfirmation,
  onUnauthorized,
  onShowQueueTab,
  onIncrementRevision,
  onRefreshGalleries,
  setError,
  setNotice,
}: UseGalleryUploadQueueOptions) {
  const [queue, setQueue] = useState<GalleryQueueItem[]>([]);
  const [localSelection, setLocalSelection] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [stage, setStage] = useState("");
  const [removedCompletedCount, setRemovedCompletedCount] = useState(0);
  const uploadContext = useRef<{ galleryId: string; watermarkText?: string } | null>(null);
  const previewUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    const previews = previewUrlsRef.current;
    return () => {
      for (const url of previews) URL.revokeObjectURL(url);
    };
  }, []);

  const resetQueue = useCallback(() => {
    for (const url of previewUrlsRef.current.splice(0)) {
      URL.revokeObjectURL(url);
    }
    setQueue([]);
    setRemovedCompletedCount(0);
    uploadContext.current = null;
    setLocalSelection([]);
    setCover(null);
    setError(null);
    setNotice(null);
  }, [setCover, setError, setNotice]);

  const updateQueueItems = useCallback(
    (ids: string[], updater: (item: GalleryQueueItem) => GalleryQueueItem) => {
      const idSet = new Set(ids);
      setQueue((current) =>
        current.map((item) => (idSet.has(item.id) ? updater(item) : item)),
      );
    },
    [],
  );

  function addFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    const { accepted, rejected } = classifyUploadFiles(incoming, albumType);
    const acceptedSet = new Set(accepted);
    const added: GalleryQueueItem[] = [];

    incoming.forEach((file, index) => {
      if (!acceptedSet.has(file)) return;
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
      if (queue.length === 0) setRemovedCompletedCount(0);
      setQueue((current) => [...current, ...added]);
      onShowQueueTab();
      setNotice(null);
    }
    if (rejected.length > 0) {
      setError(`Arquivos ignorados: ${rejected.join(", ")}.`);
    } else {
      setError(null);
    }
  }

  function removeLocal(ids: string[]) {
    const removed = new Set(ids);
    const { removed: removedItems } = removeQueueEntries(queue, removed);
    for (const item of removedItems) {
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
    askConfirmation({
      title: "Remover mídias da fila?",
      description: `Tem certeza que deseja remover ${ids.length} mídia(s) da fila de envio?`,
      tone: "danger",
      action: () => removeLocal(ids),
    });
  }

  async function retryQueueItem(id: string) {
    const context = uploadContext.current;
    const item = queue.find((entry) => entry.id === id && entry.status === "error");
    if (uploading || !context || !item) return;
    try {
      await uploadPending(context.galleryId, context.watermarkText, [item]);
    } catch (cause) {
      if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
        onUnauthorized();
      } else {
        setError(cause instanceof Error ? cause.message : "Falha ao concluir o envio.");
      }
    }
  }

  async function uploadPending(
    targetGalleryId: string,
    watermarkText?: string,
    pending = queue.filter((item) => item.status === "pending"),
  ) {
    if (pending.length === 0) return;

    uploadContext.current = { galleryId: targetGalleryId, watermarkText };
    setUploading(true);
    onShowQueueTab();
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
        setStage("Preparando arquivos");
        updateQueueItems(batchIds, (item) => ({ ...item, status: "uploading", message: undefined }));

        const tickets = new Map<string, UploadTicket>();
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
            const result = await requestPhotoUploadBatch({
              galleryId: targetGalleryId,
              files: metadata.map(({ item, width, height }) => ({
                fileName: item.file.name,
                contentType: item.file.type,
                sizeBytes: item.file.size,
                mediaType: isVideoMimeType(item.file.type) ? "VIDEO" : "PHOTO",
                width,
                height,
              })),
            });
            metadata.forEach(({ item }, index) => {
              const ticket = result.uploads[index];
              if (ticket) tickets.set(item.id, ticket);
            });
          } catch (cause) {
            if (cause instanceof AdminHttpError && cause.status === HTTP_UNAUTHORIZED) {
              onUnauthorized();
            }
            setError(
              cause instanceof Error
                ? cause.message
                : "Falha ao solicitar uploads.",
            );
          }
        }

        setStage("Enviando arquivos");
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
              await uploadFileToPresignedUrl(ticket.uploadUrl, item.file);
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
              // shortcut: retry reuses unexpired upload URLs; renew the ticket when the API supports re-signing.
              ticket,
              message: "Falha ao enviar o arquivo.",
            }));
          }
        }

        uploadedTotal += uploaded.length;
        if (uploaded.length === 0) continue;

        const uploadedIds = uploaded.map((entry) => entry.itemId);
        setStage("Processando prévias");

        let result: Awaited<ReturnType<typeof processPhotoDerivatives>>;
        try {
          result = await processPhotoDerivatives({
            galleryId: targetGalleryId,
            photoIds: uploaded.map((entry) => entry.photoId),
            ...(watermarkText ? { watermarkText } : {}),
          });
        } catch (cause) {
          if (cause instanceof AdminHttpError) {
            updateQueueItems(uploadedIds, (item) => ({
              ...item,
              status: "error",
              message: cause.message,
            }));
            if (cause.status === HTTP_UNAUTHORIZED) onUnauthorized();
            setError(cause.message);
            continue;
          }
          updateQueueItems(uploadedIds, (item) => ({
            ...item,
            status: "error",
            message: "Fotos enviadas, mas a prévia não foi processada.",
          }));
          continue;
        }

        const failedByPhoto = new Map(
          result.failed.map((failure) => [failure.photoId, failure.reason]),
        );
        const itemByPhoto = new Map(
          uploaded.map((entry) => [entry.photoId, entry.itemId]),
        );
        for (const [photoId, itemId] of itemByPhoto) {
          const reason = failedByPhoto.get(photoId);
          if (reason === undefined) {
            completed.push(itemId);
            if (cover === itemId) savedCover = photoId;
          }
          updateQueueItems([itemId], (item) => ({
            ...item,
            status: reason === undefined ? "done" : "error",
            message: reason ?? undefined,
          }));
        }
        derivativeTotal += result.processed;
      }

      setRemovedCompletedCount((count) => count + completed.length);
      removeLocal(completed);
      if (savedCover) {
        setCover(savedCover);
        await updateAdminGallery(targetGalleryId, {
          coverPhotoId: savedCover,
        });
      }
      if (uploadedTotal > 0) {
        setNotice(
          `${uploadedTotal} mídia(s) enviada(s). ${derivativeTotal} prévia(s) gerada(s).`,
        );
        await onRefreshGalleries();
      }
    } finally {
      onIncrementRevision();
      setUploading(false);
    }
  }

  const pendingCount = queue.filter(
    (item) => item.status === "pending",
  ).length;
  const doneCount = removedCompletedCount + queue.filter((item) => item.status === "done").length;
  const failedCount = queue.filter((item) => item.status === "error").length;
  const progress = {
    done: doneCount,
    total: removedCompletedCount + queue.length,
    stage: uploading ? stage
      : failedCount > 0 ? `${failedCount} arquivo(s) com falha`
        : pendingCount > 0 ? "Aguardando envio" : "Envio concluído",
  };
  const queueAllSelected =
    queue.length > 0 && localSelection.length === queue.length;

  return {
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
  };
}
