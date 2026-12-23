"use client";

import type { Dispatch, SetStateAction } from "react";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  MAX_TICKET_FILES,
  PHOTO_MIME_TYPES,
  UPLOAD_LABELS,
  UPLOAD_TONES,
  isVideoMimeType,
  type GalleryQueueItem,
} from "./gallery-media";
import { formatBytes } from "./gallery-display";
import { toggleQueueSelection } from "./gallery-manager-helpers";

export interface GalleryQueuePanelProps {
  queue: GalleryQueueItem[];
  localSelection: string[];
  setLocalSelection: Dispatch<SetStateAction<string[]>>;
  queueAllSelected: boolean;
  progress: { done: number; total: number; stage: string };
  cover: string | null;
  setCover: Dispatch<SetStateAction<string | null>>;
  busy: boolean;
  onRetry: (id: string) => void;
  onConfirmRemoveLocal: (ids: string[]) => void;
}

/** Aba da fila de envio: seleção local, status por arquivo, retry e remoção. */
export function GalleryQueuePanel({
  queue,
  localSelection,
  setLocalSelection,
  queueAllSelected,
  progress,
  cover,
  setCover,
  busy,
  onRetry,
  onConfirmRemoveLocal,
}: GalleryQueuePanelProps) {
  const percent = progress.total ? Math.floor(100 * progress.done / progress.total) : 0;
  const progressText = `${progress.done}/${progress.total} concluídas · ${percent}%`;

  return (
    <div className="flex flex-col gap-gutter-md">
      {progress.total > 0 && (
        <div className="flex flex-col gap-1 font-body text-body-sm text-on-surface-muted">
          <p className="tabular-nums">{progressText}</p>
          <progress
            role="progressbar"
            aria-label="Progresso do envio"
            aria-valuetext={`${progressText} · ${progress.stage}`}
            value={progress.done}
            max={progress.total}
            className="h-2 w-full accent-primary"
          />
          <p role="status">{progress.stage}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy || queue.length === 0}
            onClick={() =>
              setLocalSelection(
                queueAllSelected ? [] : queue.map((item) => item.id),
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
            onClick={() => onConfirmRemoveLocal(localSelection)}
          >
            Remover selecionadas ({localSelection.length})
          </Button>
        </div>
        <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
          {MAX_TICKET_FILES} arquivos por lote
        </span>
      </div>

      {queue.length === 0 && progress.total === 0 ? (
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
              {isVideoMimeType(item.file.type) ? (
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
              {(PHOTO_MIME_TYPES as readonly string[]).includes(
                item.file.type,
              ) && (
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
                  <Badge tone={UPLOAD_TONES[item.status]}>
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
                    onClick={() => onRetry(item.id)}
                    disabled={busy}
                    className="min-h-11 self-start font-label text-label-sm text-primary hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Tentar novamente
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onConfirmRemoveLocal([item.id])}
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
  );
}
