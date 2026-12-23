"use client";

import type { ListAdminGalleryMediaOutput } from "@/application/dtos/admin";
import type { Dispatch, SetStateAction } from "react";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import {
  PaginationControls,
} from "../../ui/pagination-controls";
import type { PageSize, PaginatedItems } from "../../ui/pagination";
import {
  isMediaSelectable,
  selectAllMedia,
  toggleQueueSelection,
} from "./gallery-manager-helpers";

export interface GalleryMediaPanelProps {
  selectedId: string | null;
  mediaGalleryId: string | null;
  media: ListAdminGalleryMediaOutput | null;
  items: ListAdminGalleryMediaOutput["items"];
  paginatedMedia: PaginatedItems<ListAdminGalleryMediaOutput["items"][number]>;
  mediaPageSize: PageSize;
  mediaSelection: string[];
  setMediaSelection: Dispatch<SetStateAction<string[]>>;
  cover: string | null;
  setCover: Dispatch<SetStateAction<string | null>>;
  busy: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: PageSize) => void;
  onDeleteMedia: () => void;
}

/** Aba de mídias do álbum com seleção em lote, paginação e definição de capa. */
export function GalleryMediaPanel({
  selectedId,
  mediaGalleryId,
  media,
  items,
  paginatedMedia,
  mediaPageSize,
  mediaSelection,
  setMediaSelection,
  cover,
  setCover,
  busy,
  onPageChange,
  onPageSizeChange,
  onDeleteMedia,
}: GalleryMediaPanelProps) {
  return (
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
              setMediaSelection((current) => selectAllMedia(items, current))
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
            onClick={() => onDeleteMedia()}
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
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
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
                    busy || !isMediaSelectable(item, mediaSelection)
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
  );
}
