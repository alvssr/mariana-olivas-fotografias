"use client";

import { useState, type DragEvent } from "react";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Card } from "../ui/card";
import { cn } from "../ui/cn";
import {
  acceptedUploadMimeTypes,
} from "./gallery-media";
import {
  GalleryMediaPanel,
  type GalleryMediaPanelProps,
} from "./gallery-media-panel";
import {
  GalleryQueuePanel,
  type GalleryQueuePanelProps,
} from "./gallery-queue-panel";
import type { GalleryTab } from "./use-gallery-manager";

export interface GalleryUploadSectionProps {
  activeTab: GalleryTab;
  onTabChange: (tab: GalleryTab) => void;
  albumType: GalleryType;
  busy: boolean;
  mediaCount: number;
  queueCount: number;
  onAddFiles: (files: FileList | File[]) => void;
  mediaPanel: GalleryMediaPanelProps;
  queuePanel: GalleryQueuePanelProps;
}

/**
 * Seção principal de upload em lote: seleção/drag-and-drop, abas de mídias do
 * álbum e fila local de envio.
 */
export function GalleryUploadSection({
  activeTab,
  onTabChange,
  albumType,
  busy,
  mediaCount,
  queueCount,
  onAddFiles,
  mediaPanel,
  queuePanel,
}: GalleryUploadSectionProps) {
  const [dragging, setDragging] = useState(false);

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    if (event.dataTransfer.files.length > 0) {
      onAddFiles(event.dataTransfer.files);
    }
  }

  return (
    <section className="flex flex-col gap-gutter-md lg:col-span-8">
      <Card className="flex flex-col gap-gutter-sm p-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">
              Enviar mídias em lote
            </h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              {albumType === GalleryType.PRIVATE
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
          accept={acceptedUploadMimeTypes(albumType)}
          className="hidden"
          disabled={busy}
          onChange={(event) => {
            if (event.target.files && event.target.files.length > 0) {
              onAddFiles(event.target.files);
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
              onClick={() => onTabChange("media")}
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
              onClick={() => onTabChange("queue")}
              className={cn(
                "min-h-11 rounded-sm border px-3 py-2 font-label text-label-md transition-colors",
                activeTab === "queue"
                  ? "border-primary bg-soft-highlight text-primary"
                  : "border-border bg-surface text-on-surface-muted hover:border-primary",
              )}
            >
              Fila de envio ({queueCount})
            </button>
          </div>
        </div>

        {activeTab === "media" ? (
          <GalleryMediaPanel {...mediaPanel} />
        ) : (
          <GalleryQueuePanel {...queuePanel} />
        )}
      </Card>
    </section>
  );
}
