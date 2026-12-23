"use client";

import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { AdminGallerySummary } from "@/application/dtos/admin";
import { GalleryType } from "@/domain/enums/gallery-type";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { galleryStatusBadge, galleryTypeLabel, formatPrice } from "./gallery-display";
import { GalleryFormFields } from "./gallery-form-fields";
import type { GalleryFormState } from "./gallery-manager-helpers";
import type { GalleryMode } from "./use-gallery-manager";

export interface GalleryConfigPanelProps {
  selected: AdminGallerySummary | null;
  mode: GalleryMode;
  busy: boolean;
  form: GalleryFormState;
  setForm: Dispatch<SetStateAction<GalleryFormState>>;
  savingGallery: boolean;
  onEdit: (gallery: AdminGallerySummary) => void;
  onDelete: (gallery: AdminGallerySummary) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
}

/** Painel lateral de resumo, criação/edição e ações de status do álbum. */
export function GalleryConfigPanel({
  selected,
  mode,
  busy,
  form,
  setForm,
  savingGallery,
  onEdit,
  onDelete,
  onSave,
}: GalleryConfigPanelProps) {
  const statusBadge = selected ? galleryStatusBadge(selected.status) : null;

  return (
    <aside className="lg:sticky lg:top-24 lg:col-span-4">
      <Card className="flex flex-col gap-gutter-lg p-gutter-lg">
        <header className="border-b border-border pb-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">
            Configuração do álbum
          </h2>
          <p className="mt-1 font-body text-body-sm text-on-surface-muted">
            {mode === "editing"
              ? "Ajuste regras de seleção, upsell e PIN."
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
                pinHint={
                  mode === "editing"
                    ? "Deixe em branco para manter o PIN atual. Editar o campo ou clicar em Regenerar PIN substitui o PIN salvo. Envie o PIN em uma mensagem separada."
                    : "PIN inicial gerado automaticamente. Ajuste se quiser antes de salvar. Envie o PIN em uma mensagem separada."
                }
                onChange={setForm}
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
              </div>
            ) : null}
          </form>
        )}
      </Card>
    </aside>
  );
}
