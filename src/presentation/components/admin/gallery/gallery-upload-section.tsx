"use client";

import { useRef, useState, type DragEvent } from "react";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { cn } from "../../ui/cn";
import { acceptedUploadMimeTypes } from "./gallery-media";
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
  filesDisabled: boolean;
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
  filesDisabled,
  mediaCount,
  queueCount,
  onAddFiles,
  mediaPanel,
  queuePanel,
}: GalleryUploadSectionProps) {
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function handleDragLeave() {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (!filesDisabled && event.dataTransfer.files.length > 0) {
      onAddFiles(event.dataTransfer.files);
    }
  }

  return (
    <section className="flex flex-col gap-gutter-md lg:col-span-8">
      <Card
        role="region"
        aria-label="Enviar mídias em lote"
        data-dragging={dragging && !filesDisabled}
        className="flex flex-col gap-gutter-sm p-gutter-md transition-colors data-[dragging=true]:border-dashed data-[dragging=true]:border-[#2C4A3E] data-[dragging=true]:bg-[#EAF3EE]/60"
        onDragEnter={handleDragEnter}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = filesDisabled ? "none" : "copy";
        }}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">
              Enviar mídias em lote
            </h2>
            <p className="font-body text-body-sm text-on-surface-muted">
              {albumType === GalleryType.PRIVATE
                ? "JPG, PNG, WEBP, MP4, MOV e WEBM"
                : "JPG, PNG e WEBP"}{" "}
              · até 50 MB por arquivo. Arraste e solte aqui.
            </p>
          </div>
          <Button
            size="sm"
            className="min-h-11"
            disabled={filesDisabled}
            onClick={() => fileInput.current?.click()}
          >
            Selecionar arquivos
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={acceptedUploadMimeTypes(albumType)}
          className="hidden"
          disabled={filesDisabled}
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
