"use client";

import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { AdminGallerySummary } from "@/application/dtos/admin";
import { GalleryStatus } from "@/domain/enums/gallery-status";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { galleryStatusBadge, galleryTypeLabel, formatPrice } from "./gallery-display";
import { GalleryFormFields } from "./gallery-form-fields";
import type { GalleryFormState } from "./gallery-manager-helpers";
import type { GalleryMode } from "./use-gallery-manager";

export interface GalleryConfigPanelProps {
  selected: AdminGallerySummary | null;
  mode: GalleryMode;
  editingId: string | null;
  busy: boolean;
  form: GalleryFormState;
  setForm: Dispatch<SetStateAction<GalleryFormState>>;
  savingGallery: boolean;
  updatingStatus: boolean;
  onEdit: (gallery: AdminGallerySummary) => void;
  onDelete: (gallery: AdminGallerySummary) => void;
  onChangeStatus: (status: GalleryStatus) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}

/** Painel lateral de resumo, criação/edição e ações de status do álbum. */
export function GalleryConfigPanel({
  selected,
  mode,
  editingId,
  busy,
  form,
  setForm,
  savingGallery,
  updatingStatus,
  onEdit,
  onDelete,
  onChangeStatus,
  onSave,
}: GalleryConfigPanelProps) {
  const statusBadge = selected ? galleryStatusBadge(selected.status) : null;
  const canPublish =
    selected?.status === GalleryStatus.DRAFT ||
    selected?.status === GalleryStatus.PROCESSING;

  return (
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
                  <Badge tone="muted">{galleryTypeLabel(selected.type)}</Badge>
                  {statusBadge ? (
                    <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                  ) : null}
                </div>
              </div>
              <span className="font-body text-body-sm text-on-surface-muted tabular-nums">
                {selected.photoCount} foto(s) · {selected.videoCount} vídeo(s)
                ·{" "}
                {selected.type === GalleryType.PUBLIC_EVENT
                  ? `${formatPrice(selected.photoPriceCents)} por foto`
                  : `${selected.includedPhotos} inclusa(s) · extra ${formatPrice(selected.photoPriceCents)}`}
              </span>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => onEdit(selected)}
                >
                  Editar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => onDelete(selected)}
                >
                  Excluir álbum
                </Button>
              </div>
              {canPublish && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={updatingStatus}
                  disabled={busy}
                  onClick={() => onChangeStatus(GalleryStatus.READY)}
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
                  onClick={() => onChangeStatus(GalleryStatus.DELIVERED)}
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
            onSubmit={onSave}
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
                  onClick={() => onDelete(selected)}
                >
                  Excluir álbum
                </Button>
                {canPublish && (
                  <Button
                    type="button"
                    variant="secondary"
                    loading={updatingStatus}
                    disabled={busy}
                    onClick={() => onChangeStatus(GalleryStatus.READY)}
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
                    onClick={() => onChangeStatus(GalleryStatus.DELIVERED)}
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
  );
}
