"use client";

import type { AdminGallerySummary } from "@/application/dtos/admin";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { cn } from "../../ui/cn";
import { Spinner } from "../../ui/spinner";
import { galleryStatusBadge, galleryTypeLabel } from "./gallery-display";

export interface GalleryAlbumListProps {
  galleries: AdminGallerySummary[];
  selectedId: string | null;
  editingId: string | null;
  loading: boolean;
  busy: boolean;
  onSelect: (gallery: AdminGallerySummary) => void;
  onRefresh: () => void | Promise<void>;
}

/** Lista de álbuns cadastrados com cards selecionáveis e selos de tipo/status. */
export function GalleryAlbumList({
  galleries,
  selectedId,
  editingId,
  loading,
  busy,
  onSelect,
  onRefresh,
}: GalleryAlbumListProps) {
  return (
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
          onClick={() => void onRefresh()}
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
            const statusBadge = galleryStatusBadge(gallery.status);
            return (
              <button
                key={gallery.id}
                type="button"
                onClick={() => onSelect(gallery)}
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
                  <Badge tone="muted">{galleryTypeLabel(gallery.type)}</Badge>
                  <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}
